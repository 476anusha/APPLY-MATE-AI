"""Saved Jobs endpoints — real DB implementation."""
import uuid
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db

router = APIRouter()


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class SaveJobRequest(BaseModel):
    job_id: str
    notes: Optional[str] = None
    category: Optional[str] = None


class SavedJobItem(BaseModel):
    id: str
    job_id: str
    notes: Optional[str] = None
    category: Optional[str] = None
    created_at: str
    # Flattened job fields for display
    title: Optional[str] = None
    company: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    work_type: Optional[str] = None
    salary_min: Optional[int] = None
    salary_max: Optional[int] = None
    salary_currency: Optional[str] = None
    experience_level: Optional[str] = None
    apply_url: Optional[str] = None
    skills_required: List[str] = []
    is_demo: bool = False


class MoveToTrackerRequest(BaseModel):
    notes: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _saved_job_to_dict(saved: Any, job: Any) -> SavedJobItem:
    created_str = saved.created_at.isoformat() if hasattr(saved.created_at, "isoformat") else str(saved.created_at)
    return SavedJobItem(
        id=str(saved.id),
        job_id=str(saved.job_id),
        notes=saved.notes,
        category=saved.category,
        created_at=created_str,
        title=getattr(job, "title", None) if job else None,
        company=getattr(job, "company", None) if job else None,
        location=getattr(job, "location", None) if job else None,
        employment_type=getattr(job, "employment_type", None) if job else None,
        work_type=getattr(job, "work_type", None) if job else None,
        salary_min=getattr(job, "salary_min", None) if job else None,
        salary_max=getattr(job, "salary_max", None) if job else None,
        salary_currency=getattr(job, "salary_currency", "USD") if job else None,
        experience_level=getattr(job, "experience_level", None) if job else None,
        apply_url=getattr(job, "application_url", None) if job else None,
        skills_required=list(getattr(job, "required_skills", None) or []) if job else [],
        is_demo=getattr(job, "provider", "") == "demo" if job else False,
    )


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("", response_model=List[SavedJobItem])
async def list_saved_jobs(
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List all jobs saved by the current user."""
    from app.models.saved_job import SavedJob
    from app.models.job import Job

    result = await db.execute(
        select(SavedJob)
        .where(SavedJob.user_id == str(current_user.id))
        .order_by(SavedJob.created_at.desc())
    )
    saved_jobs = result.scalars().all()

    output = []
    for sj in saved_jobs:
        job_result = await db.execute(select(Job).where(Job.id == sj.job_id))
        job = job_result.scalar_one_or_none()
        output.append(_saved_job_to_dict(sj, job))

    return output


@router.post("", response_model=SavedJobItem, status_code=status.HTTP_201_CREATED)
async def save_job(
    req: SaveJobRequest,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Save a job for future reference. Supports both DB jobs and demo jobs."""
    from datetime import datetime, timezone
    from app.api.v1.endpoints.jobs import DEMO_JOBS
    from app.models.saved_job import SavedJob
    from app.models.job import Job

    job_id = str(req.job_id)

    # Verify job exists in DB, or materialize from DEMO_JOBS
    job_result = await db.execute(select(Job).where(Job.id == job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        demo = next((j for j in DEMO_JOBS if j["id"] == job_id), None)
        if not demo:
            raise HTTPException(status_code=404, detail="Job not found")
        posted_str = str(demo.get("posted_at") or "2026-11-01T00:00:00Z").replace("Z", "+00:00")
        job = Job(
            id=demo["id"],
            external_id=demo.get("external_id", demo["id"]),
            provider=demo.get("provider", "demo"),
            title=demo["title"],
            company=demo["company"],
            company_logo_url=demo.get("company_logo_url"),
            location=demo["location"],
            is_remote=demo.get("is_remote", False),
            work_type=demo.get("work_type", "remote"),
            employment_type=demo.get("employment_type", "full-time"),
            experience_level=demo.get("experience_level", "entry"),
            salary_min=demo.get("salary_min"),
            salary_max=demo.get("salary_max"),
            salary_currency=demo.get("salary_currency", "INR"),
            description=demo.get("description", ""),
            preferred_skills=demo.get("preferred_skills", []),
            required_skills=demo.get("required_skills", []),
            application_url=demo.get("application_url", "https://example.com"),
            posted_at=datetime.fromisoformat(posted_str),
            is_active=True,
        )
        db.add(job)
        await db.flush()

    # Check for duplicate
    existing = await db.execute(
        select(SavedJob).where(
            SavedJob.user_id == str(current_user.id),
            SavedJob.job_id == job_id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Job is already saved",
        )

    saved = SavedJob(
        id=str(uuid.uuid4()),
        user_id=str(current_user.id),
        job_id=job_id,
        notes=req.notes,
        category=req.category,
    )
    db.add(saved)
    from app.utils.db_helpers import create_notification
    await create_notification(
        db,
        user_id=str(current_user.id),
        notif_type="job_match",
        title=f"Job Saved: {job.title}",
        message=f"Bookmarked {job.title} at {job.company} to your Saved Jobs.",
        action_url="/app/saved",
    )
    await db.commit()
    await db.refresh(saved)

    return _saved_job_to_dict(saved, job)


@router.delete("/{saved_job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_saved_job(
    saved_job_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Remove a job from saved list (ownership checked)."""
    from app.models.saved_job import SavedJob

    result = await db.execute(
        select(SavedJob).where(SavedJob.id == saved_job_id, SavedJob.user_id == str(current_user.id))
    )
    saved = result.scalar_one_or_none()
    if not saved:
        raise HTTPException(status_code=404, detail="Saved job not found")

    await db.delete(saved)
    await db.commit()


@router.post("/{saved_job_id}/move-to-tracker", status_code=status.HTTP_201_CREATED)
async def move_to_tracker(
    saved_job_id: str,
    req: MoveToTrackerRequest,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Create an Application record from a saved job and optionally remove it from saved."""
    from app.models.saved_job import SavedJob
    from app.models.job import Job
    from app.models.application import Application

    result = await db.execute(
        select(SavedJob).where(SavedJob.id == saved_job_id, SavedJob.user_id == str(current_user.id))
    )
    saved = result.scalar_one_or_none()
    if not saved:
        raise HTTPException(status_code=404, detail="Saved job not found")

    # Check if already tracked
    existing_app = await db.execute(
        select(Application).where(
            Application.user_id == str(current_user.id),
            Application.job_id == saved.job_id,
        )
    )
    if existing_app.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Application for this job already exists in tracker",
        )

    # Fetch job details
    job_result = await db.execute(select(Job).where(Job.id == saved.job_id))
    job = job_result.scalar_one_or_none()

    application = Application(
        id=str(uuid.uuid4()),
        user_id=str(current_user.id),
        job_id=saved.job_id,
        status="Interested",
        # Snapshot job info in case the job record is later removed
        job_title=getattr(job, "title", "Unknown Position") if job else "Unknown Position",
        company=getattr(job, "company", "Unknown Company") if job else "Unknown Company",
        job_url=getattr(job, "application_url", None) if job else None,
    )
    db.add(application)
    await db.commit()
    await db.refresh(application)

    return {
        "message": "Job moved to application tracker",
        "application_id": str(application.id),
        "status": application.status,
    }
