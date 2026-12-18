"""Resume management endpoints — file upload, parsing, analysis."""
import os
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, List, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_active_user
from app.database import get_db

router = APIRouter()

# Directory where uploaded resumes are stored locally (use /tmp on Vercel)
UPLOAD_DIR = Path("/tmp/uploads") if os.getenv("VERCEL") else (Path(__file__).resolve().parents[5] / "uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_TYPES = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/msword": "doc",
}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class ExtractedDataSchema(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    summary: Optional[str] = None
    skills: List[str] = []
    soft_skills: List[str] = []
    education: List[dict] = []
    experience: List[dict] = []
    projects: List[dict] = []
    certifications: List[str] = []
    achievements: List[str] = []
    languages: List[str] = []
    raw_text: Optional[str] = None


class ResumeAnalysisResponse(BaseModel):
    resume_id: str
    score: int
    target_role: Optional[str] = None
    summary: str
    strengths: List[str] = []
    improvements: List[str] = []
    missing_keywords: List[str] = []
    section_scores: dict = {}


class ResumeSummary(BaseModel):
    id: str
    title: str
    target_role: Optional[str] = None
    file_name: str
    file_url: str
    file_type: str
    file_size: int
    is_default: bool
    is_parsed: bool
    parse_status: str
    overall_score: Optional[int] = None
    parsed_skills: List[str] = []
    extracted_data: Optional[ExtractedDataSchema] = None
    analysis: Optional[ResumeAnalysisResponse] = None
    created_at: str
    updated_at: str


class ResumeUpdateRequest(BaseModel):
    title: Optional[str] = None
    target_role: Optional[str] = None


class AnalyzeResumeRequest(BaseModel):
    target_role: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _resume_to_dict(resume: Any, extracted: Any = None) -> ResumeSummary:
    skills: List[str] = []
    ext_schema: Optional[ExtractedDataSchema] = None
    analysis_schema: Optional[ResumeAnalysisResponse] = None

    if extracted:
        raw_skills = extracted.technical_skills or []
        skills = list(raw_skills) if isinstance(raw_skills, (list, tuple)) else []
        ext_schema = ExtractedDataSchema(
            full_name=extracted.full_name,
            email=extracted.email,
            phone=extracted.phone,
            summary=extracted.summary,
            skills=skills,
            soft_skills=list(extracted.soft_skills or []),
            education=list(extracted.education or []),
            experience=list(extracted.experience or []),
            projects=list(extracted.projects or []),
            certifications=list(extracted.certifications or []),
            achievements=list(extracted.achievements or []),
            languages=[],
            raw_text=extracted.raw_text,
        )

        if extracted.overall_score is not None:
            role_val = getattr(resume, "target_role", None)
            analysis_schema = ResumeAnalysisResponse(
                resume_id=str(resume.id),
                score=int(extracted.overall_score),
                target_role=role_val,
                summary=(
                    f"ATS evaluation for {role_val}: {int(extracted.overall_score)}% overall score."
                    if role_val
                    else "Resume analysis complete."
                ),
                strengths=list(extracted.strengths or []),
                improvements=list(extracted.suggestions or extracted.weaknesses or []),
                missing_keywords=list(extracted.missing_keywords or []),
                section_scores=dict(extracted.section_scores or {}),
            )

    created_str = resume.created_at.isoformat() if hasattr(resume.created_at, "isoformat") else str(resume.created_at)
    updated_str = resume.updated_at.isoformat() if hasattr(resume.updated_at, "isoformat") else str(resume.updated_at)

    return ResumeSummary(
        id=str(resume.id),
        title=resume.title,
        target_role=getattr(resume, "target_role", None),
        file_name=resume.file_name,
        file_url=resume.file_url,
        file_type=resume.file_type,
        file_size=resume.file_size,
        is_default=resume.is_default,
        is_parsed=resume.is_parsed,
        parse_status=resume.parse_status,
        overall_score=getattr(extracted, "overall_score", None) if extracted else None,
        parsed_skills=skills,
        extracted_data=ext_schema,
        analysis=analysis_schema,
        created_at=created_str,
        updated_at=updated_str,
    )


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/upload", response_model=ResumeSummary, status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    title: str = Form(default=""),
    target_role: str = Form(default=""),
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Upload a new resume (PDF or DOCX). Validates type, size, and stores target role."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData
    from app.utils.file_parser import extract_text

    content_type = file.content_type or ""
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only PDF and DOCX files are allowed.",
        )

    # Read contents and validate size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="File size exceeds the 10 MB limit.",
        )

    file_ext = ALLOWED_TYPES[content_type]
    file_id = str(uuid.uuid4())
    safe_name = f"{file_id}.{file_ext}"
    dest = UPLOAD_DIR / safe_name

    # Save to disk (best effort for local; /tmp on serverless)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(dest, "wb") as f:
        f.write(contents)

    # Cache extracted raw_text in DB so serverless containers can analyze without shared disk
    extracted_raw_text = ""
    try:
        extracted_raw_text = extract_text(file.filename or safe_name, contents)
    except Exception:
        extracted_raw_text = ""

    effective_title = title.strip() or (file.filename or "My Resume").rsplit(".", 1)[0]
    effective_role = target_role.strip() or None

    resume = Resume(
        id=file_id,
        user_id=str(current_user.id),
        title=effective_title,
        target_role=effective_role,
        file_name=file.filename or safe_name,
        file_url=f"/api/v1/resumes/{file_id}/download",
        file_type=file_ext,
        file_size=len(contents),
        file_content=contents,
        is_default=False,
        is_parsed=False,
        parse_status="pending",
    )

    # If this is the user's first resume, make it default
    result = await db.execute(
        select(Resume).where(Resume.user_id == str(current_user.id)).limit(1)
    )
    if result.scalar_one_or_none() is None:
        resume.is_default = True

    db.add(resume)
    await db.flush()

    if extracted_raw_text:
        db.add(
            ExtractedResumeData(
                id=str(uuid.uuid4()),
                resume_id=file_id,
                user_id=str(current_user.id),
                raw_text=extracted_raw_text,
            )
        )

    from app.utils.db_helpers import create_notification, record_usage
    await record_usage(db, str(current_user.id), "resume_upload", metadata={"resume_id": file_id})
    await create_notification(
        db,
        user_id=str(current_user.id),
        notif_type="task_complete",
        title=f"Resume Uploaded: {effective_title}",
        message="Click 'Analyze with AI' to extract your skills and compute your ATS score.",
        action_url="/app/resumes",
    )

    await db.commit()
    await db.refresh(resume)

    return _resume_to_dict(resume)


@router.get("", response_model=List[ResumeSummary])
async def list_resumes(
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List all resumes for the current user with extracted data."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume)
        .where(Resume.user_id == str(current_user.id))
        .order_by(Resume.created_at.desc())
    )
    resumes = result.scalars().all()

    output = []
    for r in resumes:
        ext_result = await db.execute(
            select(ExtractedResumeData).where(ExtractedResumeData.resume_id == r.id)
        )
        extracted = ext_result.scalar_one_or_none()
        output.append(_resume_to_dict(r, extracted))

    return output


@router.get("/{resume_id}", response_model=ResumeSummary)
async def get_resume(
    resume_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get a specific resume by ID."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()

    return _resume_to_dict(resume, extracted)


@router.get("/{resume_id}/download")
async def download_resume(
    resume_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Download the stored resume binary (DB -> disk -> extracted text fallback)."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    mime_map = {
        "pdf": "application/pdf",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc": "application/msword",
    }
    safe_filename = os.path.basename(resume.file_name or f"{resume.title}.{resume.file_type}").replace('"', "")

    # 1. Serve persisted bytes from database (works on Vercel serverless across cold starts)
    content_bytes: Optional[bytes] = getattr(resume, "file_content", None)

    # 2. Fallback to disk path if uploaded locally
    if not content_bytes:
        candidates = [
            UPLOAD_DIR / f"{resume.id}.{resume.file_type}",
            UPLOAD_DIR / os.path.basename(resume.file_url or ""),
        ]
        for disk_path in candidates:
            if disk_path.is_file():
                content_bytes = disk_path.read_bytes()
                break

    if content_bytes:
        media_type = mime_map.get((resume.file_type or "").lower(), "application/octet-stream")
        return Response(
            content=content_bytes,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{safe_filename}"',
                "Access-Control-Expose-Headers": "Content-Disposition",
            },
        )

    # 3. Legacy fallback for pre-migration ephemeral serverless uploads: export parsed text
    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()
    if extracted and (extracted.raw_text or extracted.summary or extracted.technical_skills):
        text_parts = []
        if extracted.raw_text:
            text_parts.append(extracted.raw_text)
        else:
            if extracted.full_name:
                text_parts.append(extracted.full_name)
            if extracted.email or extracted.phone:
                text_parts.append(" | ".join(filter(None, [extracted.email, extracted.phone])))
            if extracted.summary:
                text_parts.append(f"\nSUMMARY\n{extracted.summary}")
            if extracted.technical_skills:
                text_parts.append(f"\nSKILLS\n{', '.join(extracted.technical_skills)}")
        base_name = safe_filename.rsplit(".", 1)[0]
        return Response(
            content="\n".join(text_parts).encode("utf-8"),
            media_type="text/plain; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{base_name}_extracted.txt"',
                "Access-Control-Expose-Headers": "Content-Disposition",
            },
        )

    raise HTTPException(
        status_code=404,
        detail="Resume file binary is unavailable. Please re-upload this resume to store it permanently.",
    )


@router.put("/{resume_id}", response_model=ResumeSummary)
async def update_resume(
    resume_id: str,
    req: ResumeUpdateRequest,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Update resume metadata (e.g., title)."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    if req.title is not None:
        resume.title = req.title
    if req.target_role is not None:
        resume.target_role = req.target_role.strip() or None

    await db.commit()
    await db.refresh(resume)

    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()

    return _resume_to_dict(resume, extracted)


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resume(
    resume_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a resume (file + DB record). Ownership verified."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Delete extracted data first
    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()
    if extracted:
        await db.delete(extracted)

    # Delete file from disk
    file_path = UPLOAD_DIR / os.path.basename(resume.file_url)
    if file_path.exists():
        file_path.unlink()

    was_default = resume.is_default
    await db.delete(resume)
    await db.commit()

    # If deleted resume was default, assign default to next available
    if was_default:
        next_result = await db.execute(
            select(Resume)
            .where(Resume.user_id == str(current_user.id))
            .order_by(Resume.created_at.desc())
            .limit(1)
        )
        next_resume = next_result.scalar_one_or_none()
        if next_resume:
            next_resume.is_default = True
            await db.commit()


@router.post("/{resume_id}/set-default", response_model=ResumeSummary)
async def set_default_resume(
    resume_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Mark a resume as the user's default resume."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    # Clear existing default
    all_result = await db.execute(
        select(Resume).where(Resume.user_id == str(current_user.id))
    )
    for r in all_result.scalars().all():
        r.is_default = False

    # Set new default
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    resume.is_default = True
    await db.commit()
    await db.refresh(resume)

    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()

    return _resume_to_dict(resume, extracted)


@router.post("/{resume_id}/analyze", response_model=ResumeAnalysisResponse)
async def analyze_resume(
    resume_id: str,
    force: bool = False,
    target_role: Optional[str] = None,
    body: Optional[AnalyzeResumeRequest] = Body(default=None),
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """
    Parse file text, extract structured data via AI, then score the resume for `target_role`.
    If already analyzed for the same role and force=False, returns saved analysis immediately.
    """
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData
    from app.utils.file_parser import extract_text_from_file
    from app.integrations.ai.factory import get_ai_provider

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    requested_role = (target_role or (body.target_role if body else None) or "").strip() or None
    if requested_role and requested_role != getattr(resume, "target_role", None):
        resume.target_role = requested_role
        force = True  # Re-score whenever target role changes

    effective_role = requested_role or getattr(resume, "target_role", None)

    # Check if already analyzed — return existing data instantly if force is False
    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()

    if not force and extracted and extracted.overall_score is not None:
        resume.is_parsed = True
        resume.parse_status = "completed"

        from app.utils.db_helpers import create_notification, record_usage
        score_val = int(extracted.overall_score or 75)
        await record_usage(db, str(current_user.id), "ai_analysis", metadata={"resume_id": resume_id, "score": score_val, "target_role": effective_role})
        await create_notification(
            db,
            user_id=str(current_user.id),
            notif_type="task_complete",
            title=f"Resume Analyzed{f' ({effective_role})' if effective_role else ''}: {score_val}% ATS Score",
            message=f"Finished analyzing '{resume.title}'. View your skills, strengths, and missing keywords.",
            action_url="/app/resumes",
        )

        await db.commit()
        return ResumeAnalysisResponse(
            resume_id=resume_id,
            score=int(extracted.overall_score),
            target_role=effective_role,
            summary=(
                f"ATS evaluation for {effective_role}: {score_val}% overall score."
                if effective_role
                else "Resume analysis complete."
            ),
            strengths=list(extracted.strengths or []),
            improvements=list(extracted.suggestions or extracted.weaknesses or []),
            missing_keywords=list(extracted.missing_keywords or []),
            section_scores=dict(extracted.section_scores or {}),
        )

    # Update parse status to processing
    resume.parse_status = "processing"
    await db.commit()

    file_path = UPLOAD_DIR / os.path.basename(resume.file_url)

    try:
        # Extract raw text (reuse cached text if available)
        if extracted and extracted.raw_text:
            raw_text = extracted.raw_text
        elif file_path.exists():
            raw_text = extract_text_from_file(str(file_path), resume.file_type)
        else:
            raw_text = f"[File not found on disk: {resume.file_url}]"

        ai = get_ai_provider()
        parse_result = ai.analyze_resume(raw_text)
        analysis = ai.score_resume(parse_result, target_role=effective_role)

        # Upsert ExtractedResumeData
        ext_result = await db.execute(
            select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
        )
        extracted = ext_result.scalar_one_or_none()

        if extracted is None:
            extracted = ExtractedResumeData(
                id=str(uuid.uuid4()),
                resume_id=resume_id,
                user_id=str(current_user.id),
            )
            db.add(extracted)

        extracted.full_name = parse_result.get("full_name")
        extracted.email = parse_result.get("email")
        extracted.phone = parse_result.get("phone")
        extracted.summary = parse_result.get("summary")
        extracted.technical_skills = parse_result.get("technical_skills", parse_result.get("skills", []))
        extracted.soft_skills = parse_result.get("soft_skills", [])
        extracted.education = parse_result.get("education", [])
        extracted.experience = parse_result.get("experience", [])
        extracted.projects = parse_result.get("projects", [])
        extracted.certifications = parse_result.get("certifications", [])
        extracted.achievements = parse_result.get("achievements", [])
        extracted.raw_text = raw_text
        extracted.overall_score = analysis.get("overall_score", analysis.get("score", 75))
        extracted.ats_score = analysis.get("ats_score")
        extracted.section_scores = analysis.get("section_scores", {})
        extracted.strengths = analysis.get("strengths", [])
        extracted.weaknesses = analysis.get("weaknesses", [])
        extracted.suggestions = analysis.get("suggestions", [])
        extracted.missing_keywords = analysis.get("missing_keywords", [])

        resume.is_parsed = True
        resume.parse_status = "completed"

        from app.utils.db_helpers import create_notification, record_usage
        score_val = int(extracted.overall_score or 75)
        await record_usage(db, str(current_user.id), "ai_analysis", metadata={"resume_id": resume_id, "score": score_val, "target_role": effective_role})
        await create_notification(
            db,
            user_id=str(current_user.id),
            notif_type="task_complete",
            title=f"Resume Analyzed{f' ({effective_role})' if effective_role else ''}: {score_val}% ATS Score",
            message=f"Finished evaluating '{resume.title}'{f' for {effective_role}' if effective_role else ''}.",
            action_url="/app/resumes",
        )

        await db.commit()
        await db.refresh(extracted)

        improvements_list = list(extracted.suggestions or extracted.weaknesses or [])
        return ResumeAnalysisResponse(
            resume_id=resume_id,
            score=int(extracted.overall_score or 75),
            target_role=effective_role,
            summary=analysis.get("summary", analysis.get("disclaimer", "Resume analysis complete.")),
            strengths=list(extracted.strengths or []),
            improvements=improvements_list,
            missing_keywords=list(extracted.missing_keywords or []),
            section_scores=dict(extracted.section_scores or {}),
        )

    except Exception as exc:
        resume.parse_status = "failed"
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Resume analysis failed: {str(exc)}",
        )


@router.get("/{resume_id}/analysis", response_model=ResumeAnalysisResponse)
async def get_resume_analysis(
    resume_id: str,
    current_user: Any = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get already calculated analysis for a resume without re-running."""
    from app.models.resume import Resume
    from app.models.extracted_resume_data import ExtractedResumeData

    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == str(current_user.id))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    ext_result = await db.execute(
        select(ExtractedResumeData).where(ExtractedResumeData.resume_id == resume_id)
    )
    extracted = ext_result.scalar_one_or_none()
    if not extracted or extracted.overall_score is None:
        raise HTTPException(status_code=404, detail="Resume has not been analyzed yet")

    role_val = getattr(resume, "target_role", None)
    return ResumeAnalysisResponse(
        resume_id=resume_id,
        score=int(extracted.overall_score),
        target_role=role_val,
        summary=(
            f"ATS evaluation for {role_val}: {int(extracted.overall_score)}% overall score."
            if role_val
            else "Resume analysis complete."
        ),
        strengths=list(extracted.strengths or []),
        improvements=list(extracted.suggestions or extracted.weaknesses or []),
        missing_keywords=list(extracted.missing_keywords or []),
        section_scores=dict(extracted.section_scores or {}),
    )
