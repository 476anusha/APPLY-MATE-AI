"""Jobs endpoint — search, providers, get, AI job matching (`job_matches` + `job_providers`)."""
import uuid
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db

router = APIRouter()


# ── Demo job data ─────────────────────────────────────────────────────────────

DEMO_JOBS = [
    {
        "id": "demo-001", "external_id": "d001", "provider": "demo",
        "title": "Python Backend Developer", "company": "TechCorp Solutions",
        "company_logo_url": None, "location": "Bangalore, India", "is_remote": False,
        "work_type": "hybrid", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 600000, "salary_max": 1000000, "salary_currency": "INR",
        "description": "We are looking for a passionate Python developer to join our backend team. You will build scalable REST APIs, work with PostgreSQL databases, and collaborate with frontend engineers.\n\nResponsibilities:\n- Design and implement RESTful APIs using FastAPI or Django\n- Write clean, testable Python code\n- Optimize database queries with PostgreSQL and SQLAlchemy\n- Participate in code reviews and agile ceremonies\n\nRequirements:\n- 0-2 years of Python experience\n- Familiarity with FastAPI or Django\n- Understanding of SQL and ORM concepts\n- Knowledge of Git and basic CI/CD",
        "required_skills": ["Python", "FastAPI", "PostgreSQL", "Git", "REST APIs"],
        "preferred_skills": ["Docker", "Redis", "AWS", "Pytest"],
        "application_url": "https://example.com/apply/d001",
        "posted_at": "2026-11-01T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-002", "external_id": "d002", "provider": "demo",
        "title": "React Frontend Developer", "company": "Innovate Labs",
        "company_logo_url": None, "location": "Remote", "is_remote": True,
        "work_type": "remote", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 500000, "salary_max": 900000, "salary_currency": "INR",
        "description": "Join our product team to build beautiful, performant React applications. You'll work on our SaaS dashboard used by thousands of customers.\n\nResponsibilities:\n- Build responsive UI components with React and TypeScript\n- Integrate with backend REST APIs\n- Optimize application performance\n- Write unit and integration tests\n\nRequirements:\n- Strong React.js skills\n- TypeScript proficiency\n- CSS/Tailwind CSS experience\n- Understanding of state management (Redux/Zustand/Context)",
        "required_skills": ["React", "TypeScript", "JavaScript", "CSS", "Git"],
        "preferred_skills": ["Tailwind CSS", "Next.js", "GraphQL", "Vitest"],
        "application_url": "https://example.com/apply/d002",
        "posted_at": "2026-11-03T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-003", "external_id": "d003", "provider": "demo",
        "title": "Full Stack Engineer", "company": "StartupX",
        "company_logo_url": None, "location": "Hyderabad, India", "is_remote": False,
        "work_type": "onsite", "employment_type": "full-time", "experience_level": "mid",
        "salary_min": 1000000, "salary_max": 1800000, "salary_currency": "INR",
        "description": "We're a fast-growing startup seeking a Full Stack Engineer to own features end-to-end. You'll work across our Python backend and React frontend.\n\nResponsibilities:\n- Build features across the full stack (Python + React)\n- Design database schemas and write migrations\n- Implement real-time features using WebSockets\n- Deploy and monitor applications on AWS\n\nRequirements:\n- 2+ years of full-stack experience\n- Proficiency in Python (Django or FastAPI) and React\n- Experience with PostgreSQL\n- Familiarity with cloud platforms",
        "required_skills": ["Python", "React", "PostgreSQL", "REST APIs", "Git"],
        "preferred_skills": ["AWS", "Docker", "Redis", "WebSockets", "TypeScript"],
        "application_url": "https://example.com/apply/d003",
        "posted_at": "2026-11-05T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-004", "external_id": "d004", "provider": "demo",
        "title": "Data Scientist", "company": "Analytics Pro",
        "company_logo_url": None, "location": "Mumbai, India", "is_remote": True,
        "work_type": "hybrid", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 700000, "salary_max": 1200000, "salary_currency": "INR",
        "description": "Join our data science team to build ML models that drive business decisions.\n\nResponsibilities:\n- Develop and deploy machine learning models\n- Perform exploratory data analysis\n- Build data pipelines using Python\n- Communicate insights to stakeholders\n\nRequirements:\n- Strong Python skills (NumPy, Pandas, Scikit-learn)\n- Understanding of machine learning concepts\n- SQL proficiency\n- Experience with Jupyter notebooks",
        "required_skills": ["Python", "Machine Learning", "Pandas", "NumPy", "SQL"],
        "preferred_skills": ["TensorFlow", "PyTorch", "Spark", "Tableau", "Scikit-learn"],
        "application_url": "https://example.com/apply/d004",
        "posted_at": "2026-11-02T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-005", "external_id": "d005", "provider": "demo",
        "title": "DevOps Engineer", "company": "CloudFirst Technologies",
        "company_logo_url": None, "location": "Remote", "is_remote": True,
        "work_type": "remote", "employment_type": "full-time", "experience_level": "mid",
        "salary_min": 1200000, "salary_max": 2000000, "salary_currency": "INR",
        "description": "Looking for a DevOps Engineer to build and maintain our cloud infrastructure.\n\nResponsibilities:\n- Design and maintain CI/CD pipelines\n- Manage Kubernetes clusters on AWS/GCP\n- Implement monitoring and alerting\n- Collaborate with dev teams on deployment strategies\n\nRequirements:\n- 2+ years DevOps experience\n- Strong knowledge of Docker and Kubernetes\n- Experience with AWS or GCP\n- Proficiency with Terraform or Ansible",
        "required_skills": ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux"],
        "preferred_skills": ["Terraform", "Ansible", "Prometheus", "Grafana", "Python"],
        "application_url": "https://example.com/apply/d005",
        "posted_at": "2026-11-04T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-006", "external_id": "d006", "provider": "demo",
        "title": "Machine Learning Engineer", "company": "AI Ventures",
        "company_logo_url": None, "location": "Pune, India", "is_remote": False,
        "work_type": "hybrid", "employment_type": "full-time", "experience_level": "mid",
        "salary_min": 1500000, "salary_max": 2500000, "salary_currency": "INR",
        "description": "Build production-grade ML systems at scale.\n\nResponsibilities:\n- Design and implement ML pipelines\n- Deploy models to production using MLflow\n- Optimize inference performance\n- Collaborate with data scientists\n\nRequirements:\n- Strong Python and ML skills\n- Experience with PyTorch or TensorFlow\n- Understanding of MLOps practices\n- Cloud platform experience (AWS/GCP)",
        "required_skills": ["Python", "PyTorch", "TensorFlow", "MLOps", "AWS"],
        "preferred_skills": ["MLflow", "Kubernetes", "CUDA", "FastAPI", "Docker"],
        "application_url": "https://example.com/apply/d006",
        "posted_at": "2026-11-06T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-007", "external_id": "d007", "provider": "demo",
        "title": "Node.js Backend Developer", "company": "WebSolutions Inc",
        "company_logo_url": None, "location": "Chennai, India", "is_remote": False,
        "work_type": "onsite", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 500000, "salary_max": 850000, "salary_currency": "INR",
        "description": "Join our backend team to build high-performance Node.js APIs.\n\nResponsibilities:\n- Build and maintain REST APIs with Node.js and Express\n- Design MongoDB schemas\n- Implement authentication and authorization\n- Write unit and integration tests\n\nRequirements:\n- Node.js proficiency\n- Express.js experience\n- MongoDB or MySQL knowledge\n- JavaScript/TypeScript skills",
        "required_skills": ["Node.js", "JavaScript", "TypeScript", "MongoDB", "REST APIs"],
        "preferred_skills": ["Redis", "Docker", "AWS Lambda", "Jest", "GraphQL"],
        "application_url": "https://example.com/apply/d007",
        "posted_at": "2026-11-07T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-008", "external_id": "d008", "provider": "demo",
        "title": "Android Developer", "company": "Mobile First",
        "company_logo_url": None, "location": "Delhi, India", "is_remote": True,
        "work_type": "remote", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 600000, "salary_max": 1000000, "salary_currency": "INR",
        "description": "Build beautiful Android applications used by millions.\n\nResponsibilities:\n- Develop Android apps using Kotlin and Jetpack Compose\n- Integrate with REST APIs\n- Write clean, maintainable code\n- Optimize app performance\n\nRequirements:\n- Kotlin proficiency\n- Jetpack Compose experience\n- Understanding of Android architecture components\n- REST API integration experience",
        "required_skills": ["Kotlin", "Android", "Jetpack Compose", "REST APIs", "Git"],
        "preferred_skills": ["MVVM", "Coroutines", "Dagger/Hilt", "Firebase", "Room"],
        "application_url": "https://example.com/apply/d008",
        "posted_at": "2026-11-08T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-009", "external_id": "d009", "provider": "demo",
        "title": "UI/UX Designer", "company": "Design Studio",
        "company_logo_url": None, "location": "Bangalore, India", "is_remote": True,
        "work_type": "hybrid", "employment_type": "full-time", "experience_level": "entry",
        "salary_min": 500000, "salary_max": 900000, "salary_currency": "INR",
        "description": "Create beautiful user experiences for our SaaS products.\n\nResponsibilities:\n- Design user interfaces for web and mobile\n- Create wireframes, prototypes, and high-fidelity mockups\n- Conduct user research and usability testing\n- Collaborate with engineers on implementation\n\nRequirements:\n- Proficiency in Figma or Sketch\n- Understanding of UX principles\n- Portfolio demonstrating product design work\n- Basic understanding of HTML/CSS",
        "required_skills": ["Figma", "UI Design", "UX Research", "Prototyping", "Wireframing"],
        "preferred_skills": ["Framer", "HTML", "CSS", "Adobe XD", "User Testing"],
        "application_url": "https://example.com/apply/d009",
        "posted_at": "2026-11-09T00:00:00Z", "is_active": True,
    },
    {
        "id": "demo-010", "external_id": "d010", "provider": "demo",
        "title": "Cloud Solutions Architect", "company": "Enterprise Tech",
        "company_logo_url": None, "location": "Remote", "is_remote": True,
        "work_type": "remote", "employment_type": "full-time", "experience_level": "senior",
        "salary_min": 2500000, "salary_max": 4000000, "salary_currency": "INR",
        "description": "Lead cloud architecture decisions for enterprise clients.\n\nResponsibilities:\n- Design scalable cloud architectures on AWS/Azure/GCP\n- Lead technical discussions with stakeholders\n- Define cloud migration strategies\n- Mentor junior engineers\n\nRequirements:\n- 5+ years cloud experience\n- AWS/Azure/GCP certifications preferred\n- Strong architecture design skills\n- Excellent communication skills",
        "required_skills": ["AWS", "Azure", "GCP", "Terraform", "Architecture Design"],
        "preferred_skills": ["Kubernetes", "Microservices", "Security", "Cost Optimization"],
        "application_url": "https://example.com/apply/d010",
        "posted_at": "2026-11-10T00:00:00Z", "is_active": True,
    },
]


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
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Search jobs with filters and ensure job_providers table is seeded."""
    from app.utils.db_helpers import ensure_default_job_providers

    await ensure_default_job_providers(db)
    await db.commit()

    jobs = list(DEMO_JOBS)

    if q:
        q_lower = q.lower()
        jobs = [
            j for j in jobs
            if q_lower in j["title"].lower()
            or q_lower in j["company"].lower()
            or any(q_lower in s.lower() for s in j.get("required_skills", []))
        ]
    if location:
        loc_lower = location.lower()
        jobs = [j for j in jobs if loc_lower in j["location"].lower() or j["is_remote"]]
    if work_type:
        jobs = [j for j in jobs if j["work_type"] == work_type]
    if experience_level:
        jobs = [j for j in jobs if j["experience_level"] == experience_level]
    if employment_type:
        jobs = [j for j in jobs if j["employment_type"] == employment_type]
    if salary_min:
        jobs = [j for j in jobs if j.get("salary_max", 0) and j["salary_max"] >= salary_min]
    if salary_max:
        jobs = [j for j in jobs if j.get("salary_min", 0) and j["salary_min"] <= salary_max]

    total = len(jobs)
    skip = (page - 1) * size
    paginated = jobs[skip : skip + size]

    return {
        "items": paginated,
        "total": total,
        "page": page,
        "size": size,
        "pages": max(1, (total + size - 1) // size),
        "is_demo": True,
        "demo_notice": "Showing demo jobs. Connect job APIs (Adzuna/Remotive) via environment variables for live listings.",
    }


@router.get("/providers")
async def list_job_providers(
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List configured job API providers from `job_providers`."""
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
    current_user=Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List persisted job match evaluations for the current user."""
    from app.models.job import Job
    from app.models.job_match import JobMatch

    res = await db.execute(
        select(JobMatch)
        .where(JobMatch.user_id == str(current_user.id))
        .order_by(JobMatch.updated_at.desc())
        .limit(50)
    )
    matches = res.scalars().all()
    out = []
    for m in matches:
        job = (await db.execute(select(Job).where(Job.id == str(m.job_id)))).scalar_one_or_none()
        out.append({
            "id": str(m.id),
            "job_id": str(m.job_id),
            "resume_id": str(m.resume_id),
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


@router.get("/{job_id}")
async def get_job(job_id: str, db: AsyncSession = Depends(get_db)) -> Any:
    """Get a single job by ID."""
    from app.utils.db_helpers import ensure_job_record

    demo = next((j for j in DEMO_JOBS if j["id"] == job_id), None)
    if demo:
        return demo
    job = await ensure_job_record(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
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
        "required_skills": list(job.required_skills or []),
        "preferred_skills": list(job.preferred_skills or []),
        "application_url": job.application_url,
        "posted_at": str(job.posted_at),
        "is_active": job.is_active,
    }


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
    """Calculate match score against the user's resume and persist in `job_matches`."""
    from app.models.extracted_resume_data import ExtractedResumeData
    from app.models.job_match import JobMatch
    from app.models.resume import Resume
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
        resume = (
            await db.execute(
                select(Resume)
                .where(Resume.user_id == uid)
                .order_by(Resume.is_default.desc(), Resume.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    req_skills = list(job.required_skills or [])
    pref_skills = list(job.preferred_skills or [])
    all_target = req_skills + [s for s in pref_skills if s not in req_skills]

    user_skills: List[str] = []
    has_edu = False
    exp_count = 0
    if resume:
        ext = (
            await db.execute(select(ExtractedResumeData).where(ExtractedResumeData.resume_id == str(resume.id)))
        ).scalar_one_or_none()
        if ext:
            user_skills = list(ext.technical_skills or [])
            has_edu = bool(ext.education)
            exp_count = len(ext.experience or [])

    user_skills_lower = {s.lower() for s in user_skills}
    matched = [s for s in all_target if s.lower() in user_skills_lower]
    missing = [s for s in req_skills if s.lower() not in user_skills_lower]

    skill_score = round((len(matched) / max(len(req_skills), 1)) * 100, 1) if user_skills else 68.0
    skill_score = min(100.0, max(35.0, skill_score))
    experience_score = float(min(95, 55 + exp_count * 15))
    education_score = 85.0 if has_edu else 70.0
    keyword_score = round(min(100.0, (len(matched) / max(len(all_target), 1)) * 100 + 25), 1)
    overall_score = round(
        skill_score * 0.45 + experience_score * 0.25 + education_score * 0.15 + keyword_score * 0.15,
        1,
    )

    explanation = (
        f"Your resume matches {len(matched)} of {len(req_skills)} required skills for {job.title} at {job.company}."
        if user_skills
        else f"Calculated baseline match for {job.title} at {job.company}. Upload & analyze a resume for skill-specific scoring."
    )
    recommendations = [
        *( [f"Highlight hands-on work with {', '.join(missing[:3])}"] if missing else ["Strong skill alignment — tailor your summary bullets to mirror this JD"]),
        "Add measurable metrics to recent projects or internships",
    ]

    # Persist into `job_matches` when user has a resume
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
        "overall_score": overall_score,
        "skill_score": skill_score,
        "experience_score": experience_score,
        "education_score": education_score,
        "keyword_score": keyword_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "explanation": explanation,
        "recommendations": recommendations,
        "is_demo": job.provider == "demo",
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
