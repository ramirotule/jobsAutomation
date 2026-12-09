"""Remote job boards with public feeds, on top of what JobSpy scrapes.

Each fetcher returns rows shaped like JobSpy's DataFrame columns so main.py can
run them through the same normalisation. Rows are already screened by region:
Argentina first, then LatAm, then worldwide-remote. Brazil-only, US-only and
other out-of-region listings are dropped here.

Standard library only (urllib), so the service needs no extra dependency.
"""

from __future__ import annotations

import html
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

from ats import fetch_company_boards

BOT_UA = "Mozilla/5.0 (compatible; job-board-fetcher/1.0)"
BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"
)

REGION_RANK = {"argentina": 0, "latam": 1, "global": 2}

_ARGENTINA = re.compile(
    r"\b(argentina|buenos aires|caba|cordoba|rosario|mendoza|la pampa|santa fe|salta|tucuman|neuquen|la plata|mar del plata)\b"
)
_LATAM = re.compile(
    r"\b(latam|latin america|latin american|latinoamerica|america latina|south america|sudamerica|americas)\b"
)
_BRAZIL = re.compile(
    r"\b(brazil|brasil|sao paulo|rio de janeiro|belo horizonte|curitiba|porto alegre|florianopolis|brasilia|recife|campinas)\b"
)
_OTHER_COUNTRY = re.compile(
    r"\b(chile|colombia|mexico|peru|uruguay|paraguay|bolivia|ecuador|venezuela|costa rica|panama|guatemala|"
    r"dominican republic|turkey|turkiye|india|philippines|poland|portugal|spain|germany|canada)\b"
)
_OPEN = re.compile(r"\b(worldwide|anywhere|global|globally|world|remote)\b")
# A remote location that still names a place outside LatAm ("Remote - US",
# "Home based - EMEA") is not open to Argentina.
_ELSEWHERE = re.compile(
    r"\b(us|usa|u\.s\.?|united states|canada|north america|uk|united kingdom|ireland|europe|emea|eu|apac|asia|"
    r"india|germany|france|spain|portugal|netherlands|poland|australia|new zealand|japan|singapore|israel|"
    r"philippines|africa|nigeria|kenya|est|pst|cet)\b"
)
_US_ONLY = re.compile(
    r"\b(us|u\.s\.|usa|united states)[- ]?(only|based|residents?|citizens?)\b"
    r"|\b(located|based|reside|residing|live) in the (us|u\.s\.|usa|united states)\b"
    r"|authorized to work in the (us|u\.s\.|united states)"
    r"|\bus work authorization\b"
    r"|\bremote (within|in) (the )?(canada|united states|us|u\.s\.)\b"
)

_GENERIC_TITLE = re.compile(r"front[\s-]?end|full[\s-]?stack|mobile|\bweb\b|software|\bui\b|javascript|typescript")
_OTHER_FOCUS = re.compile(
    r"(?<![\w.])(devops|sre|data|database|reliability|qa|tester|designer|disenador|analyst|analista|manager|"
    r"scrum|recruiter|sales|support|customer|security|machine learning|back[\s-]?end|wordpress|salesforce|"
    r"angular|vue|ruby|rails|php|laravel|\.net|c#|java|python|django|golang|flutter|kotlin|swift)(?![\w#])"
)

# Words too generic to tell whether a listing matches the search.
_GENERIC = {
    "developer", "engineer", "desarrollador", "desarrolladora", "programador", "ingeniero",
    "senior", "junior", "semi", "sr", "ssr", "jr", "remote", "remoto", "de", "the", "and", "y",
}


def _plain(text: str) -> str:
    """Lowercase without accents, for matching country and city names."""
    decomposed = unicodedata.normalize("NFD", text or "")
    return re.sub(r"\s+", " ", "".join(c for c in decomposed if unicodedata.category(c) != "Mn")).lower().strip()


def _strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html.unescape(text or ""))
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def classify_region(locations: list[str], title: str, description: str) -> tuple[str | None, str]:
    """Returns (region, location label). region is None when the listing is out of scope."""
    locations = [loc.strip() for loc in locations if loc and loc.strip()]
    loc = _plain(" | ".join(locations))
    title_plain = _plain(title)
    text = _plain((description or "")[:8000])

    if _BRAZIL.search(title_plain) and not _ARGENTINA.search(title_plain) and not _LATAM.search(title_plain):
        return None, "rol para Brasil"
    # "Senior Software Engineer (Chile)": hiring is tied to that country.
    if _OTHER_COUNTRY.search(title_plain) and not _ARGENTINA.search(title_plain) and not _LATAM.search(title_plain):
        return None, "rol para otro país"

    if _ARGENTINA.search(loc):
        if all(_ARGENTINA.search(_plain(item)) for item in locations):
            return "argentina", ", ".join(locations)
        return "latam", "LATAM (incluye Argentina)"
    if _ARGENTINA.search(title_plain):
        return "argentina", "Argentina"
    if _LATAM.search(loc) or _LATAM.search(title_plain):
        return "latam", "LATAM"
    if _BRAZIL.search(loc):
        return None, "solo Brasil"

    is_open = not locations or all(
        _OPEN.search(_plain(item)) and not _ELSEWHERE.search(_plain(item)) for item in locations
    )
    if not is_open:
        return None, "fuera de región"
    if _US_ONLY.search(text):
        return None, "solo EE.UU."
    if _ARGENTINA.search(text) or _LATAM.search(text):
        return "latam", "Remoto (menciona LATAM)"
    return "global", "Remoto global (confirmar contratación desde Argentina)"


def _get(url: str, browser: bool = False) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": BROWSER_UA if browser else BOT_UA, "Accept": "*/*"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return response.read()


def _row(site, job_id, title, company, locations, url, description, posted, salary=(None, None), tags=(),
         currency="USD", is_remote=True):
    return {
        "id": str(job_id)[:200],
        "site": site,
        "title": (title or "").strip(),
        "company": (company or "").strip(),
        "locations": [str(loc) for loc in (locations or [])],
        "job_url": url or "",
        "description": _strip_html(description),
        "date_posted": posted,
        "min_amount": salary[0],
        "max_amount": salary[1],
        "currency": currency,
        "is_remote": is_remote,
        "tags": " ".join(str(tag) for tag in tags),
    }


def _himalayas(query: str) -> list[dict]:
    rows = []
    for page in (1, 2, 3):
        url = (
            "https://himalayas.app/jobs/api/search?q="
            + urllib.parse.quote(query)
            + f"&country=AR&sort=recent&page={page}"
        )
        jobs = json.loads(_get(url)).get("jobs", [])
        for job in jobs:
            match = re.search(r"companies/([^/]+)/jobs/([^/?]+)", job.get("guid") or "")
            if not match:
                continue
            posted = datetime.fromtimestamp(job["pubDate"], timezone.utc) if job.get("pubDate") else None
            rows.append(_row(
                "himalayas", f"him-{match[1]}-{match[2]}", job.get("title"), job.get("companyName"),
                job.get("locationRestrictions"), job.get("guid"), job.get("description"), posted,
                (job.get("minSalary"), job.get("maxSalary")), job.get("categories") or (),
            ))
        if len(jobs) < 20:
            break
        time.sleep(0.4)
    return rows


def _getonboard(query: str) -> list[dict]:
    url = (
        "https://www.getonbrd.com/api/v0/search/jobs?query=" + urllib.parse.quote(query)
        + "&per_page=50&expand=" + urllib.parse.quote('["company"]')
    )
    rows = []
    for item in json.loads(_get(url)).get("data", []):
        job = item["attributes"]
        if not job.get("remote") or job.get("lang") == "pt":
            continue
        company = (((job.get("company") or {}).get("data") or {}).get("attributes") or {}).get("name")
        posted = datetime.fromtimestamp(job["published_at"], timezone.utc) if job.get("published_at") else None
        rows.append(_row(
            "getonboard", f"gob-{item['id']}", job.get("title"), company or "Sin nombre",
            [c for c in job.get("countries") or [] if c != "Remote"],
            (item.get("links") or {}).get("public_url") or f"https://www.getonbrd.com/jobs/{item['id']}",
            f"{job.get('description') or ''} {job.get('functions') or ''} {job.get('desirable') or ''}", posted,
            (job.get("min_salary"), job.get("max_salary")),
        ))
    return rows


def _remotive(_query: str) -> list[dict]:
    jobs = json.loads(_get("https://remotive.com/api/remote-jobs?category=software-dev")).get("jobs", [])
    rows = []
    for job in jobs:
        try:
            posted = datetime.fromisoformat(job["publication_date"]).replace(tzinfo=timezone.utc)
        except (KeyError, ValueError):
            posted = None
        rows.append(_row(
            "remotive", f"remotive-{job['id']}", job.get("title"), job.get("company_name"),
            (job.get("candidate_required_location") or "").split(","), job.get("url"),
            job.get("description"), posted, tags=job.get("tags") or (),
        ))
    return rows


def _remoteok(_query: str) -> list[dict]:
    rows = []
    for job in json.loads(_get("https://remoteok.com/api", browser=True)):
        if not job.get("id") or not job.get("position"):
            continue
        try:
            posted = datetime.fromisoformat(job["date"])
        except (KeyError, ValueError):
            posted = None
        rows.append(_row(
            "remoteok", f"rok-{job['id']}", job.get("position"), job.get("company"),
            re.split(r"[,/]", job.get("location") or ""), job.get("url"), job.get("description"), posted,
            (job.get("salary_min") or None, job.get("salary_max") or None), job.get("tags") or (),
        ))
    return rows


def _weworkremotely(_query: str) -> list[dict]:
    rows = []
    for feed in ("remote-front-end-programming-jobs", "remote-full-stack-programming-jobs"):
        xml = _get(f"https://weworkremotely.com/categories/{feed}.rss").decode("utf-8", "replace")
        for item in re.findall(r"<item>(.*?)</item>", xml, re.S):
            def field(name: str) -> str:
                found = re.search(rf"<{name}>(.*?)</{name}>", item, re.S)
                return html.unescape(found[1]).strip() if found else ""

            guid = field("guid")
            company, _, title = field("title").partition(": ")
            if not guid or not title:
                continue
            region = field("region")
            try:
                posted = parsedate_to_datetime(field("pubDate"))
            except (TypeError, ValueError):
                posted = None
            locations = [] if "anywhere" in region.lower() else [re.sub(r" only$", "", region, flags=re.I), field("country")]
            rows.append(_row(
                "weworkremotely", f"wwr-{guid.rsplit('/', 1)[-1]}", title, company, locations, guid,
                field("description"), posted, tags=[field("skills")],
            ))
    return rows


def _ats(_query: str) -> list[dict]:
    return fetch_company_boards(_row)


BOARDS = {
    "ats": _ats,
    "himalayas": _himalayas,
    "getonboard": _getonboard,
    "remotive": _remotive,
    "remoteok": _remoteok,
    "weworkremotely": _weworkremotely,
}


# Company boards list only open roles, so their age says nothing about whether
# the job is still available: they skip the hours_old cut.
ATS_SITES = {"ats"}


def _specific_words(query: str) -> list[str]:
    words = [w for w in re.findall(r"[a-z0-9+#.]+", _plain(query)) if len(w) > 1]
    return [w for w in words if w not in _GENERIC] or words


def _matches_query(row: dict, query: str) -> bool:
    specific = _specific_words(query)
    title = _plain(row["title"])
    body = _plain(f"{row['description'][:6000]} {row['tags']}")

    def has(word: str, text: str) -> bool:
        return re.search(rf"(?<![a-z0-9]){re.escape(word)}(?![a-z0-9])", text) is not None

    # Every specific word must be in the title: "react native" must not match
    # "Head of AI-Native Operations" on "native" alone.
    if all(has(w, title) for w in specific):
        return True
    # The term only shows up in the body: accept it for generic software titles,
    # not when the title is clearly about another role or stack.
    if not _GENERIC_TITLE.search(title) or _OTHER_FOCUS.search(title):
        return False
    return all(has(w, body) for w in specific)


def search_boards(sites: list[str], query: str, hours_old: int) -> list[dict]:
    """Fetches the requested boards and returns in-region rows, Argentina first."""
    cutoff = time.time() - hours_old * 3600
    kept: list[dict] = []
    for site in sites:
        fetch = BOARDS.get(site)
        if not fetch:
            continue
        try:
            # Boards search better on the bare technology ("react") than on a full phrase.
            rows = fetch(" ".join(_specific_words(query)) or query)
        except Exception as error:  # one board failing must not sink the search
            print(f"[{site}] skipped due to error: {error}")
            continue

        site_kept = 0
        for row in rows:
            posted = row["date_posted"]
            if site not in ATS_SITES and posted is not None and posted.timestamp() < cutoff:
                continue
            if not row["title"] or not _matches_query(row, query):
                continue
            region, label = classify_region(row.pop("locations"), row["title"], row["description"])
            if region is None:
                continue
            row["region"] = region
            row["location"] = label
            row["date_posted"] = posted.date().isoformat() if posted else None
            row.pop("tags")
            kept.append(row)
            site_kept += 1
        print(f"[{site}] rows: {len(rows)}, in region and matching: {site_kept}")

    kept.sort(key=lambda row: REGION_RANK[row["region"]])
    return kept
