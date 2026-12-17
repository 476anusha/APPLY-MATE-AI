"""FastAPI dependency injection utilities."""
import os
import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import _is_sqlite, get_db
from app.core.security import get_password_hash, verify_token_payload

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


async def _get_or_restore_ephemeral_user(db: AsyncSession, payload: dict):
    """Look up user by JWT sub; on ephemeral Vercel /tmp SQLite, restore row from verified JWT."""
    from app.models.user import User
    from app.models.user_profile import UserProfile

    user_id = str(payload["sub"])
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()

    if user is None and os.getenv("VERCEL") and _is_sqlite and payload.get("email"):
        email = str(payload["email"])
        by_email = await db.execute(select(User).where(User.email == email))
        user = by_email.scalar_one_or_none()
        if user is None:
            user = User(
                id=user_id,
                email=email,
                hashed_password=get_password_hash(str(uuid.uuid4())),
                full_name=str(payload.get("full_name") or "ApplyMate User"),
                is_active=True,
                is_verified=False,
            )
            db.add(user)
            await db.flush()
            db.add(UserProfile(id=str(uuid.uuid4()), user_id=user_id))
            await db.commit()
            await db.refresh(user)

    return user


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = verify_token_payload(token, expected_type="access")
    if not payload:
        raise credentials_exception
    user = await _get_or_restore_ephemeral_user(db, payload)
    if user is None:
        raise credentials_exception
    return user


async def get_current_active_user(current_user=Depends(get_current_user)):
    if not current_user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user account")
    return current_user
