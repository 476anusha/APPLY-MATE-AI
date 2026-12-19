import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
import bcrypt
from jose import JWTError, jwt
from app.core.config import settings


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against the hashed password."""
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))


def get_password_hash(password: str) -> str:
    """Generate bcrypt hash for password."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def create_access_token(
    subject: str | Any,
    expires_delta: Optional[timedelta] = None,
    extra_claims: Optional[dict[str, Any]] = None,
) -> str:
    """Create a signed JWT access token."""
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(
            minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
        )

    to_encode: dict[str, Any] = {
        "exp": expire,
        "sub": str(subject),
        "type": "access",
    }
    if extra_claims:
        to_encode.update(extra_claims)

    encoded_jwt = jwt.encode(
        to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )
    return encoded_jwt


def create_refresh_token(
    subject: str | Any,
    expires_delta: Optional[timedelta] = None,
    extra_claims: Optional[dict[str, Any]] = None,
) -> str:
    """Create a signed JWT refresh token."""
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(
            days=settings.REFRESH_TOKEN_EXPIRE_DAYS
        )

    to_encode: dict[str, Any] = {
        "exp": expire,
        "sub": str(subject),
        "type": "refresh",
    }
    if extra_claims:
        to_encode.update(extra_claims)

    encoded_jwt = jwt.encode(
        to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )
    return encoded_jwt


def verify_token_payload(token: str, expected_type: str = "access") -> Optional[dict[str, Any]]:
    """Verify JWT token and return full decoded payload if valid."""
    try:
        payload = jwt.decode(
            token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
        token_type = payload.get("type")
        if token_type != expected_type or not payload.get("sub"):
            return None
        return payload
    except JWTError:
        return None


def verify_token(token: str, expected_type: str = "access") -> Optional[str]:
    """Verify JWT token and return subject (user_id/email) if valid."""
    payload = verify_token_payload(token, expected_type=expected_type)
    return str(payload["sub"]) if payload else None


def password_fingerprint(hashed_password: str) -> str:
    """Short digest of the current password hash so reset tokens auto-invalidate after password change."""
    return hashlib.sha256((hashed_password or "").encode("utf-8")).hexdigest()[:16]


def verify_password_fingerprint(hashed_password: str, expected_fp: str) -> bool:
    """Constant-time check of a reset token's password fingerprint claim."""
    if not expected_fp:
        return False
    return hmac.compare_digest(password_fingerprint(hashed_password), str(expected_fp))


def create_password_reset_token(
    user_id: str,
    email: str,
    hashed_password: str,
    expires_minutes: Optional[int] = None,
) -> str:
    """Create a short-lived, single-use signed JWT for password resets."""
    ttl = expires_minutes if expires_minutes is not None else settings.PASSWORD_RESET_EXPIRE_MINUTES
    expire = datetime.now(timezone.utc) + timedelta(minutes=max(5, ttl))
    to_encode: dict[str, Any] = {
        "exp": expire,
        "sub": str(user_id),
        "email": email,
        "type": "password_reset",
        "ph": password_fingerprint(hashed_password),
    }
    return jwt.encode(
        to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


def verify_password_reset_token(token: str) -> Optional[dict[str, Any]]:
    """Decode and validate a password reset JWT."""
    payload = verify_token_payload(token, expected_type="password_reset")
    if not payload or not payload.get("ph"):
        return None
    return payload
