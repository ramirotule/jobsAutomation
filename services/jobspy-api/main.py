import os
import re
from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from jobspy import scrape_jobs
import pandas as pd

from boards import BOARDS, search_boards

app = FastAPI(title="JobSpy API", version="1.0.0")

# CORS — allow your Vercel frontend
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
API_SECRET = os.getenv("API_SECRET", "")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["POST"],
    allow_headers=["*"],
)


def verify_api_key(x_api_key: str = Header(default="")):
    """Simple API key auth to prevent abuse."""
    if API_SECRET and x_api_key != API_SECRET:
        raise HTTPException(status_code=401, detail="Invalid API key")


class SearchRequest(BaseModel):
    query: str = Field(default="frontend developer", description="Job title or search term")
    sites: list[str] = Field(
        default=["linkedin", "indeed", "glassdoor"],
        description="Sites to search: linkedin, indeed, glassdoor, google, himalayas, getonboard, remotive, remoteok, weworkremotely, ats (company boards on Greenhouse/Lever/Ashby)",
    )
    location: str = Field(default="Remote", description="Location filter")
    is_remote: bool = Field(default=True, description="Remote jobs only")
    results_wanted: int = Field(default=50, ge=5, le=100, description="Max results per site")
    hours_old: int = Field(default=24, ge=1, le=168, description="Max age in hours")
    exclude_companies: list[str] = Field(default=[], description="Companies to exclude (lowercase)")
    exclude_locations: list[str] = Field(default=["brazil", "brasil"], description="Locations to exclude")
    country: str | None = Field(default="argentina", description="Scope to a single LatAm country (e.g. 'argentina'). Pass null to scan all of LatAm instead.")


# Indeed has no "region" concept — it's strictly per-country, so "Latin
# America" isn't a valid country_indeed value there (confirmed: raises
# "Invalid country string"). LinkedIn's own location search DOES resolve
# "Latin America" as a real free-text location (verified manually — returns
# genuine LatAm results: Peru, Mexico, Brazil, Argentina). So Indeed needs a
# loop over each LatAm country jobspy actually supports; LinkedIn gets it in
# one shot.
LATAM_COUNTRIES = [
    "argentina", "brazil", "chile", "colombia", "costa rica",
    "ecuador", "mexico", "panama", "peru", "uruguay", "venezuela",
]
LATAM_LOCATION = "Latin America"

# Maps a country name to its ISO-ish code as the job sites actually write it.
# Indeed formats locations as "City, STATE, BR" and its URLs as "br.indeed.com",
# so blacklisting by the full word "brazil"/"brasil" alone misses every listing
# that only carries the "BR" code — which is most of them.
_COUNTRY_CODES = {
    "argentina": "ar", "brazil": "br", "brasil": "br", "chile": "cl",
    "colombia": "co", "costa rica": "cr", "ecuador": "ec", "mexico": "mx",
    "panama": "pa", "peru": "pe", "uruguay": "uy", "venezuela": "ve",
}


def _location_excluded(location: str, job_url: str, exclude_names: list[str]) -> bool:
    """True if a listing belongs to an excluded country.

    Matches three ways because the sites are inconsistent:
      1. the full country word appears in the location ("Brasil", "Brazil")
      2. the location's trailing country-code segment matches ("..., BR")
      3. the Indeed domain matches ("br.indeed.com")
    """
    loc = (location or "").lower()
    for name in exclude_names:
        # Whole-word match: a bare substring test made the "br" abbreviation
        # also hit "hybrid", "Cambridge", "Gibraltar", etc.
        if name and re.search(rf"(?<![a-z]){re.escape(name)}(?![a-z])", loc):
            return True

    codes = {_COUNTRY_CODES[n] for n in exclude_names if n in _COUNTRY_CODES}
    if not codes:
        return False

    last_segment = loc.rsplit(",", 1)[-1].strip() if "," in loc else ""
    if last_segment in codes:
        return True

    url = (job_url or "").lower()
    return any(f"{code}.indeed.com" in url for code in codes)


# Words that exist in Portuguese but not in Spanish or English. Location alone
# is not enough: Brazilian companies post Portuguese-language listings under
# "Latin America", "Remote" or even "Argentina". Mirrors
# apps/web/src/lib/regionFilter.ts — keep both in sync.
_PORTUGUESE_MARKERS = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"\bvocês?\b", r"\bnão\b", r"ção\b", r"ções\b", r"\btambém\b",
        r"\bconhecimentos?\b", r"\bexperiência\b", r"\bdesenvolv", r"\bvagas?\b",
        r"\bbenefícios\b", r"\boportunidade\b", r"\btrabalho\b", r"\bpessoas?\b",
        r"\bequipe\b", r"\bsalário\b", r"\binglês\b", r"\banos de\b",
        r"\bsênior\b", r"\bpleno\b", r"\bengenheir[oa]\b",
    )
]
_PORTUGUESE_TITLE = re.compile(
    r"\b(desenvolvedor|desenvolvedora|desenvolvimento|engenheir[oa]|engenharia|pessoa|sênior|pleno|vaga|estágio)\b",
    re.IGNORECASE,
)


def _is_portuguese(title: str, description: str) -> bool:
    """True if the listing is written in Portuguese (title word or 3+ markers in the body)."""
    if _PORTUGUESE_TITLE.search(title or ""):
        return True
    sample = f"{title or ''}\n{(description or '')[:6000]}"
    return sum(1 for marker in _PORTUGUESE_MARKERS if marker.search(sample)) >= 3


class JobResult(BaseModel):
    external_id: str
    site: str
    title: str
    company: str
    location: str
    apply_url: str
    description: str
    modality: str
    posted_at: str | None
    salary_min: float | None = None
    salary_max: float | None = None
    salary_currency: str = "USD"
    required_skills: list[str] = []


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/search", dependencies=[Depends(verify_api_key)])
def search_jobs(req: SearchRequest):
    try:
        sites_lower = [s.lower() for s in req.sites]
        indeed_selected = "indeed" in sites_lower
        google_selected = "google" in sites_lower
        # LinkedIn + Glassdoor share one location-based call. Indeed and Google
        # each need their own call shape, so they're handled separately.
        # Remote job boards with public feeds (Himalayas, Get on Board, ...) are
        # fetched by boards.py and come back already screened by region.
        board_sites = [s for s in sites_lower if s in BOARDS]
        batch_sites = [s for s in sites_lower if s not in ("indeed", "google") and s not in BOARDS]

        # Scoping to one country turns the Indeed loop below from 11 sequential
        # scrapes into 1 — this is the main lever for search latency.
        indeed_countries = [req.country.lower()] if req.country else LATAM_COUNTRIES
        batch_location = req.country.title() if req.country else LATAM_LOCATION

        dataframes = []

        # LinkedIn / Glassdoor: one call, region or single country.
        if batch_sites:
            try:
                df_batch = scrape_jobs(
                    site_name=batch_sites,
                    location=batch_location,
                    is_remote=req.is_remote,
                    job_type="fulltime",
                    results_wanted=req.results_wanted,
                    hours_old=req.hours_old,
                    search_term=req.query,
                    # Without this LinkedIn rows come back with no description,
                    # so skill extraction and the Portuguese check see nothing.
                    # Rows whose detail page gets rate-limited keep an empty one.
                    fetch_description=True,
                )
                print(f"[{'+'.join(batch_sites)}] rows: {len(df_batch)}")
                if not df_batch.empty:
                    dataframes.append(df_batch)
            except Exception as e:
                print(f"[{'+'.join(batch_sites)}] skipped due to error: {e}")

        # Google Jobs: uses a natural-language google_search_term, not the
        # structured location/search_term the other sites take.
        if google_selected:
            where = req.country or "Latin America"
            google_term = f"{req.query} remote jobs in {where}"
            try:
                df_google = scrape_jobs(
                    site_name=["google"],
                    google_search_term=google_term,
                    results_wanted=req.results_wanted,
                    hours_old=req.hours_old,
                )
                print(f"[google] rows: {len(df_google)}")
                if not df_google.empty:
                    dataframes.append(df_google)
            except Exception as e:
                print(f"[google] skipped due to error: {e}")

        # Indeed: no region concept, loop per country and merge.
        if indeed_selected:
            per_country_wanted = req.results_wanted if req.country else max(5, min(req.results_wanted, 15))
            for country in indeed_countries:
                try:
                    df_country = scrape_jobs(
                        site_name=["indeed"],
                        location=country,
                        # Indeed's remote filter (jobspy >= 1.2) only trusts the
                        # listing's attributes and misses "... - Remote" titles,
                        # so remote is decided below from the title instead.
                        job_type="fulltime",
                        results_wanted=per_country_wanted,
                        hours_old=req.hours_old,
                        country_indeed=country,
                        search_term=req.query,
                    )
                    print(f"[Indeed:{country}] rows: {len(df_country)}")
                    if not df_country.empty:
                        dataframes.append(df_country)
                except Exception as e:
                    print(f"[Indeed:{country}] skipped due to error: {e}")

        if board_sites:
            board_rows = search_boards(board_sites, req.query, req.hours_old)
            if board_rows:
                dataframes.append(pd.DataFrame(board_rows))

        df = pd.concat(dataframes, ignore_index=True) if dataframes else pd.DataFrame()

        if df.empty:
            return {"success": True, "count": 0, "data": [], "message": "No jobs found"}

        # Normalize and filter
        exclude_companies_set = set(c.lower().strip() for c in req.exclude_companies)
        exclude_locations_lower = [loc.lower() for loc in req.exclude_locations]
        seen_jobs: set[tuple[str, str]] = set()
        results: list[dict] = []

        for _, row in df.iterrows():
            title = _clean(row, "title")
            company = _clean(row, "company")
            location = _clean(row, "location")
            # LinkedIn often leaves the location blank; the search was scoped to
            # batch_location, so that is where the job is offered.
            if not location and _clean(row, "site") in batch_sites:
                location = batch_location

            if not title:
                continue

            # The same role shows up on several sites; different roles at one
            # company are kept (company boards list many per company).
            company_key = company.lower().strip()
            dedup_key = (company_key, re.sub(r"[^a-z0-9]+", " ", title.lower()).strip())
            if dedup_key in seen_jobs:
                continue
            seen_jobs.add(dedup_key)

            # Exclude blacklisted companies
            if company_key in exclude_companies_set:
                continue

            # Exclude unwanted countries (matches full name, "..., BR" code, and
            # the "br.indeed.com" domain — see _location_excluded).
            if _location_excluded(location, _clean(row, "job_url"), exclude_locations_lower):
                continue

            # Exclude Portuguese-language listings wherever they are located.
            if "brazil" in exclude_locations_lower or "brasil" in exclude_locations_lower:
                if _is_portuguese(title, _clean(row, "description")):
                    continue

            modality = _modality(
                site=_clean(row, "site"),
                title=title,
                location=location,
                description=_clean(row, "description"),
                raw_is_remote=row.get("is_remote"),
            )

            # When remote-only was requested, actually enforce it instead of just
            # labeling every result "remote" regardless of the real job.
            if req.is_remote and modality != "remote":
                continue

            # Parse salary
            salary_min = _num(row, "min_amount")
            salary_max = _num(row, "max_amount")
            salary_currency = _clean(row, "currency") or "USD"

            # Parse date
            posted_at = None
            date_val = row.get("date_posted")
            if pd.notnull(date_val):
                posted_at = str(date_val)

            # Extract skills from description
            description = _clean(row, "description")
            skills = _extract_skills(description)

            results.append({
                "external_id": _clean(row, "id") or f"jobspy-{len(results)}",
                "site": _clean(row, "site") or "unknown",
                "title": title,
                "company": company,
                "location": location,
                "apply_url": _clean(row, "job_url") or "",
                "description": description,
                "modality": modality,
                "posted_at": posted_at,
                "salary_min": salary_min,
                "salary_max": salary_max,
                "salary_currency": salary_currency,
                "required_skills": skills,
                "region": _clean(row, "region") or _region_of(location, title),
            })

        # Argentina first, then LatAm, then everything else. Stable, so each
        # group keeps the order the sites returned.
        results.sort(key=lambda job: _REGION_ORDER.get(job["region"], 3))

        return {"success": True, "count": len(results), "data": results}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================
# Helpers
# ============================================================
KNOWN_SKILLS = [
    "javascript", "typescript", "react", "react native", "next.js", "nextjs",
    "node.js", "nodejs", "vue", "angular", "svelte", "graphql", "rest",
    "html", "css", "tailwind", "sass", "webpack", "vite", "jest", "vitest",
    "testing library", "cypress", "playwright", "git", "docker",
    "aws", "gcp", "azure", "postgresql", "mysql", "mongodb", "redis",
    "python", "java", "kotlin", "swift", "go", "rust", "php",
    "figma", "storybook", "redux", "zustand", "expo",
    "firebase", "supabase", "vercel", "ci/cd", "agile", "scrum",
]


_REGION_ORDER = {"argentina": 0, "latam": 1, "global": 2}
_ARGENTINA_RE = re.compile(r"\b(argentina|buenos aires|caba|c[oó]rdoba|rosario|mendoza|santa fe)\b", re.IGNORECASE)
_LATAM_RE = re.compile(r"\b(latam|latin america|latinoam[eé]rica|am[eé]rica latina|south america)\b", re.IGNORECASE)


def _region_of(location: str, title: str) -> str:
    """Region for JobSpy rows, which do not come pre-classified like the boards."""
    text = f"{location} {title}"
    if _ARGENTINA_RE.search(text):
        return "argentina"
    if _LATAM_RE.search(text):
        return "latam"
    return "other"


# Sites scraped by jobspy. Their remote flag is a guess from the title and
# location, so the description is read too. Job-board and ATS rows carry the
# site's own structured remote/workplace field and are taken as they come.
_JOBSPY_SITES = {"linkedin", "indeed", "glassdoor", "google"}

_REMOTE_KEYWORDS = ("remote", "remoto", "home office")

# Unambiguous: wins over any hybrid/office mention ("100% remote, optional
# office in CABA").
_REMOTE_STRONG = re.compile(
    r"100\s?%\s?remot|\bfully[\s-]remote|\bfull[\s-]remote|\bremote[\s-]first|\bwork from anywhere"
    r"|\btotalmente remot|\bdesde cualquier lugar",
    re.IGNORECASE,
)
# "Hybrid" only as a work arrangement: "hybrid apps", "búsquedas híbridas" or
# "metodologías híbridas" say nothing about where the job is done.
_HYBRID = re.compile(
    r"\bhybrid\b[\w\s&,/-]{0,25}?\b(role|position|work\w*|model|schedule|arrangement|mode|setup|policy)\b"
    r"|\(\s*hybrid\s*\)|\b(modalidad|esquema|formato|trabajo)\s*:?\s*h[ií]brid[oa]\b"
    r"|\bdays?\s+(a|per)\s+week\s+(in|at|from)\s+(the\s+|our\s+)?office\b|\bpresencial(es|idad)?\b",
    re.IGNORECASE,
)
_ONSITE = re.compile(
    r"\bon[\s-]?site\s+(role|position|work\w*)\b|\bwork(ing)?\s+(on[\s-]?site|from (the|our) office)\b"
    r"|\(\s*on[\s-]?site\s*\)|\b100\s?%\s?presencial\b|\bmodalidad\s*:?\s*presencial\b",
    re.IGNORECASE,
)
_REMOTE_WEAK = re.compile(
    r"\b(remote|remot[oa]s?|remotely|remotamente|work from home|home office|trabajo a distancia)\b",
    re.IGNORECASE,
)

# Locations LinkedIn uses for a whole country or region rather than a city.
_COUNTRY_LEVEL = {name for name in _COUNTRY_CODES} | {"latin america", "latam", "south america"}


def _modality_from_text(description: str) -> str | None:
    """remote / hybrid / onsite as the description states it, None if it does not say."""
    if not description:
        return None
    if _REMOTE_STRONG.search(description):
        return "remote"
    if _ONSITE.search(description):
        return "onsite"
    if _HYBRID.search(description):
        return "hybrid"
    if _REMOTE_WEAK.search(description):
        return "remote"
    return None


def _modality(site: str, title: str, location: str, description: str, raw_is_remote) -> str:
    """remote / hybrid / onsite for one listing.

    1. The site's flag or the title/location say remote ("... - Remote").
    2. Job-board and ATS rows: their structured flag is final.
    3. jobspy rows: what the description says.
    4. LinkedIn rows whose description says nothing: logged-out LinkedIn shows
       no workplace type, but remote postings are listed at country level
       ("Argentina") and office ones under a city ("Greater Buenos Aires"). In
       a sample of 21 listings, none at country level was hybrid or on-site.
    """
    text = f"{location} {title}".lower()
    if (pd.notnull(raw_is_remote) and bool(raw_is_remote)) or any(kw in text for kw in _REMOTE_KEYWORDS):
        return "remote"
    if site not in _JOBSPY_SITES:
        return "onsite"
    stated = _modality_from_text(description)
    if stated:
        return stated
    if site == "linkedin" and location.strip().lower() in _COUNTRY_LEVEL:
        return "remote"
    return "onsite"


def _extract_skills(text: str) -> list[str]:
    if not text:
        return []
    lower = text.lower()
    return [s for s in KNOWN_SKILLS if s in lower]


def _clean(row, col: str) -> str:
    val = row.get(col, "")
    if pd.isna(val):
        return ""
    return str(val).strip()


def _num(row, col: str):
    val = row.get(col)
    if pd.isna(val) or val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None
