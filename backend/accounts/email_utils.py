"""
Shared email/OTP helpers.

Kept in their own module (NOT in views.py) so that both views.py and
serializers.py can import them without creating a circular import.

Anything that talks to Gmail / builds the OTP email message lives here.
"""

import base64
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from django.conf import settings
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

logger = logging.getLogger(__name__)


# ============================================================
# ERROR TYPE
# ============================================================
class OTPDeliveryError(Exception):
    """Raised when an OTP email could not be delivered."""

    def __init__(self, code: str, user_msg: str, detail: str = ""):
        super().__init__(detail or user_msg)
        self.code = code
        self.user_msg = user_msg
        self.detail = detail


# ============================================================
# GMAIL SERVICE
# ============================================================
def _gmail_service():
    creds = Credentials(
        token=None,
        refresh_token=settings.GOOGLE_REFRESH_TOKEN,
        client_id=settings.GOOGLE_CLIENT_ID,
        client_secret=settings.GOOGLE_CLIENT_SECRET,
        token_uri="https://oauth2.googleapis.com/token",
        scopes=["https://www.googleapis.com/auth/gmail.send"],
    )
    return build("gmail", "v1", credentials=creds, cache_discovery=False)


# ============================================================
# SEND OTP EMAIL
# ============================================================
def send_otp_email(
    user,
    code: str,
    expiry_minutes: int = 10,
    subject: str = "Your password reset code",
) -> None:
    mode = getattr(settings, "EMAIL_MODE", "local").lower()

    if mode == "console":
        print(f"\n=== [OTP][CONSOLE] {user.email} → {code} ({subject}) ===\n")
        logger.info(f"[OTP][CONSOLE] {user.email} → {code} ({subject})")
        return

    missing = [
        name for name in (
            "GOOGLE_CLIENT_ID",
            "GOOGLE_CLIENT_SECRET",
            "GOOGLE_REFRESH_TOKEN",
            "GOOGLE_SENDER_EMAIL",
        )
        if not getattr(settings, name, None)
    ]
    if missing:
        raise OTPDeliveryError(
            "no_credentials",
            "Email delivery is not configured. Please contact support.",
            f"Missing settings: {', '.join(missing)}",
        )

    # Body wording branches on subject so it reads correctly for
    # both password-reset and email-verification flows.
    is_verify = "verif" in subject.lower()
    intro = (
        "Please use the code below to verify your email address."
        if is_verify
        else "Your password reset code is:"
    )
    footer = (
        "If you didn't create this account, you can ignore this email."
        if is_verify
        else "If you didn't request this, ignore this email."
    )

    msg = MIMEMultipart("alternative")
    msg["To"] = user.email
    msg["From"] = settings.GOOGLE_SENDER_EMAIL
    msg["Subject"] = subject

    text_body = (
        f"Hi {user.full_name or 'there'},\n\n"
        f"{intro}\n\n"
        f"{code}\n\n"
        f"It expires in {expiry_minutes} minutes.\n\n"
        f"{footer}"
    )

    html_body = f"""
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px">
          <h2 style="color:#111;margin:0 0 8px">{subject}</h2>
          <p style="color:#444">Hi {user.full_name or 'there'},</p>
          <p style="color:#444">{intro}</p>
          <p style="font-size:32px;font-weight:bold;letter-spacing:6px;
                    background:#f3f4f6;padding:16px 24px;border-radius:8px;
                    text-align:center;color:#111;margin:16px 0">{code}</p>
          <p style="color:#666">This code expires in {expiry_minutes} minutes.</p>
          <p style="color:#999;font-size:12px;margin-top:24px">{footer}</p>
        </div>
    """

    msg.attach(MIMEText(text_body, "plain"))
    msg.attach(MIMEText(html_body, "html"))

    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")

    try:
        service = _gmail_service()
        service.users().messages().send(
            userId="me", body={"raw": raw}
        ).execute()
        logger.info(f"[OTP][GMAIL_API] Sent to {user.email} ({subject})")
        return

    except Exception as e:
        err_str = str(e).lower()

        if "invalid_grant" in err_str:
            raise OTPDeliveryError(
                "gmail_invalid_grant",
                "Email service needs re-authentication. Please contact support.",
                f"Refresh token invalid or revoked: {e}",
            )
        if "insufficient" in err_str or "forbidden" in err_str or "403" in err_str:
            raise OTPDeliveryError(
                "gmail_forbidden",
                "Email service is not authorized to send. Please contact support.",
                f"Gmail API forbidden: {e}",
            )
        if "quota" in err_str or "rate" in err_str or "429" in err_str:
            raise OTPDeliveryError(
                "gmail_rate_limit",
                "Too many emails sent recently. Please try again later.",
                f"Gmail rate limit: {e}",
            )
        if "invalid to" in err_str or "invalid recipient" in err_str:
            raise OTPDeliveryError(
                "gmail_recipient",
                "Invalid recipient email address.",
                f"Gmail recipient error: {e}",
            )

        raise OTPDeliveryError(
            "gmail_generic",
            "Could not send the  email. Please try again in a moment.check your connection",
            f"Gmail API error: {e}",
        )