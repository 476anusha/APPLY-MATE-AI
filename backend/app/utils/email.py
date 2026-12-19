"""SMTP email helper (configured for Gmail / standard SMTP via environment variables)."""
import asyncio
import html
import logging
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr

from app.core.config import settings

logger = logging.getLogger(__name__)


def _smtp_password() -> str:
    host = (settings.SMTP_HOST or "").strip().lower()
    raw = (settings.SMTP_PASSWORD or "").strip()
    # Google displays 16-char App Passwords with spaces; strip them for Gmail SMTP.
    if "gmail" in host:
        return raw.replace(" ", "")
    return raw


def is_smtp_configured() -> bool:
    """Return True when SMTP credentials are set."""
    return bool(
        (settings.SMTP_HOST or "").strip()
        and (settings.SMTP_USER or "").strip()
        and _smtp_password()
    )


def _send_smtp_sync(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    host = (settings.SMTP_HOST or "smtp.gmail.com").strip()
    port = int(settings.SMTP_PORT or 587)
    username = (settings.SMTP_USER or "").strip()
    password = _smtp_password()
    from_email = (settings.SMTP_FROM_EMAIL or username).strip()
    from_name = (settings.SMTP_FROM_NAME or "ApplyMate AI").strip()

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = formataddr((from_name, from_email))
    msg["To"] = to_email
    msg.attach(MIMEText(text_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=context, timeout=12) as server:
            server.login(username, password)
            server.sendmail(from_email, [to_email], msg.as_string())
    else:
        with smtplib.SMTP(host, port, timeout=12) as server:
            server.ehlo()
            if settings.SMTP_USE_TLS:
                server.starttls(context=context)
                server.ehlo()
            server.login(username, password)
            server.sendmail(from_email, [to_email], msg.as_string())


async def send_password_reset_email(
    to_email: str,
    full_name: str,
    reset_url: str,
    expires_minutes: int = 30,
) -> None:
    """Send a password reset email asynchronously via Gmail/SMTP."""
    safe_name = html.escape(full_name or "there")
    safe_url = html.escape(reset_url, quote=True)
    subject = "Reset your ApplyMate AI password"

    text_body = (
        f"Hi {full_name or 'there'},\n\n"
        f"We received a request to reset your ApplyMate AI password.\n"
        f"Open the link below to choose a new password (expires in {expires_minutes} minutes):\n\n"
        f"{reset_url}\n\n"
        f"If you did not request this, you can safely ignore this email — your password will stay unchanged.\n\n"
        f"— ApplyMate AI"
    )

    html_body = f"""<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f4f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e293b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;background:linear-gradient(135deg,#9333ea,#6366f1,#3b82f6);color:#ffffff;">
                <h1 style="margin:0;font-size:20px;font-weight:700;letter-spacing:-0.02em;">ApplyMate AI</h1>
                <p style="margin:4px 0 0;font-size:12px;opacity:0.9;letter-spacing:0.08em;text-transform:uppercase;">Career Co-pilot</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Reset your password</h2>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
                  Hi {safe_name}, we received a request to reset the password for your ApplyMate AI account.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                  <tr>
                    <td style="border-radius:10px;background:linear-gradient(135deg,#7c3aed,#4f46e5);">
                      <a href="{safe_url}" target="_blank" rel="noopener noreferrer"
                         style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;color:#64748b;">
                  Or copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#6366f1;">
                  <a href="{safe_url}" style="color:#6366f1;text-decoration:underline;">{safe_url}</a>
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px;">
                  This link expires in <strong>{expires_minutes} minutes</strong> and can only be used once.
                  If you didn't request a password reset, you can safely ignore this email.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    await asyncio.to_thread(_send_smtp_sync, to_email, subject, text_body, html_body)


async def send_welcome_email(
    to_email: str,
    full_name: str,
    dashboard_url: str,
) -> None:
    """Send a welcome email asynchronously after a user creates an ApplyMate AI account."""
    display_name = (full_name or "").strip() or "there"
    safe_name = html.escape(display_name)
    safe_url = html.escape(dashboard_url, quote=True)
    subject = "Welcome to ApplyMate AI - your career co-pilot is ready!"

    text_body = (
        f"Hi {display_name},\n\n"
        f"Welcome to ApplyMate AI! Your account has been created successfully.\n\n"
        f"Here is how to get started:\n"
        f"1. Upload your resume and select your target role for an ATS score.\n"
        f"2. Discover live jobs synced from Remotive, Arbeitnow, and Adzuna.\n"
        f"3. Run AI Match Analysis against any of your uploaded resumes.\n"
        f"4. Generate tailored cover letters, resume versions, and track applications.\n\n"
        f"Open your dashboard:\n{dashboard_url}\n\n"
        f"Best of luck with your job search!\n"
        f"— ApplyMate AI"
    )

    html_body = f"""<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f4f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e293b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
            <tr>
              <td style="padding:26px 28px;background:linear-gradient(135deg,#9333ea,#6366f1,#3b82f6);color:#ffffff;">
                <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.02em;">Welcome to ApplyMate AI</h1>
                <p style="margin:4px 0 0;font-size:12px;opacity:0.9;letter-spacing:0.08em;text-transform:uppercase;">Career Co-pilot</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Hi {safe_name}, glad to have you here!</h2>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
                  Your ApplyMate AI account is all set. Here are a few quick steps to kick off your job search:
                </p>
                <ul style="margin:0 0 22px;padding-left:20px;font-size:14px;line-height:1.7;color:#334155;">
                  <li><strong>Upload your resume</strong> and choose your target role for ATS scoring.</li>
                  <li><strong>Browse live jobs</strong> synced from Remotive, Arbeitnow, and Adzuna.</li>
                  <li><strong>Score your fit</strong> by matching any uploaded resume against a role.</li>
                  <li><strong>Generate cover letters</strong>, tailor resumes, and track applications.</li>
                </ul>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                  <tr>
                    <td style="border-radius:10px;background:linear-gradient(135deg,#7c3aed,#4f46e5);">
                      <a href="{safe_url}" target="_blank" rel="noopener noreferrer"
                         style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">
                        Go to Dashboard
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px;">
                  You&apos;re receiving this email because you created an account on ApplyMate AI.
                  Wishing you success in your job search!
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    await asyncio.to_thread(_send_smtp_sync, to_email, subject, text_body, html_body)
