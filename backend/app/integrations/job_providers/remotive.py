"""Remotive API job provider (live public remote jobs)."""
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


class RemotiveJobProvider(BaseJobProvider):
    provider_name = "remotive"

    async def fetch_jobs(
        self,
        query: str = "",
        location: str = "",
        limit: int = 20,
        **kwargs: Any,
    ) -> list[dict[str, Any]]:
        """Fetch live listings from Remotive (`REMOTIVE_API_URL` env var)."""
        base_url = (settings.REMOTIVE_API_URL or "https://remotive.com/api/remote-jobs").strip()
        params: dict[str, Any] = {"limit": max(limit * 2, 30)}
        if query:
            params["search"] = query

        jobs: list[dict[str, Any]] = []
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.get(base_url, params=params)
                if resp.status_code != 200:
                    logger.warning("Remotive API returned status %s", resp.status_code)
                    return []

                data = resp.json()
                raw_jobs = data.get("jobs", [])

                for item in raw_jobs:
                    if len(jobs) >= limit:
                        break
                    try:
                        loc = item.get("candidate_required_location") or "Worldwide (Remote)"
                        if location and location.lower() not in loc.lower() and "worldwide" not in loc.lower() and "anywhere" not in loc.lower():
                            continue

                        ext_id = str(item.get("id"))
                        pub_date_str = item.get("publication_date")
                        posted_at = datetime.now(timezone.utc)
                        if pub_date_str:
                            try:
                                posted_at = datetime.fromisoformat(pub_date_str.replace("Z", "+00:00"))
                            except Exception:
                                pass

                        job_type_str = (item.get("job_type") or "full_time").lower().replace("_", "-")
                        if job_type_str not in {"full-time", "part-time", "contract", "internship"}:
                            job_type_str = "full-time"

                        title = item.get("title") or "Remote Position"
                        plain_desc = clean_job_html(item.get("description") or "")
                        if not is_likely_english(plain_desc, title):
                            continue
                        tags = [str(t) for t in (item.get("tags") or []) if t]
                        skills = extract_job_skills(f"{title}\n{plain_desc}", seed_tags=tags)

                        jobs.append({
                            "external_id": ext_id,
                            "provider": self.provider_name,
                            "title": title,
                            "company": item.get("company_name") or "Remote Company",
                            "company_logo_url": item.get("company_logo"),
                            "location": loc,
                            "is_remote": True,
                            "work_type": "remote",
                            "employment_type": job_type_str,
                            "experience_level": infer_experience_level(title, plain_desc),
                            "salary_min": None,
                            "salary_max": None,
                            "salary_currency": "USD",
                            "description": plain_desc or "View full role details via the Apply link.",
                            "requirements": skills,
                            "required_skills": skills,
                            "preferred_skills": [],
                            "application_url": item.get("url") or "",
                            "posted_at": posted_at,
                            "is_active": True,
                        })
                    except Exception as parse_err:
                        logger.debug("Failed to parse Remotive item: %s", parse_err)
        except Exception as e:
            logger.error("Error fetching jobs from Remotive: %s", e)

        return jobs
