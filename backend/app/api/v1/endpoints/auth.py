"""Auth endpoints — register, login, refresh, me, forgot/reset password."""
import logging
import uuid
from typing import Any, Optional
from urllib.parse import urlencode, urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import _get_or_restore_ephemeral_user, get_current_active_user
from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    get_password_hash,
    verify_password,
    verify_password_fingerprint,
    verify_password_reset_token,
    verify_token_payload,
)
from app.database import get_db

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic schemas ────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str = "New User"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class MessageResponse(BaseModel):
    message: str


# ── Helpers ─────────────────────────────────────────────────────────────────

def _make_tokens(user_id: str, email: Optional[str] = None, full_name: Optional[str] = None) -> TokenResponse:
    claims = {}
    if email:
        claims["email"] = email
    if full_name:
        claims["full_name"] = full_name
    return TokenResponse(
        access_token=create_access_token(subject=str(user_id), extra_claims=claims or None),
        refresh_token=create_refresh_token(subject=str(user_id), extra_claims=claims or None),
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    req: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Register a new user, send welcome email if SMTP is configured, and return JWT tokens."""
    from app.models.user import User
    from app.models.user_profile import UserProfile
    from app.utils.email import is_smtp_configured, send_welcome_email

    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters long")

    normalized_email = str(req.email).strip().lower()
    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    user_id = str(uuid.uuid4())
    user = User(
        id=user_id,
        email=normalized_email,
        hashed_password=get_password_hash(req.password),
        full_name=req.full_name,
        is_active=True,
        is_verified=False,
    )
    db.add(user)
    await db.flush()

    profile = UserProfile(id=str(uuid.uuid4()), user_id=user_id)
    db.add(profile)
    from app.utils.db_helpers import create_notification, get_or_create_user_subscription
    await get_or_create_user_subscription(db, user_id)
    await create_notification(
        db,
        user_id=user_id,
        notif_type="welcome",
        title="Welcome to ApplyMate AI!",
        message="Get started by uploading your resume, checking job matches, or chatting with your AI career assistant.",
        action_url="/app/resumes",
    )
    await db.commit()

    if is_smtp_configured():
        dashboard_url = f"{_resolve_frontend_base_url(request)}/app/dashboard"
        try:
            await send_welcome_email(
                to_email=user.email,
                full_name=user.full_name,
                dashboard_url=dashboard_url,
            )
        except Exception as exc:
            logger.warning("Failed to send welcome email to %s: %s", user.email, exc)

    return _make_tokens(str(user_id), email=user.email, full_name=user.full_name)


@router.post("/login", response_model=TokenResponse)
async def login(req: LoginRequest, db: AsyncSession = Depends(get_db)) -> Any:
    """Authenticate with email + password and return JWT tokens."""
    from app.models.user import User

    normalized_email = str(req.email).strip().lower()
    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(req.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Account is inactive")

    return _make_tokens(str(user.id), email=user.email, full_name=user.full_name)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(req: RefreshRequest, db: AsyncSession = Depends(get_db)) -> Any:
    """Get a new access token using a valid refresh token."""
    payload = verify_token_payload(req.refresh_token, expected_type="refresh")
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    user = await _get_or_restore_ephemeral_user(db, payload)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")

    return _make_tokens(str(user.id), email=user.email, full_name=user.full_name)


@router.post("/logout", response_model=MessageResponse)
async def logout() -> Any:
    """Stateless JWT logout acknowledgement."""
    return MessageResponse(message="Logged out successfully")


@router.get("/me")
async def get_me(current_user=Depends(get_current_active_user)) -> Any:
    """Return the currently authenticated user's info."""
    return {
        "id": str(current_user.id),
        "email": current_user.email,
        "full_name": current_user.full_name,
        "is_active": current_user.is_active,
        "is_verified": current_user.is_verified,
        "created_at": str(current_user.created_at),
    }


def _resolve_frontend_base_url(request: Request) -> str:
    """Safely derive the frontend base URL for password reset links."""
    configured = (settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
    cfg_parsed = urlparse(configured)

    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if origin:
        parsed = urlparse(origin)
        host = (parsed.hostname or "").lower()
        clean_origin = not parsed.username and not parsed.password and parsed.path in ("", "/") and not parsed.query and not parsed.fragment
        is_configured_match = (
            parsed.scheme == cfg_parsed.scheme
            and parsed.netloc.lower() == cfg_parsed.netloc.lower()
        )
        is_vercel_app = (
            parsed.scheme == "https"
            and host.endswith(".vercel.app")
            and host != "vercel.app"
            and parsed.port is None
        )
        is_local = parsed.scheme == "http" and host in ("localhost", "127.0.0.1")
        if clean_origin and (is_configured_match or is_vercel_app or is_local):
            return origin

    return configured


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    req: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Send a single-use password reset link via Gmail/SMTP."""
    from app.models.user import User
    from app.utils.email import is_smtp_configured, send_password_reset_email

    if not is_smtp_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is not configured yet. Please set SMTP_USER and SMTP_PASSWORD (Gmail App Password) in backend environment variables.",
        )

    normalized_email = str(req.email).strip().lower()
    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    user = result.scalar_one_or_none()

    if user and user.is_active:
        ttl = max(5, int(settings.PASSWORD_RESET_EXPIRE_MINUTES or 30))
        token = create_password_reset_token(
            user_id=str(user.id),
            email=user.email,
            hashed_password=user.hashed_password,
            expires_minutes=ttl,
        )
        base_url = _resolve_frontend_base_url(request)
        reset_url = f"{base_url}/auth/reset-password?{urlencode({'token': token})}"
        try:
            await send_password_reset_email(
                to_email=user.email,
                full_name=user.full_name,
                reset_url=reset_url,
                expires_minutes=ttl,
            )
        except Exception as exc:
            logger.error("Failed to send password reset email to %s: %s", user.email, exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not send reset email via Gmail SMTP. Verify SMTP_USER, SMTP_PASSWORD (Google App Password), and SMTP settings.",
            )

    return MessageResponse(
        message="If that email is registered, a password reset link has been sent to your inbox."
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(req: ResetPasswordRequest, db: AsyncSession = Depends(get_db)) -> Any:
    """Reset password using a valid, unused reset token from email."""
    from app.models.user import User
    from app.utils.db_helpers import create_notification

    if not req.token or not req.token.strip():
        raise HTTPException(status_code=400, detail="Reset token is missing. Please use the link from your email.")
    if len(req.new_password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")

    payload = verify_password_reset_token(req.token.strip())
    if not payload:
        raise HTTPException(
            status_code=400,
            detail="This password reset link is invalid or has expired. Please request a new one.",
        )

    user_id = str(payload["sub"])
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset link.")

    if not verify_password_fingerprint(user.hashed_password, str(payload.get("ph", ""))):
        raise HTTPException(
            status_code=400,
            detail="This password reset link has already been used or is no longer valid. Please request a new one.",
        )

    user.hashed_password = get_password_hash(req.new_password)
    await create_notification(
        db,
        user_id=str(user.id),
        notif_type="security",
        title="Password Updated",
        message="Your ApplyMate AI account password was reset successfully.",
        action_url="/app/settings",
    )
    await db.commit()
    return MessageResponse(message="Password reset successfully. Please log in with your new password.")
