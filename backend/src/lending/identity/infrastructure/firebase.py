"""Verify Firebase Authentication ID tokens for Google sign-in, without a service account.

Checks (https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library):
RS256 signature by a current key from Google's securetoken JWKS, `aud` = project id,
`iss` = https://securetoken.google.com/<project id>, `exp` in the future, `iat` and `auth_time`
not in the future, non-empty `sub`, and a Google sign-in with a verified email.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable
from typing import Any

import jwt
from jwt import PyJWKClient

from lending.identity.application.errors import InvalidGoogleToken, InvalidPhoneToken
from lending.identity.application.ports import GoogleIdentity, PhoneIdentity

SECURETOKEN_JWKS_URL = (
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
)
LEEWAY_SECONDS = 60


class FirebaseTokenVerifier:
    def __init__(
        self,
        project_id: str,
        *,
        signing_key: Callable[[str], Any] | None = None,
        now: Callable[[], float] = time.time,
    ) -> None:
        """`signing_key(token)` returns the public key for the token's `kid` (tests inject one)."""
        if not project_id:
            raise ValueError("project_id is required")
        self._project_id = project_id
        if signing_key is None:
            # Caches keys and refetches on an unknown `kid` (Google rotates them).
            client = PyJWKClient(SECURETOKEN_JWKS_URL, cache_keys=True, lifespan=3600)

            def signing_key(token: str) -> Any:
                return client.get_signing_key_from_jwt(token).key

        self._signing_key = signing_key
        self._now = now

    def _claims(self, id_token: str) -> dict[str, Any]:
        try:
            header = jwt.get_unverified_header(id_token)
            if header.get("alg") != "RS256" or not header.get("kid"):
                raise InvalidGoogleToken("unexpected token header")
            claims: dict[str, Any] = jwt.decode(
                id_token,
                self._signing_key(id_token),
                algorithms=["RS256"],
                audience=self._project_id,
                issuer=f"https://securetoken.google.com/{self._project_id}",
                leeway=LEEWAY_SECONDS,
                # Times are checked below against the injectable clock.
                options={
                    "require": ["exp", "iat", "aud", "iss", "sub"],
                    "verify_exp": False,
                    "verify_iat": False,
                    "verify_nbf": False,
                },
            )
        except InvalidGoogleToken:
            raise
        except Exception as error:  # any signature, key or claim failure
            raise InvalidGoogleToken(f"invalid Google sign-in token: {error}") from None
        now = self._now()
        subject = claims.get("sub")
        if not isinstance(subject, str) or not subject or len(subject) > 128:
            raise InvalidGoogleToken("token has no valid subject")
        exp, iat = claims["exp"], claims["iat"]
        if not isinstance(exp, int | float) or exp <= now - LEEWAY_SECONDS:
            raise InvalidGoogleToken("token has expired")
        if not isinstance(iat, int | float) or iat > now + LEEWAY_SECONDS:
            raise InvalidGoogleToken("token issued in the future")
        auth_time = claims.get("auth_time")
        if not isinstance(auth_time, int | float) or auth_time > now + LEEWAY_SECONDS:
            raise InvalidGoogleToken("token has no valid auth_time")
        return claims

    def verify(self, id_token: str) -> GoogleIdentity:
        claims = self._claims(id_token)
        firebase = claims.get("firebase")
        if not isinstance(firebase, dict) or firebase.get("sign_in_provider") != "google.com":
            raise InvalidGoogleToken("token is not a Google sign-in")
        email = claims.get("email")
        if not isinstance(email, str) or claims.get("email_verified") is not True:
            raise InvalidGoogleToken("the Google account email is not verified")
        name = claims.get("name")
        return GoogleIdentity(
            subject=claims["sub"],
            email=email,
            email_verified=True,
            name=name if isinstance(name, str) else None,
        )


class FirebasePhoneTokenVerifier:
    def __init__(self, project_id: str, **kwargs: Any) -> None:
        self._tokens = FirebaseTokenVerifier(project_id, **kwargs)

    def verify(self, id_token: str) -> PhoneIdentity:
        try:
            claims = self._tokens._claims(id_token)
        except InvalidGoogleToken:
            raise InvalidPhoneToken("invalid phone verification token") from None
        firebase = claims.get("firebase")
        number = claims.get("phone_number")
        age = self._tokens._now() - claims["auth_time"]
        if (
            not isinstance(firebase, dict)
            or firebase.get("sign_in_provider") != "phone"
            or not isinstance(number, str)
            or re.fullmatch(r"\+[1-9][0-9]{7,14}", number) is None
            or not 0 <= age <= 300
        ):
            raise InvalidPhoneToken("verify your phone again with a fresh SMS code")
        return PhoneIdentity(subject=claims["sub"], phone_number=number)
