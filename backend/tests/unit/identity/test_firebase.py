"""Firebase ID-token checks for Google sign-in, against a locally generated key (no network)."""

from __future__ import annotations

from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from lending.identity.application.errors import InvalidGoogleToken
from lending.identity.infrastructure.firebase import FirebaseTokenVerifier

PROJECT = "lendwise-test"
NOW = 1_800_000_000
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def claims(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "iss": f"https://securetoken.google.com/{PROJECT}",
        "aud": PROJECT,
        "sub": "firebase-uid-1",
        "iat": NOW - 10,
        "exp": NOW + 3600,
        "auth_time": NOW - 10,
        "email": "amina@example.com",
        "email_verified": True,
        "name": "Amina Nakato",
        "firebase": {"sign_in_provider": "google.com", "identities": {}},
    }
    base.update(overrides)
    return {k: v for k, v in base.items() if v is not None}


def token(payload: dict[str, Any], key: Any = KEY, **headers: Any) -> str:
    return jwt.encode(payload, key, algorithm="RS256", headers={"kid": "k1", **headers})


def verifier() -> FirebaseTokenVerifier:
    return FirebaseTokenVerifier(
        PROJECT, signing_key=lambda _token: KEY.public_key(), now=lambda: NOW
    )


def test_valid_google_token_yields_identity() -> None:
    identity = verifier().verify(token(claims()))
    assert (identity.subject, identity.email, identity.email_verified, identity.name) == (
        "firebase-uid-1",
        "amina@example.com",
        True,
        "Amina Nakato",
    )


@pytest.mark.parametrize(
    "overrides",
    [
        {"aud": "another-project"},
        {"iss": "https://accounts.google.com"},
        {"iss": "https://securetoken.google.com/another-project"},
        {"exp": NOW - 3600},  # expired (beyond leeway)
        {"iat": NOW + 3600},  # issued in the future
        {"auth_time": NOW + 3600},
        {"auth_time": None},
        {"sub": ""},
        {"sub": None},
        {"email_verified": False},
        {"email_verified": None},
        {"email": None},
        {"firebase": {"sign_in_provider": "password"}},
        {"firebase": None},
    ],
)
def test_bad_claims_are_rejected(overrides: dict[str, Any]) -> None:
    with pytest.raises(InvalidGoogleToken):
        verifier().verify(token(claims(**overrides)))


def test_token_signed_by_another_key_is_rejected() -> None:
    with pytest.raises(InvalidGoogleToken):
        verifier().verify(token(claims(), key=OTHER_KEY))


def test_non_rs256_or_garbage_tokens_are_rejected() -> None:
    hs = jwt.encode(claims(), "s" * 32, algorithm="HS256", headers={"kid": "k1"})
    for bad in (hs, "not-a-jwt", ""):
        with pytest.raises(InvalidGoogleToken):
            verifier().verify(bad)


def test_project_id_is_required() -> None:
    with pytest.raises(ValueError):
        FirebaseTokenVerifier("")
