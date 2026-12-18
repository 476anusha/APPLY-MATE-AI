"""Notifications endpoints — backed by `notifications` table."""
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db
from app.utils.db_helpers import create_notification

router = APIRouter()


def _serialize_notif(n: Any) -> dict:
    return {
        "id": str(n.id),
        "type": n.type,
        "title": n.title,
        "message": n.message,
        "is_read": n.is_read,
        "action_url": n.action_url,
        "metadata": n.notif_metadata or {},
        "created_at": n.created_at.isoformat() if hasattr(n.created_at, "isoformat") else str(n.created_at),
    }


@router.get("")
@router.get("/")
async def list_notifications(
    unread_only: bool = Query(False),
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List user notifications (seeds an initial welcome notification on first visit)."""
    from app.models.notification import Notification

    uid = str(current_user.id)
    existing_any = (
        await db.execute(select(Notification).where(Notification.user_id == uid).limit(1))
    ).scalar_one_or_none()
    if existing_any is None:
        await create_notification(
            db,
            user_id=uid,
            notif_type="welcome",
            title="Welcome to ApplyMate AI",
            message="Upload your resume to get an instant ATS score, personalized job matches, and AI interview prep.",
            action_url="/app/resumes",
        )
        await db.commit()

    stmt = select(Notification).where(Notification.user_id == uid)
    if unread_only:
        stmt = stmt.where(Notification.is_read == False)  # noqa: E712
    stmt = stmt.order_by(Notification.is_read.asc(), Notification.created_at.desc()).limit(50)
    notifs = (await db.execute(stmt)).scalars().all()
    return [_serialize_notif(n) for n in notifs]


@router.put("/{notif_id}/read")
async def mark_read(
    notif_id: str,
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    from app.models.notification import Notification

    result = await db.execute(
        select(Notification).where(
            Notification.id == notif_id, Notification.user_id == str(current_user.id)
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    await db.commit()
    return _serialize_notif(notif)


@router.put("/read-all")
async def mark_all_read(
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    from app.models.notification import Notification

    result = await db.execute(
        select(Notification).where(
            Notification.user_id == str(current_user.id), Notification.is_read == False  # noqa: E712
        )
    )
    notifs = result.scalars().all()
    for n in notifs:
        n.is_read = True
    await db.commit()
    return {"marked_read": len(notifs)}


@router.delete("/clear", status_code=status.HTTP_204_NO_CONTENT)
async def clear_all_notifications(
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    from app.models.notification import Notification

    result = await db.execute(
        select(Notification).where(Notification.user_id == str(current_user.id))
    )
    for n in result.scalars().all():
        await db.delete(n)
    await db.commit()


@router.delete("/{notif_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_notification(
    notif_id: str,
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    from app.models.notification import Notification

    result = await db.execute(
        select(Notification).where(
            Notification.id == notif_id, Notification.user_id == str(current_user.id)
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    await db.delete(notif)
    await db.commit()
