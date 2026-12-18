"""Shared async DB helpers for notifications, usage records, plans, providers, and job persistence."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession


DEFAULT_PLANS_DATA = [
    {
        "name": "free",
        "display_name": "Free",
        "price_monthly": 0.0,
        "price_yearly": 0.0,
        "max_resume_uploads": 2,
        "max_ai_analyses_per_month": 5,
        "max_cover_letters_per_month": 5,
        "max_job_matches_per_month": 20,
        "features": [
            "2 resume uploads",
            "5 AI analyses/month",
            "Job discovery",
            "Basic application tracker",
        ],
    },
    {
        "name": "pro",
        "display_name": "Pro",
        "price_monthly": 12.0,
        "price_yearly": 99.0,
        "max_resume_uploads": 10,
        "max_ai_analyses_per_month": 50,
        "max_cover_letters_per_month": 25,
        "max_job_matches_per_month": 100,
        "features": [
            "10 resume uploads",
            "50 AI analyses/month",
            "Resume tailoring",
            "Cover letter generation",
            "Interview preparation",
            "Advanced analytics",
        ],
    },
    {
        "name": "premium",
        "display_name": "Premium",
        "price_monthly": 29.0,
        "price_yearly": 239.0,
        "max_resume_uploads": 999,
        "max_ai_analyses_per_month": 200,
        "max_cover_letters_per_month": 999,
        "max_job_matches_per_month": 999,
        "features": [
            "Unlimited resume uploads",
            "200 AI analyses/month",
            "Advanced agent workflows",
            "Priority support",
            "Extended analytics",
            "Multiple resume versions",
        ],
    },
]

DEFAULT_JOB_PROVIDERS = [
    {"name": "remotive", "base_url": "https://remotive.com/api/remote-jobs", "is_active": True, "sync_interval_minutes": 30},
    {"name": "arbeitnow", "base_url": "https://www.arbeitnow.com/api/job-board-api", "is_active": True, "sync_interval_minutes": 30},
    {"name": "adzuna", "base_url": "https://api.adzuna.com/v1/api/jobs", "is_active": False, "sync_interval_minutes": 60},
]


def _month_bounds(now: Optional[datetime] = None) -> tuple[datetime, datetime]:
    cur = now or datetime.now(timezone.utc)
    start = datetime(cur.year, cur.month, 1, tzinfo=timezone.utc)
    if cur.month == 12:
        end = datetime(cur.year + 1, 1, 1, tzinfo=timezone.utc)
    else:
        end = datetime(cur.year, cur.month + 1, 1, tzinfo=timezone.utc)
    return start, end


async def create_notification(
    db: AsyncSession,
    user_id: str,
    notif_type: str,
    title: str,
    message: str,
    action_url: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> Any:
    """Persist a user notification in the `notifications` table."""
    from app.models.notification import Notification

    notif = Notification(
        id=str(uuid.uuid4()),
        user_id=str(user_id),
        type=notif_type,
        title=title[:255],
        message=message,
        is_read=False,
        action_url=action_url,
        notif_metadata=metadata,
    )
    db.add(notif)
    await db.flush()
    return notif


async def record_usage(
    db: AsyncSession,
    user_id: str,
    action_type: str,
    count: int = 1,
    metadata: Optional[Dict[str, Any]] = None,
) -> Any:
    """Insert a monthly usage record into `usage_records`."""
    from app.models.subscription import UsageRecord

    start, end = _month_bounds()
    rec = UsageRecord(
        id=str(uuid.uuid4()),
        user_id=str(user_id),
        action_type=action_type,
        count=count,
        period_start=start,
        period_end=end,
        usage_metadata=metadata,
    )
    db.add(rec)
    await db.flush()
    return rec


async def get_monthly_usage_summary(db: AsyncSession, user_id: str) -> Dict[str, int]:
    """Aggregate current month usage counts across `usage_records` and live DB tables."""
    from app.models.cover_letter import CoverLetter
    from app.models.extracted_resume_data import ExtractedResumeData
    from app.models.job_match import JobMatch
    from app.models.resume import Resume
    from app.models.subscription import UsageRecord

    start, _ = _month_bounds()
    res = await db.execute(
        select(UsageRecord.action_type, func.sum(UsageRecord.count))
        .where(UsageRecord.user_id == str(user_id), UsageRecord.created_at >= start)
        .group_by(UsageRecord.action_type)
    )
    counts = {row[0]: int(row[1] or 0) for row in res.all()}

    # Ensure minimums reflect actual persisted rows if actions happened prior to tracking
    resume_cnt = (
        await db.execute(select(func.count(Resume.id)).where(Resume.user_id == str(user_id)))
    ).scalar() or 0
    analyzed_cnt = (
        await db.execute(
            select(func.count(ExtractedResumeData.id)).where(
                ExtractedResumeData.user_id == str(user_id),
                ExtractedResumeData.overall_score.isnot(None),
            )
        )
    ).scalar() or 0
    cl_cnt = (
        await db.execute(select(func.count(CoverLetter.id)).where(CoverLetter.user_id == str(user_id)))
    ).scalar() or 0
    match_cnt = (
        await db.execute(select(func.count(JobMatch.id)).where(JobMatch.user_id == str(user_id)))
    ).scalar() or 0

    return {
        "resume_uploads": max(counts.get("resume_upload", 0), int(resume_cnt)),
        "ai_analyses": max(counts.get("ai_analysis", 0), int(analyzed_cnt)),
        "cover_letters": max(counts.get("cover_letter", 0), int(cl_cnt)),
        "job_matches": max(counts.get("job_match", 0), int(match_cnt)),
    }


async def ensure_default_plans(db: AsyncSession) -> List[Any]:
    """Ensure Free/Pro/Premium plans exist in `subscription_plans`."""
    from app.models.subscription import SubscriptionPlan

    existing_res = await db.execute(select(SubscriptionPlan))
    existing = {p.name: p for p in existing_res.scalars().all()}

    created = False
    for pdata in DEFAULT_PLANS_DATA:
        if pdata["name"] not in existing:
            plan = SubscriptionPlan(id=str(uuid.uuid4()), **pdata, is_active=True)
            db.add(plan)
            existing[pdata["name"]] = plan
            created = True
    if created:
        await db.flush()

    order = {"free": 0, "pro": 1, "premium": 2}
    return sorted(existing.values(), key=lambda p: order.get(p.name, 99))


async def get_or_create_user_subscription(db: AsyncSession, user_id: str) -> tuple[Any, Any]:
    """Fetch user's active `UserSubscription` + `SubscriptionPlan`, defaulting to Free."""
    from app.models.subscription import SubscriptionPlan, UserSubscription

    plans = await ensure_default_plans(db)
    free_plan = next((p for p in plans if p.name == "free"), plans[0])

    sub_res = await db.execute(
        select(UserSubscription)
        .where(UserSubscription.user_id == str(user_id), UserSubscription.status == "active")
        .order_by(UserSubscription.created_at.desc())
        .limit(1)
    )
    sub = sub_res.scalar_one_or_none()
    if sub is None:
        now = datetime.now(timezone.utc)
        sub = UserSubscription(
            id=str(uuid.uuid4()),
            user_id=str(user_id),
            plan_id=str(free_plan.id),
            status="active",
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
            payment_provider="demo",
        )
        db.add(sub)
        await db.flush()
        plan = free_plan
    else:
        plan_res = await db.execute(
            select(SubscriptionPlan).where(SubscriptionPlan.id == str(sub.plan_id))
        )
        plan = plan_res.scalar_one_or_none() or free_plan

    return sub, plan


async def ensure_default_job_providers(db: AsyncSession) -> List[Any]:
    """Seed real job API providers (`remotive`, `arbeitnow`, `adzuna`) and reflect live env config."""
    from app.core.config import settings
    from app.models.job_provider import JobProvider

    adzuna_enabled = bool((settings.ADZUNA_APP_ID or "").strip() and (settings.ADZUNA_API_KEY or "").strip())

    res = await db.execute(select(JobProvider))
    existing = {p.name: p for p in res.scalars().all()}

    # Remove legacy demo provider entry if present from earlier seeding
    if "demo" in existing:
        await db.delete(existing.pop("demo"))
        await db.flush()

    for item in DEFAULT_JOB_PROVIDERS:
        active_flag = adzuna_enabled if item["name"] == "adzuna" else item["is_active"]
        base_url = (
            settings.REMOTIVE_API_URL if item["name"] == "remotive"
            else settings.ARBEITNOW_API_URL if item["name"] == "arbeitnow"
            else item["base_url"]
        )
        if item["name"] not in existing:
            prov = JobProvider(
                id=str(uuid.uuid4()),
                name=item["name"],
                base_url=base_url,
                is_active=active_flag,
                sync_interval_minutes=item["sync_interval_minutes"],
                last_sync_at=datetime.now(timezone.utc) if active_flag else None,
            )
            db.add(prov)
            existing[item["name"]] = prov
        else:
            existing[item["name"]].is_active = active_flag
            existing[item["name"]].base_url = base_url
    await db.flush()
    return list(existing.values())


async def ensure_job_record(db: AsyncSession, job_id: str) -> Optional[Any]:
    """Fetch a `Job` row from the database by ID."""
    from app.models.job import Job

    res = await db.execute(select(Job).where(Job.id == str(job_id)))
    return res.scalar_one_or_none()


async def record_agent_task(
    db: AsyncSession,
    user_id: str,
    task_type: str,
    input_data: Dict[str, Any],
    output_data: Optional[Dict[str, Any]] = None,
    conversation_id: Optional[str] = None,
    status: str = "completed",
) -> Any:
    """Persist an AI execution entry into `agent_tasks`."""
    from app.models.agent_task import AgentTask

    task = AgentTask(
        id=str(uuid.uuid4()),
        user_id=str(user_id),
        conversation_id=conversation_id,
        task_type=task_type,
        status=status,
        input_data=input_data,
        output_data=output_data,
        requires_approval=False,
    )
    db.add(task)
    await db.flush()
    return task
