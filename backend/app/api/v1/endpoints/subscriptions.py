"""Subscriptions endpoint — backed by `subscription_plans`, `user_subscriptions`, and `usage_records`."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db
from app.utils.db_helpers import (
    create_notification,
    ensure_default_plans,
    get_monthly_usage_summary,
    get_or_create_user_subscription,
)

router = APIRouter()


class UpgradePlanRequest(BaseModel):
    plan_id: Optional[str] = None
    plan_name: Optional[str] = None
    billing_cycle: str = "monthly"


def _serialize_plan(plan: Any) -> dict:
    return {
        "id": plan.name,
        "db_id": str(plan.id),
        "name": plan.display_name,
        "slug": plan.name,
        "price_monthly": plan.price_monthly,
        "price_yearly": plan.price_yearly,
        "features": list(plan.features or []),
        "limits": {
            "resume_uploads": plan.max_resume_uploads,
            "ai_analyses": plan.max_ai_analyses_per_month,
            "cover_letters": plan.max_cover_letters_per_month,
            "job_matches": plan.max_job_matches_per_month,
        },
        "recommended": plan.name == "pro",
    }


@router.get("/plans")
async def list_plans(db: AsyncSession = Depends(get_db)) -> Any:
    """Return all subscription plans from `subscription_plans`."""
    plans = await ensure_default_plans(db)
    await db.commit()
    return [_serialize_plan(p) for p in plans]


@router.get("/my-subscription")
async def my_subscription(
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Return the user's active DB subscription and current month usage counts."""
    sub, plan = await get_or_create_user_subscription(db, str(current_user.id))
    usage = await get_monthly_usage_summary(db, str(current_user.id))
    await db.commit()
    return {
        "id": str(sub.id),
        "plan": _serialize_plan(plan),
        "status": sub.status,
        "usage": usage,
        "period_start": sub.current_period_start.isoformat() if sub.current_period_start else None,
        "period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
    }


@router.post("/upgrade")
async def upgrade_plan(
    req: Optional[UpgradePlanRequest] = None,
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Switch user's active plan in `user_subscriptions` (demo billing mode)."""
    from app.models.subscription import SubscriptionPlan, UserSubscription

    plans = await ensure_default_plans(db)
    target_key = ((req.plan_name or req.plan_id) if req else None) or "pro"
    target_plan = next(
        (p for p in plans if p.name == target_key.lower() or str(p.id) == target_key),
        None,
    )
    if not target_plan:
        raise HTTPException(status_code=404, detail="Subscription plan not found")

    sub, _ = await get_or_create_user_subscription(db, str(current_user.id))
    now = datetime.now(timezone.utc)
    days = 365 if (req and req.billing_cycle == "yearly") else 30
    sub.plan_id = str(target_plan.id)
    sub.status = "active"
    sub.current_period_start = now
    sub.current_period_end = now + timedelta(days=days)
    sub.payment_provider = "demo"

    await create_notification(
        db,
        user_id=str(current_user.id),
        notif_type="subscription",
        title=f"Plan updated to {target_plan.display_name}",
        message=f"Your subscription is now on the {target_plan.display_name} plan (demo billing mode).",
        action_url="/app/settings?tab=subscription",
    )
    await db.commit()

    usage = await get_monthly_usage_summary(db, str(current_user.id))
    return {
        "message": f"Switched to {target_plan.display_name} plan (demo mode).",
        "demo": True,
        "plan": _serialize_plan(target_plan),
        "status": sub.status,
        "usage": usage,
        "period_end": sub.current_period_end.isoformat(),
    }
