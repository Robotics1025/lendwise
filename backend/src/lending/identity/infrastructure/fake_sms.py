"""An in-memory stand-in for SMS phone proofs, like the in-memory stores.

Development only: anyone can claim any number with it. `create_dev_app` wires it when
LENDING_FAKE_SMS=1, and the production app refuses to start with that setting.
"""

from __future__ import annotations

from lending.identity.application.errors import InvalidPhoneToken
from lending.identity.application.ports import PhoneIdentity

FAKE_TOKEN_PREFIX = "dev-sms:"


class InMemoryPhoneTokenVerifier:
    def verify(self, id_token: str) -> PhoneIdentity:
        if not id_token.startswith(FAKE_TOKEN_PREFIX):
            raise InvalidPhoneToken("invalid phone verification token")
        number = id_token.removeprefix(FAKE_TOKEN_PREFIX)
        return PhoneIdentity(subject=f"fake-sms:{number}", phone_number=number)
