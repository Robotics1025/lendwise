"""Identity errors with the exact API codes from docs/api/mvp-contract.md "Accounts"."""

from lending.shared.application.errors import CodedError


class InvalidCredentials(CodedError):
    """Wrong password or unknown email: the same answer for both (no account enumeration)."""

    status_code = 401
    error_code = "invalid_credentials"


class LoginLocked(CodedError):
    status_code = 429
    error_code = "login_locked"


class EmailNotVerified(CodedError):
    status_code = 403
    error_code = "email_not_verified"


class InvalidOrExpiredToken(CodedError):
    status_code = 422
    error_code = "invalid_or_expired_token"


class InvalidOrExpiredCode(CodedError):
    """Wrong, expired, used or exhausted sign-up code, or an unknown email: one answer for all."""

    status_code = 422
    error_code = "invalid_or_expired_code"


INVALID_CODE_DETAIL = "That code is wrong or has expired."
INVALID_RESET_TOKEN_DETAIL = "This password reset has expired or was already used. Start again."


class PasswordAlreadySetError(CodedError):
    status_code = 409
    error_code = "password_already_set"


class GoogleNotConfigured(CodedError):
    status_code = 503
    error_code = "google_not_configured"


class InvalidGoogleToken(CodedError):
    status_code = 401
    error_code = "invalid_google_token"


class PhoneNotConfigured(CodedError):
    status_code = 503
    error_code = "phone_not_configured"


class InvalidPhoneToken(CodedError):
    status_code = 422
    error_code = "invalid_phone_token"


class InvalidReferralCode(CodedError):
    """The invite code entered at sign-up does not match any active borrower."""

    status_code = 422
    error_code = "invalid_referral_code"


class InvalidPin(CodedError):
    """Said only to the holder of a fresh SMS proof for this number."""

    status_code = 401
    error_code = "invalid_pin"


class PinLocked(CodedError):
    status_code = 429
    error_code = "pin_locked"


class PhoneNotRegistered(CodedError):
    """Said only to the holder of a fresh SMS proof for this number."""

    status_code = 404
    error_code = "phone_not_registered"


class IdentityMismatch(CodedError):
    """A PIN reset named a National ID number other than the one on the account."""

    status_code = 422
    error_code = "identity_mismatch"


class InvalidSession(CodedError):
    status_code = 401
    error_code = "authentication_required"


class AccountRequired(CodedError):
    """The caller is authenticated, but not with a borrower account (e.g. dev staff headers)."""

    status_code = 403
    error_code = "account_required"


# --- Identity verification (docs/api/mvp-contract.md "Identity verification") -------------


class IdentityLockedError(CodedError):
    """Details or documents changed while the identity is pending or verified."""

    status_code = 409
    error_code = "identity_locked"


class IdentityIncompleteError(CodedError):
    status_code = 422
    error_code = "identity_incomplete"

    def __init__(self, missing: tuple[str, ...]) -> None:
        super().__init__(f"identity is incomplete: missing {', '.join(missing)}")
        self.missing = missing

    def extra(self) -> dict[str, object]:
        return {"missing": list(self.missing)}


class FileTooLarge(CodedError):
    status_code = 413
    error_code = "file_too_large"


class UnsupportedImage(CodedError):
    """Not a JPEG, PNG or WebP by its bytes, or the image does not decode."""

    status_code = 415
    error_code = "unsupported_image"


class ImageTooSmall(CodedError):
    status_code = 422
    error_code = "image_too_small"


class DocumentUnreadable(CodedError):
    """A stored image exists but cannot be decrypted (e.g. KYC_ENCRYPTION_KEY was changed)."""

    status_code = 500
    error_code = "document_unreadable"


# --- Staff accounts (docs/api/mvp-contract.md "Staff accounts and admin sign-in") ---------


class AccountDisabled(CodedError):
    """The account was deactivated by an admin. Only said after the password is proven."""

    status_code = 403
    error_code = "account_disabled"


class EmailInUse(CodedError):
    status_code = 409
    error_code = "email_in_use"


class SelfLockout(CodedError):
    """An admin tried to remove their own `admin` role or deactivate themselves."""

    status_code = 409
    error_code = "cannot_modify_self"


class StaffGoogleSignIn(CodedError):
    """Staff sign in with email and password only; never with Google."""

    status_code = 403
    error_code = "staff_password_sign_in_only"


# --- Borrower data integrity (ADR 0022) ---------------------------------------------------

NIN_IN_USE_DETAIL = (
    "This National ID is already linked to another LendWise account. Contact support."
)


class NinInUse(CodedError):
    """The NIN (or ID card number) is on another account whose identity is pending or verified."""

    status_code = 409
    error_code = "nin_in_use"


class NinGenderMismatch(CodedError):
    status_code = 422
    error_code = "nin_gender_mismatch"


class ProfileLockedError(CodedError):
    """Name or payout number changed while the identity is pending or verified."""

    status_code = 409
    error_code = "profile_locked"


class PayoutNumberMismatchError(CodedError):
    status_code = 422
    error_code = "payout_number_mismatch"


class UnknownDistrict(CodedError):
    status_code = 422
    error_code = "unknown_district"


class DuplicateDocument(CodedError):
    """The same image was uploaded for two of id_front, id_back and selfie."""

    status_code = 422
    error_code = "duplicate_document"


class WrongCurrentPassword(CodedError):
    """A signed-in user changing their password typed the current one wrong (422, not 401:
    the session itself is fine)."""

    status_code = 422
    error_code = "wrong_current_password"
