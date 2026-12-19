"""Arbeitnow API job provider (live European & remote tech jobs)."""
import hashlib
import logging
from datetime import datetime, timezone
from typing import Any
import httpx

from app.core.config import settings
from app.integrations.job_providers.base import (
    BaseJobProvider,
    clean_job_html,
    extract_job_skills,
    infer_experience_level,
    is_likely_english,
)

logger = logging.getLogger(__name__)


class ArbeitnowJobProvider(BaseJobProvider):
    provider_name = "arbeitnow"

    async def fetch_jobs(
        self,
        query: str = "",
        location: str = "",
        limit: int = 20,
        **kwargs: Any,
    ) -> list[dict[str, Any]]:
        """Fetch live jobs from Arbeitnow (`ARBEITNOW_API_URL` env var)."""
        base_url = (settings.ARBEITNOW_API_URL or "https://www.arbeitnow.com/api/job-board-api").strip()
        jobs: list[dict[str, Any]] = []
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.get(base_url)
                if resp.status_code != 200:
                    logger.warning("Arbeitnow API returned status %s", resp.status_code)
                    return []

                data = resp.json()
                raw_jobs = data.get("data", [])

                for item in raw_jobs:
                    if len(jobs) >= limit:
                        break

                    title = item.get("title") or ""
                    plain_desc = clean_job_html(item.get("description") or "")
                    if not is_likely_english(plain_desc, title):
                        continue
                    tags = [str(t) for t in (item.get("tags") or []) if t]
                    company = item.get("company_name") or "Tech Company"

                    if query:
                        ql = query.lower()
                        if ql not in title.lower() and ql not in company.lower() and ql not in plain_desc.lower() and not any(ql in t.lower() for t in tags):
                            continue

                    job_loc = item.get("location") or "Remote"
                    if location and location.lower() not in job_loc.lower():
                        continue

                    is_remote = bool(item.get("remote", False))
                    created_at_raw = item.get("created_at")
                    posted_at = datetime.now(timezone.utc)
                    if isinstance(created_at_raw, (int, float)):
                        try:
                            posted_at = datetime.fromtimestamp(created_at_raw, tz=timezone.utc)
                        except Exception:
                            pass

                    job_types = [str(t).lower() for t in (item.get("job_types") or [])]
                    emp_type = "full-time"
                    if any("part" in t for t in job_types):
                        emp_type = "part-time"
                    elif any("intern" in t for t in job_types):
                        emp_type = "internship"
                    elif any("contract" in t or "freelance" in t for t in job_types):
                        emp_type = "contract"

                    slug = item.get("slug") or hashlib.md5(f"{title}:{company}".encode()).hexdigest()[:16]
                    skills = extract_job_skills(f"{title}\n{plain_desc}", seed_tags=tags)

                    jobs.append({
                        "external_id": str(slug),
                        "provider": self.provider_name,
                        "title": title or "Software Position",
                        "company": company,
                        "company_logo_url": None,
                        "location": job_loc,
                        "is_remote": is_remote,
                        "work_type": "remote" if is_remote else "onsite",
                        "employment_type": emp_type,
                        "experience_level": infer_experience_level(title, plain_desc),
                        "salary_min": None,
                        "salary_max": None,
                        "salary_currency": "EUR",
                        "description": plain_desc or "View full role details via the Apply link.",
                        "requirements": skills,
                        "required_skills": skills,
                        "preferred_skills": [],
                        "application_url": item.get("url") or "",
                        "posted_at": posted_at,
                        "is_active": True,
                    })
        except Exception as e:
            logger.error("Error fetching jobs from Arbeitnow: %s", e)

        return jobs
