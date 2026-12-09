"""Open roles read straight from company job boards on Greenhouse, Lever and Ashby.

These are the official public JSON endpoints each ATS offers for embedding a
careers page: no login, no scraping, no captchas. The catch is that they are per
company, so COMPANIES lists the boards worth polling. Every slug below was
checked against the live API; a slug that starts returning 404 is skipped and
logged, so a stale entry never breaks a search.

A listing on a company board is open by definition, so these rows are not cut by
age the way the aggregator boards are (see ATS_SITES in boards.py).

Standard library only, like boards.py.
"""

from __future__ import annotations

import json
import re
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

UA = "Mozilla/5.0 (compatible; job-board-fetcher/1.0)"
CACHE_SECONDS = 30 * 60

# Companies that hire remote engineers in Argentina / LatAm first, then
# remote-friendly product companies whose boards sometimes list LatAm or
# worldwide roles. The region filter in boards.py drops what is out of reach.
COMPANIES: dict[str, list[str]] = {
    "greenhouse": [
        # LatAm / nearshore
        "wizeline", "clara", "vtex", "ebanx", "quintoandar", "sezzle", "canonical", "turing",
        # Remote-friendly product companies
        "gitlab", "grafanalabs", "elastic", "mattermost", "mozilla", "wikimedia", "vercel",
        "cloudflare", "twilio", "okta", "datadog", "figma", "discord", "reddit", "stripe",
        "coinbase", "brex", "mercury", "gusto", "algolia", "scaleai", "airbnb", "newrelic",
        "circleci", "contentful", "storyblok", "netlify", "planetscale", "typeform", "ghost",
    ],
    "lever": [
        "coderio", "despegar", "airtm", "toptal", "kavak", "bluecoding", "fintual", "yuno",
        "jobandtalent", "neon",
    ],
    "ashby": [
        # LatAm / nearshore
        "truelogic", "nubank", "addi", "oyster", "mural", "resend", "gorgias", "belvo",
        "thoughtworks",
        # Remote-friendly product companies
        "webflow", "ramp", "plaid", "clickup", "notion", "linear", "replit", "n8n", "clerk",
        "amplitude", "close", "supabase", "sentry", "sanity", "posthog", "zapier", "docker",
        "1password", "kong", "gitbook", "buffer", "terminal",
    ],
}

# Display names where slug.title() gets it wrong (Lever and Ashby do not send one).
NAMES = {
    "n8n": "n8n", "1password": "1Password", "bluecoding": "Blue Coding", "posthog": "PostHog",
    "clickup": "ClickUp", "gitbook": "GitBook", "airtm": "AirTM",
}

# A location that is a whole region ("LATAM", "Americas") is a remote role too.
_REMOTE = re.compile(
    r"\b(remote|remoto|anywhere|home[\s-]?based|work from home|distributed|latam|latin america|americas|worldwide)\b",
    re.I,
)

_cache: dict[tuple[str, str], tuple[float, list[dict]]] = {}
_cache_lock = threading.Lock()


def _get_json(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read())


def _name(slug: str) -> str:
    return NAMES.get(slug, slug.replace("-", " ").title())


def _iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _greenhouse(slug: str, row) -> list[dict]:
    data = _get_json(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true")
    rows = []
    for job in data.get("jobs", []):
        location = (job.get("location") or {}).get("name") or ""
        offices = [o.get("name") for o in job.get("offices") or [] if o.get("name")]
        locations = [location] if location else offices
        rows.append(row(
            "greenhouse", f"gh-{slug}-{job['id']}", job.get("title"), job.get("company_name") or slug,
            locations, job.get("absolute_url"), job.get("content"),
            _iso(job.get("first_published") or job.get("updated_at")),
            is_remote=bool(_REMOTE.search(f"{location} {job.get('title') or ''}")),
        ))
    return rows


def _lever(slug: str, row) -> list[dict]:
    rows = []
    for job in _get_json(f"https://api.lever.co/v0/postings/{slug}?mode=json"):
        categories = job.get("categories") or {}
        locations = categories.get("allLocations") or [categories.get("location") or ""]
        salary = job.get("salaryRange") or {}
        created = job.get("createdAt")
        rows.append(row(
            "lever", f"lever-{slug}-{job['id']}", job.get("text"), _name(slug),
            locations, job.get("hostedUrl"),
            f"{job.get('descriptionPlain') or ''}\n{job.get('additionalPlain') or ''}",
            datetime.fromtimestamp(created / 1000, timezone.utc) if created else None,
            (salary.get("min"), salary.get("max")),
            currency=salary.get("currency") or "USD",
            is_remote=(job.get("workplaceType") == "remote")
            or bool(_REMOTE.search(" ".join(locations) + " " + (job.get("text") or ""))),
        ))
    return rows


def _ashby_salary(job: dict) -> tuple[tuple, str]:
    for part in (job.get("compensation") or {}).get("summaryComponents") or []:
        if part.get("compensationType") == "Salary":
            return (part.get("minValue"), part.get("maxValue")), part.get("currencyCode") or "USD"
    return (None, None), "USD"


def _ashby(slug: str, row) -> list[dict]:
    data = _get_json(f"https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true")
    rows = []
    for job in data.get("jobs", []):
        if job.get("isListed") is False:
            continue
        locations = [job.get("location") or ""] + [
            loc.get("location") for loc in job.get("secondaryLocations") or [] if loc.get("location")
        ]
        salary, currency = _ashby_salary(job)
        rows.append(row(
            "ashby", f"ashby-{slug}-{job['id']}", job.get("title"), _name(slug),
            locations, job.get("jobUrl"), job.get("descriptionPlain") or job.get("descriptionHtml"),
            _iso(job.get("publishedAt")), salary, currency=currency,
            is_remote=bool(job.get("isRemote")) or (job.get("workplaceType") or "").lower() == "remote",
        ))
    return rows


FETCHERS = {"greenhouse": _greenhouse, "lever": _lever, "ashby": _ashby}


def _board(ats: str, slug: str, row) -> list[dict]:
    key = (ats, slug)
    with _cache_lock:
        cached = _cache.get(key)
    if cached and time.time() - cached[0] < CACHE_SECONDS:
        rows = cached[1]
    else:
        try:
            rows = FETCHERS[ats](slug, row)
        except Exception as error:  # a dead or renamed board must not sink the search
            print(f"[{ats}:{slug}] skipped: {error}")
            rows = []
        with _cache_lock:
            _cache[key] = (time.time(), rows)
    # search_boards pops keys off each row, so hand out copies.
    return [dict(r) for r in rows]


def fetch_company_boards(row) -> list[dict]:
    """Every open role on the boards in COMPANIES, fetched in parallel and cached.

    `row` is boards._row, passed in to avoid a circular import.
    """
    tasks = [(ats, slug) for ats, slugs in COMPANIES.items() for slug in slugs]
    started = time.time()
    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(pool.map(lambda t: _board(t[0], t[1], row), tasks))
    rows = [r for board in results for r in board]
    print(f"[ats] {len(tasks)} boards, {len(rows)} open roles in {time.time() - started:.1f}s")
    return rows
