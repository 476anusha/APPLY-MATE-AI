"""Jobs endpoint — live job aggregation (Adzuna, Remotive, Arbeitnow), DB persistence & AI matching."""
import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db

logger = logging.getLogger(__name__)
router = APIRouter()


def _serialize_job(job: Any) -> Dict[str, Any]:
    return {
        "id": str(job.id),
        "external_id": job.external_id,
        "provider": job.provider,
        "title": job.title,
        "company": job.company,
        "company_logo_url": job.company_logo_url,
        "location": job.location,
        "is_remote": job.is_remote,
        "work_type": job.work_type,
        "employment_type": job.employment_type,
        "experience_level": job.experience_level,
        "salary_min": job.salary_min,
        "salary_max": job.salary_max,
        "salary_currency": job.salary_currency,
        "description": job.description,
        "requirements": list(job.requirements or []),
        "required_skills": list(job.required_skills or []),
        "preferred_skills": list(job.preferred_skills or []),
        "application_url": job.application_url,
        "posted_at": job.posted_at.isoformat() if hasattr(job.posted_at, "isoformat") else str(job.posted_at),
        "is_active": job.is_active,
        "is_demo": False,
    }


def _deterministic_job_uuid(provider: str, external_id: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"applymate-job:{provider}:{external_id}"))


async def _sync_live_jobs_to_db(
    db: AsyncSession,
    query: str = "",
    location: str = "",
    limit_per_provider: int = 15,
) -> Dict[str, int]:
    """Fetch live listings concurrently from Adzuna/Remotive/Arbeitnow and upsert into `jobs`."""
    from app.integrations.job_providers.adzuna import AdzunaJobProvider
    from app.integrations.job_providers.arbeitnow import ArbeitnowJobProvider
    from app.integrations.job_providers.remotive import RemotiveJobProvider
    from app.models.job import Job
    from app.models.job_provider import JobProvider

    providers = [
        AdzunaJobProvider(),
        RemotiveJobProvider(),
        ArbeitnowJobProvider(),
    ]

    results = await asyncio.gather(
        *(p.fetch_jobs(query=query or "", location=location or "", limit=limit_per_provider) for p in providers),
        return_exceptions=True,
    )

    counts: Dict[str, int] = {}
    now = datetime.now(timezone.utc)
    synced_providers: set[str] = set()

    for prov, res in zip(providers, results):
        if isinstance(res, Exception) or not isinstance(res, list):
            logger.warning("Provider %s live fetch error: %s", prov.provider_name, res)
            counts[prov.provider_name] = 0
            continue

        upserted = 0
        for item in res:
            ext_id = str(item.get("external_id") or "").strip()[:255]
            provider_name = str(item.get("provider") or prov.provider_name)[:50]
            if not ext_id:
                continue

            existing = (
                await db.execute(
                    select(Job).where(Job.external_id == ext_id, Job.provider == provider_name)
                )
            ).scalar_one_or_none()

            posted_val = item.get("posted_at")
            if isinstance(posted_val, str):
                try:
                    posted_val = datetime.fromisoformat(posted_val.replace("Z", "+00:00"))
                except Exception:
                    posted_val = now
            elif not isinstance(posted_val, datetime):
                posted_val = now

            if existing is None:
                job_id = _deterministic_job_uuid(provider_name, ext_id)
                row = Job(
                    id=job_id,
                    external_id=ext_id,
                    provider=provider_name,
                    title=str(item.get("title") or "Software Engineer")[:255],
                    company=str(item.get("company") or "Company")[:255],
                    company_logo_url=(str(item["company_logo_url"])[:1024] if item.get("company_logo_url") else None),
                    location=str(item.get("location") or "Remote")[:255],
                    is_remote=bool(item.get("is_remote", False)),
                    work_type=str(item.get("work_type") or "remote")[:20],
                    employment_type=str(item.get("employment_type") or "full-time")[:30],
                    experience_level=str(item.get("experience_level") or "mid")[:20],
                    salary_min=item.get("salary_min"),
                    salary_max=item.get("salary_max"),
                    salary_currency=(str(item["salary_currency"])[:10] if item.get("salary_currency") else None),
                    description=str(item.get("description") or ""),
                    requirements=list(item.get("requirements") or []),
                    required_skills=list(item.get("required_skills") or []),
                    preferred_skills=list(item.get("preferred_skills") or []),
                    application_url=str(item.get("application_url") or "")[:1024],
                    posted_at=posted_val,
                    is_active=True,
                )
                db.add(row)
            else:
                existing.title = str(item.get("title") or existing.title)[:255]
                existing.company = str(item.get("company") or existing.company)[:255]
                existing.location = str(item.get("location") or existing.location)[:255]
                existing.is_remote = bool(item.get("is_remote", existing.is_remote))
                existing.work_type = str(item.get("work_type") or existing.work_type)[:20]
                existing.employment_type = str(item.get("employment_type") or existing.employment_type)[:30]
                existing.experience_level = str(item.get("experience_level") or existing.experience_level)[:20]
                if item.get("salary_min"):
                    existing.salary_min = item["salary_min"]
                if item.get("salary_max"):
                    existing.salary_max = item["salary_max"]
                if item.get("description"):
                    existing.description = str(item["description"])
                if item.get("required_skills"):
                    existing.required_skills = list(item["required_skills"])
                if item.get("application_url"):
                    existing.application_url = str(item["application_url"])[:1024]
                existing.is_active = True
            upserted += 1

        counts[prov.provider_name] = upserted
        if upserted > 0:
            synced_providers.add(prov.provider_name)

    if synced_providers:
        prov_rows = (
            await db.execute(select(JobProvider).where(JobProvider.name.in_(list(synced_providers))))
        ).scalars().all()
        for p in prov_rows:
            p.last_sync_at = now
            p.is_active = True

    await db.commit()
    return counts


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("")
@router.get("/")
async def search_jobs(
    q: Optional[str] = Query(None, description="Search query"),
    location: Optional[str] = Query(None),
    work_type: Optional[str] = Query(None),
    experience_level: Optional[str] = Query(None),
    employment_type: Optional[str] = Query(None),
    salary_min: Optional[int] = Query(None),
    salary_max: Optional[int] = Query(None),
    refresh: bool = Query(False, description="Force live fetch from external APIs"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Fetch live jobs from configured providers (Adzuna, Remotive, Arbeitnow) and query DB."""
    from app.integrations.job_providers.base import is_likely_english
    from app.models.job import Job
    from app.utils.db_helpers import ensure_default_job_providers

    await ensure_default_job_providers(db)
    await db.commit()

    # Fetch live English listings from APIs on page 1, search queries, forced refresh, or <5 English DB jobs
    recent_rows = (
        await db.execute(
            select(Job.id, Job.title, Job.description)
            .where(Job.provider != "demo", Job.is_active.is_(True))
            .order_by(desc(Job.posted_at))
            .limit(100)
        )
    ).all()
    english_live_count = sum(
        1 for row in recent_rows if is_likely_english(row.description or "", row.title or "")
    )
    if refresh or english_live_count < 5 or (page == 1 and (q or location)):
        await _sync_live_jobs_to_db(
            db,
            query=(q or "").strip(),
            location=(location or "").strip(),
            limit_per_provider=15,
        )

    stmt = select(Job).where(Job.provider != "demo", Job.is_active.is_(True))
    if q:
        kw = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Job.title.ilike(kw),
                Job.company.ilike(kw),
                Job.description.ilike(kw),
            )
        )
    if location:
        loc_kw = f"%{location.strip()}%"
        stmt = stmt.where(or_(Job.location.ilike(loc_kw), Job.is_remote.is_(True)))
    if work_type:
        stmt = stmt.where(Job.work_type == work_type)
    if experience_level:
        stmt = stmt.where(Job.experience_level == experience_level)
    if employment_type:
        stmt = stmt.where(Job.employment_type == employment_type)
    if salary_min:
        stmt = stmt.where(Job.salary_max >= salary_min)
    if salary_max:
        stmt = stmt.where(Job.salary_min <= salary_max)

    all_matching = (await db.execute(stmt.order_by(desc(Job.posted_at)))).scalars().all()
    all_matching = [j for j in all_matching if is_likely_english(j.description or "", j.title or "")]
    total = len(all_matching)
    skip = (page - 1) * size
    paginated = [_serialize_job(j) for j in all_matching[skip : skip + size]]

    return {
        "items": paginated,
        "total": total,
        "page": page,
        "size": size,
        "pages": max(1, (total + size - 1) // size),
        "is_demo": False,
        "demo_notice": None,
    }


@router.post("/sync")
async def sync_live_jobs(
    q: Optional[str] = Query(None),
    location: Optional[str] = Query(None),
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Manually trigger live job sync across Adzuna, Remotive, and Arbeitnow."""
    from app.utils.db_helpers import ensure_default_job_providers

    await ensure_default_job_providers(db)
    await db.commit()
    counts = await _sync_live_jobs_to_db(db, query=q or "", location=location or "", limit_per_provider=20)
    return {"synced": counts, "total_fetched": sum(counts.values())}


@router.get("/providers")
async def list_job_providers(
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List configured live job API providers from `job_providers`."""
    from app.utils.db_helpers import ensure_default_job_providers

    providers = await ensure_default_job_providers(db)
    await db.commit()
    return [
        {
            "id": str(p.id),
            "name": p.name,
            "base_url": p.base_url,
            "is_active": p.is_active,
            "sync_interval_minutes": p.sync_interval_minutes,
            "last_sync_at": p.last_sync_at.isoformat() if p.last_sync_at else None,
        }
        for p in providers
    ]


@router.get("/matches")
async def list_job_matches(
    resume_id: Optional[str] = Query(None),
    job_id: Optional[str] = Query(None),
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List persisted job match evaluations for the current user."""
    from app.models.job import Job
    from app.models.job_match import JobMatch
    from app.models.resume import Resume

    stmt = select(JobMatch).where(JobMatch.user_id == str(current_user.id))
    if resume_id:
        stmt = stmt.where(JobMatch.resume_id == str(resume_id))
    if job_id:
        stmt = stmt.where(JobMatch.job_id == str(job_id))

    res = await db.execute(stmt.order_by(JobMatch.updated_at.desc()).limit(100))
    matches = res.scalars().all()
    out = []
    for m in matches:
        job = (await db.execute(select(Job).where(Job.id == str(m.job_id)))).scalar_one_or_none()
        resume = (await db.execute(select(Resume).where(Resume.id == str(m.resume_id)))).scalar_one_or_none()
        out.append({
            "id": str(m.id),
            "job_id": str(m.job_id),
            "resume_id": str(m.resume_id),
            "resume_title": getattr(resume, "title", None),
            "target_role": getattr(resume, "target_role", None),
            "job_title": getattr(job, "title", None),
            "company": getattr(job, "company", None),
            "overall_score": m.overall_score,
            "skill_score": m.skill_score,
            "experience_score": m.experience_score,
            "education_score": m.education_score,
            "keyword_score": m.keyword_score,
            "matched_skills": list(m.matched_skills or []),
            "missing_skills": list(m.missing_skills or []),
            "recommendations": list(m.recommendations or []),
            "explanation": m.explanation or "",
            "created_at": str(m.created_at),
        })
    return out


async def _translate_job_to_english_if_needed(db: AsyncSession, job: Any) -> None:
    """Translate a legacy non-English DB job description into English and cache it when AI is configured."""
    from app.integrations.ai.factory import get_ai_provider
    from app.integrations.job_providers.base import is_likely_english

    desc_text = (getattr(job, "description", None) or "").strip()
    title_text = (getattr(job, "title", None) or "").strip()
    if not desc_text or is_likely_english(desc_text, title_text):
        return

    ai = get_ai_provider()
    system_prompt = (
        "Translate the following job description accurately into clear, natural English. "
        "Preserve paragraph breaks and bullet points. Output ONLY the translated text with no preamble or commentary."
    )
    translated = ""
    try:
        if hasattr(ai, "_call_gemini") and getattr(ai, "_client", None) is not None:
            translated = await asyncio.to_thread(
                ai._call_gemini,
                desc_text[:8000],
                system_instruction=system_prompt,
                retries=0,
            )
        elif hasattr(ai, "_call_openai") and getattr(ai, "client", None) is not None:
            translated = await asyncio.to_thread(
                ai._call_openai,
                desc_text[:8000],
                system_instruction=system_prompt,
            )
    except Exception as exc:
        logger.warning("Failed to translate job %s to English: %s", getattr(job, "id", ""), exc)
        return

    translated = (translated or "").strip()
    if translated and is_likely_english(translated, title_text):
        job.description = translated
        await db.commit()
        await db.refresh(job)


@router.get("/{job_id}")
async def get_job(job_id: str, db: AsyncSession = Depends(get_db)) -> Any:
    """Get a single live job by ID from DB (translating legacy non-English descriptions when AI is configured)."""
    from app.utils.db_helpers import ensure_job_record

    job = await ensure_job_record(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await _translate_job_to_english_if_needed(db, job)
    return _serialize_job(job)


class MatchRequest(BaseModel):
    job_id: str
    resume_id: Optional[str] = None


class MatchPathRequest(BaseModel):
    resume_id: Optional[str] = None


@router.post("/match")
async def match_job(
    req: MatchRequest,
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Calculate genuine match score against user's analyzed resume (or career profile) and persist in `job_matches`."""
    import re
    from app.integrations.job_providers.base import NON_SKILL_TAGS, extract_job_skills
    from app.models.extracted_resume_data import ExtractedResumeData
    from app.models.job_match import JobMatch
    from app.models.resume import Resume
    from app.models.user_profile import UserProfile
    from app.utils.db_helpers import create_notification, ensure_job_record, record_usage

    job = await ensure_job_record(db, req.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    uid = str(current_user.id)
    resume = None
    if req.resume_id:
        resume = (
            await db.execute(select(Resume).where(Resume.id == str(req.resume_id), Resume.user_id == uid))
        ).scalar_one_or_none()
        if resume is None:
            raise HTTPException(status_code=404, detail="Selected resume not found.")
    else:
        resume = (
            await db.execute(
                select(Resume)
                .where(Resume.user_id == uid)
                .order_by(Resume.is_default.desc(), Resume.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    ext = None
    if resume is not None:
        ext = (
            await db.execute(select(ExtractedResumeData).where(ExtractedResumeData.resume_id == str(resume.id)))
        ).scalar_one_or_none()

    profile = (
        await db.execute(select(UserProfile).where(UserProfile.user_id == uid))
    ).scalar_one_or_none()
    profile_skills = list(getattr(profile, "skills", None) or []) if profile else []

    if resume is None and not profile_skills:
        raise HTTPException(
            status_code=400,
            detail="No resume uploaded yet. Please upload and analyze your resume first (or add skills in Settings -> Career) to calculate an accurate match score.",
        )

    user_skills: List[str] = []
    has_edu = False
    exp_count = 0
    resume_text = ""

    if ext is not None:
        user_skills = list(ext.technical_skills or []) + list(ext.soft_skills or [])
        has_edu = bool(ext.education)
        exp_count = len(ext.experience or [])
        resume_text = " ".join(
            filter(
                None,
                [
                    getattr(resume, "target_role", None),
                    ext.summary,
                    ext.raw_text,
                    " ".join(user_skills),
                ],
            )
        )
    elif resume is not None:
        raise HTTPException(
            status_code=400,
            detail=f"Resume '{resume.title}' has not been analyzed yet. Please click 'Analyze with AI' on My Resumes first.",
        )

    if not user_skills and profile_skills:
        user_skills = profile_skills
        resume_text = " ".join(user_skills)

    if resume is not None and ext is not None and not user_skills and not (ext.raw_text or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Your resume needs to be analyzed before matching. Click 'Analyze with AI' on My Resumes first.",
        )

    # Filter out non-skill labels like "Remote" and enrich skills from job title/description if needed
    raw_req = [s for s in (job.required_skills or []) if str(s).strip().lower() not in NON_SKILL_TAGS]
    raw_pref = [s for s in (job.preferred_skills or []) if str(s).strip().lower() not in NON_SKILL_TAGS]
    if not raw_req:
        raw_req = extract_job_skills(f"{job.title}\n{job.description}")
    all_target = raw_req + [s for s in raw_pref if s not in raw_req]

    user_skills_lower = {s.strip().lower() for s in user_skills if isinstance(s, str) and s.strip()}
    resume_text_lower = resume_text.lower()

    matched: List[str] = []
    missing: List[str] = []
    for target in all_target:
        tl = target.lower()
        if tl in user_skills_lower or (len(tl) >= 3 and re.search(r"\b" + re.escape(tl) + r"\b", resume_text_lower)):
            matched.append(target)
        elif target in raw_req:
            missing.append(target)

    # Real domain/keyword overlap between job text and resume text
    stop_words = {"with", "from", "that", "this", "have", "will", "your", "team", "work", "experience", "role", "years", "using"}
    job_tokens = {
        w for w in re.findall(r"\b[a-zA-Z]{4,}\b", f"{job.title} {job.description[:1500]}".lower())
        if w not in stop_words
    }
    resume_tokens = {
        w for w in re.findall(r"\b[a-zA-Z]{4,}\b", resume_text_lower)
        if w not in stop_words
    }
    overlap_tokens = job_tokens.intersection(resume_tokens)
    keyword_score = round(min(100.0, (len(overlap_tokens) / max(min(len(job_tokens), 40), 1)) * 100.0 * 1.4), 1)

    matched_req = [s for s in matched if s in raw_req]
    matched_pref = [s for s in matched if s not in raw_req]

    if raw_req:
        skill_score = round(min(100.0, (len(matched_req) / len(raw_req)) * 100.0), 1)
    else:
        skill_score = keyword_score

    # Compare experience against job seniority
    req_level = (job.experience_level or "mid").lower()
    if req_level == "senior":
        experience_score = float(min(95, 25 + exp_count * 22))
    elif req_level == "entry":
        experience_score = float(min(95, 60 + exp_count * 15))
    else:
        experience_score = float(min(95, 35 + exp_count * 22))

    education_score = 85.0 if has_edu else 50.0
    overall_score = round(
        skill_score * 0.45 + experience_score * 0.25 + education_score * 0.15 + keyword_score * 0.15,
        1,
    )

    if raw_req:
        pref_note = f" and {len(matched_pref)} preferred" if matched_pref else ""
        explanation = f"Your resume matches {len(matched_req)} of {len(raw_req)} required skills{pref_note} for {job.title} at {job.company}."
    else:
        explanation = f"Evaluated profile and keyword alignment ({keyword_score:.0f}%) for {job.title} at {job.company}."

    recommendations = [
        *([f"Develop or highlight experience with {', '.join(missing[:3])}"] if missing else ["Strong skill alignment — tailor your summary bullets to mirror this role"]),
        "Include quantifiable project metrics relevant to this role",
    ]

    if resume:
        existing_match = (
            await db.execute(
                select(JobMatch).where(
                    JobMatch.user_id == uid,
                    JobMatch.job_id == str(job.id),
                    JobMatch.resume_id == str(resume.id),
                )
            )
        ).scalar_one_or_none()
        if existing_match is None:
            existing_match = JobMatch(
                id=str(uuid.uuid4()),
                user_id=uid,
                job_id=str(job.id),
                resume_id=str(resume.id),
                overall_score=overall_score,
                skill_score=skill_score,
                experience_score=experience_score,
                education_score=education_score,
                keyword_score=keyword_score,
            )
            db.add(existing_match)
        existing_match.overall_score = overall_score
        existing_match.skill_score = skill_score
        existing_match.experience_score = experience_score
        existing_match.education_score = education_score
        existing_match.keyword_score = keyword_score
        existing_match.matched_skills = matched
        existing_match.missing_skills = missing
        existing_match.recommendations = recommendations
        existing_match.explanation = explanation

    await record_usage(db, uid, "job_match", metadata={"job_id": str(job.id)})
    await create_notification(
        db,
        user_id=uid,
        notif_type="job_match",
        title=f"Job Match: {overall_score:.0f}% for {job.title}",
        message=f"Evaluated your match with {job.company}. Matched {len(matched)} skills.",
        action_url=f"/app/jobs/{job.id}",
    )
    await db.commit()

    return {
        "job_id": str(job.id),
        "resume_id": str(resume.id) if resume else req.resume_id,
        "resume_title": resume.title if resume else None,
        "target_role": getattr(resume, "target_role", None) if resume else None,
        "overall_score": overall_score,
        "skill_score": skill_score,
        "experience_score": experience_score,
        "education_score": education_score,
        "keyword_score": keyword_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "explanation": explanation,
        "recommendations": recommendations,
        "is_demo": False,
    }


@router.post("/{job_id}/match")
async def match_job_by_path(
    job_id: str,
    req: Optional[MatchPathRequest] = None,
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Path-param alias for job matching (`POST /jobs/{job_id}/match`)."""
    body = MatchRequest(job_id=job_id, resume_id=req.resume_id if req else None)
    return await match_job(body, current_user, db)
