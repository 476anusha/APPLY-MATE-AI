"""Adzuna API job provider (live listings via ADZUNA_APP_ID & ADZUNA_API_KEY)."""
import logging
import os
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


class AdzunaJobProvider(BaseJobProvider):
    provider_name = "adzuna"

    def __init__(self):
        self.app_id = (settings.ADZUNA_APP_ID or os.getenv("ADZUNA_APP_ID", "")).strip()
        self.app_key = (settings.ADZUNA_API_KEY or os.getenv("ADZUNA_API_KEY", "")).strip()
        self.country = (settings.ADZUNA_COUNTRY or os.getenv("ADZUNA_COUNTRY", "us")).strip().lower() or "us"

    @property
    def is_configured(self) -> bool:
        return bool(self.app_id and self.app_key)

    async def fetch_jobs(
        self,
        query: str = "",
        location: str = "",
        limit: int = 20,
        **kwargs: Any,
    ) -> list[dict[str, Any]]:
        """Fetch live jobs from Adzuna API when env credentials are present."""
        if not self.is_configured:
            return []

        base_url = f"https://api.adzuna.com/v1/api/jobs/{self.country}/search/1"
        params: dict[str, Any] = {
            "app_id": self.app_id,
            "app_key": self.app_key,
            "results_per_page": min(limit, 50),
            "what": query or "software developer",
            "content-type": "application/json",
        }
        if location:
            params["where"] = location

        currency_map = {"in": "INR", "gb": "GBP", "uk": "GBP", "de": "EUR", "fr": "EUR", "nl": "EUR"}
        currency = currency_map.get(self.country, "USD")

        jobs: list[dict[str, Any]] = []
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.get(base_url, params=params)
                if resp.status_code != 200:
                    logger.warning("Adzuna API returned HTTP %s: %s", resp.status_code, resp.text[:200])
                    return []

                data = resp.json()
                for item in data.get("results", []):
                    ext_id = str(item.get("id"))
                    created_raw = item.get("created")
                    posted_at = datetime.now(timezone.utc)
                    if created_raw:
                        try:
                            posted_at = datetime.fromisoformat(created_raw.replace("Z", "+00:00"))
                        except Exception:
                            pass

                    title = clean_job_html(item.get("title") or "Software Engineer")
                    company = (item.get("company") or {}).get("display_name") or "Hiring Company"
                    loc_display = (item.get("location") or {}).get("display_name") or self.country.upper()
                    plain_desc = clean_job_html(item.get("description") or "")
                    if not is_likely_english(plain_desc, title):
                        continue

                    sal_min = item.get("salary_min")
                    sal_max = item.get("salary_max")
                    is_remote = "remote" in title.lower() or "remote" in loc_display.lower()
                    contract_time = (item.get("contract_time") or "").lower()
                    emp_type = "part-time" if "part" in contract_time else "full-time"
                    skills = extract_job_skills(f"{title}\n{plain_desc}")

                    jobs.append({
                        "external_id": ext_id,
                        "provider": self.provider_name,
                        "title": title,
                        "company": company,
                        "company_logo_url": None,
                        "location": loc_display,
                        "is_remote": is_remote,
                        "work_type": "remote" if is_remote else "onsite",
                        "employment_type": emp_type,
                        "experience_level": infer_experience_level(title, plain_desc),
                        "salary_min": int(sal_min) if sal_min else None,
                        "salary_max": int(sal_max) if sal_max else None,
                        "salary_currency": currency,
                        "description": plain_desc or "View full role details via the Apply link.",
                        "requirements": skills,
                        "required_skills": skills,
                        "preferred_skills": [],
                        "application_url": item.get("redirect_url") or "",
                        "posted_at": posted_at,
                        "is_active": True,
                    })
        except Exception as e:
            logger.error("Error fetching jobs from Adzuna: %s", e)

        return jobs
