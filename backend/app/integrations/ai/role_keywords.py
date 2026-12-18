"""Role-specific ATS keyword rubrics and matching helpers."""
import re
from typing import Dict, List, Optional

ROLE_PROFILES: List[Dict[str, object]] = [
    {
        "aliases": ["backend", "back-end", "api developer", "server", "django", "fastapi", "spring"],
        "role": "Backend Developer",
        "core": ["Python", "Java", "Node.js", "SQL", "PostgreSQL", "REST API", "Git", "Docker"],
        "bonus": ["FastAPI", "Django", "Redis", "Microservices", "Kubernetes", "AWS", "CI/CD", "System Design"],
    },
    {
        "aliases": ["frontend", "front-end", "react", "angular", "vue", "ui developer"],
        "role": "Frontend Developer",
        "core": ["React", "TypeScript", "JavaScript", "HTML", "CSS", "Tailwind", "Git", "REST API"],
        "bonus": ["Next.js", "Redux", "Vite", "Webpack", "Testing", "Accessibility", "GraphQL", "CI/CD"],
    },
    {
        "aliases": ["full stack", "fullstack", "full-stack"],
        "role": "Full Stack Developer",
        "core": ["React", "TypeScript", "JavaScript", "Node.js", "Python", "SQL", "PostgreSQL", "Git"],
        "bonus": ["Next.js", "FastAPI", "Docker", "AWS", "REST API", "Redis", "CI/CD", "Tailwind"],
    },
    {
        "aliases": ["data scientist", "data science", "ml engineer", "machine learning", "ai engineer", "nlp", "llm"],
        "role": "AI / Machine Learning Engineer",
        "core": ["Python", "Machine Learning", "SQL", "Pandas", "NumPy", "Scikit-learn", "TensorFlow", "PyTorch"],
        "bonus": ["Deep Learning", "NLP", "LLM", "FastAPI", "Docker", "AWS", "Git", "Statistics"],
    },
    {
        "aliases": ["data analyst", "business analyst", "bi analyst", "analytics"],
        "role": "Data Analyst",
        "core": ["SQL", "Excel", "Python", "Data Visualization", "Tableau", "Power BI", "Statistics"],
        "bonus": ["Pandas", "NumPy", "PostgreSQL", "R", "ETL", "A/B Testing", "Dashboards"],
    },
    {
        "aliases": ["devops", "sre", "cloud engineer", "platform engineer", "infrastructure"],
        "role": "DevOps / Cloud Engineer",
        "core": ["Docker", "Kubernetes", "AWS", "Linux", "CI/CD", "Terraform", "Git", "Python"],
        "bonus": ["GitHub Actions", "Jenkins", "Ansible", "Prometheus", "Grafana", "GCP", "Azure", "Bash"],
    },
    {
        "aliases": ["mobile", "android", "ios", "flutter", "react native", "kotlin", "swift"],
        "role": "Mobile App Developer",
        "core": ["React Native", "Flutter", "Swift", "Kotlin", "Java", "REST API", "Git"],
        "bonus": ["TypeScript", "Firebase", "SQLite", "CI/CD", "App Store", "Play Store", "Testing"],
    },
    {
        "aliases": ["qa", "quality assurance", "test", "sdet", "automation"],
        "role": "QA / Automation Engineer",
        "core": ["Testing", "Selenium", "Playwright", "Cypress", "Python", "Java", "SQL", "Git"],
        "bonus": ["API Testing", "CI/CD", "Pytest", "Jest", "Agile", "JIRA", "Performance Testing"],
    },
    {
        "aliases": ["security", "cybersecurity", "infosec", "appsec", "soc"],
        "role": "Cybersecurity Engineer",
        "core": ["Network Security", "Linux", "Python", "SIEM", "Vulnerability Assessment", "OWASP"],
        "bonus": ["AWS", "Docker", "IAM", "Penetration Testing", "Firewall", "Compliance", "Git"],
    },
    {
        "aliases": ["product manager", "product owner", "apm"],
        "role": "Product Manager",
        "core": ["Product Strategy", "Roadmap", "Agile", "Scrum", "User Research", "Analytics", "SQL"],
        "bonus": ["A/B Testing", "Figma", "JIRA", "KPIs", "Go-to-Market", "Stakeholder Management"],
    },
    {
        "aliases": ["ui/ux", "ux designer", "ui designer", "product designer", "designer"],
        "role": "UI/UX Designer",
        "core": ["Figma", "Wireframing", "Prototyping", "User Research", "Design Systems", "Usability Testing"],
        "bonus": ["Adobe XD", "HTML", "CSS", "Accessibility", "Interaction Design", "Typography"],
    },
    {
        "aliases": ["software engineer", "sde", "software developer", "swe", "programmer"],
        "role": "Software Engineer",
        "core": ["Python", "Java", "JavaScript", "SQL", "Git", "Data Structures", "Algorithms", "REST API"],
        "bonus": ["React", "Docker", "AWS", "System Design", "CI/CD", "Unit Testing", "Linux"],
    },
]


def _normalize_token(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip().lower())


def match_role_profile(target_role: Optional[str]) -> Optional[Dict[str, object]]:
    """Find best matching keyword profile for a user-supplied target role."""
    role_lower = _normalize_token(target_role or "")
    if not role_lower:
        return None
    for profile in ROLE_PROFILES:
        aliases: List[str] = profile["aliases"]  # type: ignore[assignment]
        if any(alias in role_lower for alias in aliases):
            return profile
    # Custom/unknown role: extract meaningful terms from role title + software/general baseline
    words = [w.capitalize() for w in re.findall(r"[a-zA-Z0-9+#]{3,}", target_role or "") if w.lower() not in {"the", "and", "for", "with", "role", "senior", "junior", "intern", "level"}]
    return {
        "role": target_role.strip(),
        "core": list(dict.fromkeys(words + ["Communication", "Problem Solving", "Project Management"])),
        "bonus": ["Leadership", "Analytics", "Documentation", "Agile", "Collaboration"],
    }


def evaluate_role_keywords(
    target_role: Optional[str],
    skills: List[str],
    raw_text: str,
) -> Dict[str, object]:
    """Compare resume skills/text against expected keywords for `target_role`."""
    profile = match_role_profile(target_role)
    if not profile:
        return {
            "target_role": None,
            "matched_keywords": [],
            "missing_keywords": [],
            "role_fit_score": None,
        }

    text_lower = (raw_text or "").lower()
    skill_set = {_normalize_token(s) for s in skills if isinstance(s, str)}

    def _present(kw: str) -> bool:
        kw_low = kw.lower()
        if kw_low in skill_set:
            return True
        if any(kw_low in s for s in skill_set):
            return True
        if re.search(r"\b" + re.escape(kw_low) + r"\b", text_lower):
            return True
        if kw_low == "rest api" and ("rest" in skill_set or "api" in text_lower):
            return True
        if kw_low == "data structures" and ("dsa" in text_lower or "data structure" in text_lower):
            return True
        if kw_low == "algorithms" and "algorithm" in text_lower:
            return True
        if kw_low == "testing" and any(w in text_lower for w in ["pytest", "jest", "vitest", "junit", "selenium", "playwright"]):
            return True
        return False

    core: List[str] = profile["core"]  # type: ignore[assignment]
    bonus: List[str] = profile["bonus"]  # type: ignore[assignment]

    matched_core = [kw for kw in core if _present(kw)]
    missing_core = [kw for kw in core if not _present(kw)]
    matched_bonus = [kw for kw in bonus if _present(kw)]
    missing_bonus = [kw for kw in bonus if not _present(kw)]

    core_ratio = len(matched_core) / max(len(core), 1)
    bonus_ratio = len(matched_bonus) / max(len(bonus), 1)
    role_mentioned = _normalize_token(target_role or "") in text_lower
    mention_boost = 6 if role_mentioned else 0

    role_fit_score = min(100, int(round(core_ratio * 72 + bonus_ratio * 22 + mention_boost)))
    missing_all = (missing_core + missing_bonus)[:6]

    return {
        "target_role": target_role.strip() if target_role else profile["role"],
        "matched_keywords": matched_core + matched_bonus,
        "missing_keywords": missing_all,
        "role_fit_score": role_fit_score,
        "core_total": len(core),
        "core_matched": len(matched_core),
    }
