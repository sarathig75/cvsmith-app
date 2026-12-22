"""Application errors and the contract's error response format."""
from typing import Any, Dict


class AppError(Exception):
    def __init__(self, code: str, message: str, status_code: int):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def error_body(code: str, message: str) -> Dict[str, Any]:
    return {"error": {"code": code, "message": message}}


def validation_error(message: str) -> AppError:
    return AppError("VALIDATION_ERROR", message, 422)


def email_exists() -> AppError:
    return AppError("EMAIL_EXISTS", "An account with this email already exists.", 409)


def invalid_credentials() -> AppError:
    return AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401)


def unauthorized(message: str = "Authentication required.") -> AppError:
    return AppError("UNAUTHORIZED", message, 401)


def invalid_token(message: str = "Invalid or expired token.") -> AppError:
    return AppError("INVALID_TOKEN", message, 400)


def unsupported_file_type(message: str) -> AppError:
    return AppError("UNSUPPORTED_FILE_TYPE", message, 415)


def file_too_large(message: str) -> AppError:
    return AppError("FILE_TOO_LARGE", message, 413)


def not_found(message: str = "Resource not found.") -> AppError:
    return AppError("NOT_FOUND", message, 404)


PAYMENT_MESSAGES = {
    "suggestion": "You've used your free suggestion for this month. Buy 20 credits to keep improving your CV.",
    "export": "JSON export needs a purchase. Buy an export to download your CV as JSON.",
    "alignment": "Aligning to a job needs a purchase. Buy a job alignment to continue.",
}


def payment_required(item: str) -> AppError:
    """402: the free allowance and the bought items for this feature are used up."""
    return AppError("PAYMENT_REQUIRED", PAYMENT_MESSAGES[item], 402)


def suggestion_failed() -> AppError:
    return AppError("SUGGESTION_FAILED", "We couldn't write a suggestion right now. Please try again in a moment.", 503)


def spelling_unavailable() -> AppError:
    return AppError("SPELLING_UNAVAILABLE", "We couldn't check the spelling just now.", 503)


def invalid_code(message: str) -> AppError:
    return AppError("INVALID_CODE", message, 400)


def not_invited() -> AppError:
    return AppError("NOT_INVITED", "CVSmith is in private beta. Please ask us for an invite to join.", 403)


def rate_limited(message: str = "Too many attempts. Please wait a moment and try again.") -> AppError:
    return AppError("RATE_LIMITED", message, 429)


def email_failed() -> AppError:
    return AppError("EMAIL_FAILED", "We couldn't send the email right now. Please try again in a moment.", 503)


def password_login_disabled() -> AppError:
    return AppError("NOT_FOUND", "Password sign-in is not available. Please log in with an email code.", 404)


def pdf_failed() -> AppError:
    return AppError("PDF_FAILED", "We couldn't create your PDF right now. Please try again in a moment.", 503)


def google_auth_failed() -> AppError:
    return AppError("GOOGLE_AUTH_FAILED", "Google authentication failed.", 401)


def alignment_failed() -> AppError:
    return AppError(
        "ALIGNMENT_FAILED",
        "We couldn't align your CV to this job right now. Please try again in a moment. "
        "You were not charged.",
        503,
    )
