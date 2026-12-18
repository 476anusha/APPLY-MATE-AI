"""Abstract base class and shared normalization helpers for job providers."""
import html
import re
from abc import ABC, abstractmethod
from typing import Any, List

COMMON_JOB_SKILLS = [
    "Python", "Java", "JavaScript", "TypeScript", "Go", "Rust", "C++", "C#", "PHP", "Ruby",
    "React", "Next.js", "Angular", "Vue", "Node.js", "FastAPI", "Django", "Flask", "Spring",
    "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "GraphQL", "REST APIs",
    "AWS", "GCP", "Azure", "Docker", "Kubernetes", "Terraform", "CI/CD", "Linux", "Git",
    "Machine Learning", "PyTorch", "TensorFlow", "Pandas", "Spark",
    "Figma", "Tailwind CSS", "Kotlin", "Swift", "React Native", "Flutter", "Testing",
]


def clean_job_html(raw_html: str) -> str:
    """Convert provider HTML job descriptions into clean plain text with readable line breaks."""
    if not raw_html:
        return ""
    text = html.unescape(raw_html)
    text = re.sub(r"<\s*(br|p|div|h[1-6]|tr)\b[^>]*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<\s*li\b[^>]*>", "\n• ", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n[ \t]+", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


NON_SKILL_TAGS = {
    "remote", "hybrid", "onsite", "on-site", "full-time", "full time", "part-time", "part time",
    "contract", "internship", "freelance", "permanent", "temporary", "berlin", "munich",
    "hamburg", "germany", "europe", "worldwide", "usa", "uk", "india", "anywhere", "english",
    "german", "entry level", "mid level", "senior level", "junior", "senior",
}


def extract_job_skills(text: str, seed_tags: List[str] | None = None) -> List[str]:
    """Combine provider tags (excluding non-skill work-type/location labels) with skills found in text."""
    seen: set[str] = set()
    skills: List[str] = []
    for tag in seed_tags or []:
        clean = str(tag).strip()
        if not clean or len(clean) > 32:
            continue
        low = clean.lower()
        if low in NON_SKILL_TAGS or low in seen:
            continue
        seen.add(low)
        skills.append(clean)
    lower_text = (text or "").lower()
    for skill in COMMON_JOB_SKILLS:
        if skill.lower() in seen:
            continue
        if re.search(r"\b" + re.escape(skill.lower()) + r"\b", lower_text):
            seen.add(skill.lower())
            skills.append(skill)
    return skills[:10]


def infer_experience_level(title: str, description: str = "") -> str:
    combined = f"{title} {description[:500]}".lower()
    if any(k in combined for k in ["senior", "sr.", "staff", "principal", "lead", "architect", "5+ years", "6+ years"]):
        return "senior"
    if any(k in combined for k in ["intern", "junior", "jr.", "entry", "graduate", "fresher", "0-2 years"]):
        return "entry"
    return "mid"


class BaseJobProvider(ABC):
    """Abstract interface that all external job providers must implement."""

    provider_name: str = "base"

    @abstractmethod
    async def fetch_jobs(
        self,
        query: str = "",
        location: str = "",
        limit: int = 20,
        **kwargs: Any,
    ) -> list[dict[str, Any]]:
        """
        Fetch job listings and return normalized job dictionaries conforming to Job model.
        Normalized dict keys:
            - external_id: str
            - provider: str (e.g. remotive/arbeitnow/adzuna/demo)
            - title: str
            - company: str
            - company_logo_url: str | None
            - location: str
            - is_remote: bool
            - work_type: str ("remote", "hybrid", "onsite")
            - employment_type: str ("full-time", "part-time", "contract", "internship")
            - experience_level: str ("entry", "mid", "senior")
            - salary_min: int | None
            - salary_max: int | None
            - salary_currency: str | None
            - description: str
            - requirements: list[str] | dict | None
            - required_skills: list[str] | None
            - application_url: str
            - posted_at: datetime
        """
        pass
