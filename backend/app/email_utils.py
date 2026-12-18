import logging
import os
import smtplib
from email.message import EmailMessage

logger = logging.getLogger("uvicorn.error")


def send_password_reset_email(to_email: str, reset_link: str) -> None:
    """Email a password reset link, or print it in the terminal if no email server is set up."""
    host = os.getenv("SMTP_HOST")
    minutes = os.getenv("RESET_TOKEN_MINUTES", "30")

    if not host:
        # No email server is configured, which is normal when developing on your own
        # machine. Show the link in the terminal instead of sending it.
        print("\n" + "=" * 64, flush=True)
        print(f"Password reset link for {to_email}:", flush=True)
        print(reset_link, flush=True)
        print(f"(Valid for {minutes} minutes. Set SMTP_HOST in .env to send real emails.)", flush=True)
        print("=" * 64 + "\n", flush=True)
        return

    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM") or user

    message = EmailMessage()
    message["Subject"] = "Reset your FinTrack password"
    message["From"] = sender
    message["To"] = to_email
    message.set_content(
        "Hi,\n\n"
        "We received a request to reset the password for your FinTrack account.\n"
        f"Open this link to choose a new password (it works once and expires in {minutes} minutes):\n\n"
        f"{reset_link}\n\n"
        "If you didn't ask for this, you can ignore this email. Your password will stay the same.\n"
    )

    try:
        with smtplib.SMTP(host, port, timeout=15) as server:
            server.starttls()
            if user and password:
                server.login(user, password)
            server.send_message(message)
    except Exception:
        # Never let an email problem change what the user sees: the answer to a
        # reset request must look the same whether or not an email went out.
        logger.exception("Could not send the password reset email")