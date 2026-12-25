#!/usr/bin/env python3
"""Collect Haaretz restaurant reviews and any public מוגז גדול price.

The crawl uses only documents Haaretz publishes to anonymous visitors:
monthly sitemaps, the section HTML, and each review's public page source
(including JSON-LD). Bodies that are not in that source are marked
paywalled. Nothing here logs in or walks a paywall.

Haaretz answers 403 to generic HTTP clients, so requests use a browser
TLS fingerprint. That is the same page a browser receives. Raw HTML is
cached under data/cache so a rerun does not refetch.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import re
import sys
import time
import unicodedata
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

from curl_cffi import requests

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = DATA / "cache"
SITEMAP_DIR = CACHE / "sitemaps"
HTML_DIR = CACHE / "html"
SECTION = "https://www.haaretz.co.il/food/restaurants-reviews"
SITEMAP_INDEX = "https://www.haaretz.co.il/sitemap.xml"
DELAY_SITEMAP = 0.35
DELAY_ARTICLE = 1.0
IMPERSONATE = "chrome131"

ID_RE = re.compile(
    r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
    re.I,
)
DATE_IN_URL = re.compile(r"/(20\d{2}|19\d{2})-(\d{2})-(\d{2})/")
NIQQUD = re.compile(r"[\u0591-\u05C7]")

# מוגזם / מוגזמת / מוגזמים means "excessive", not sparkling water.
MOGAZ = r"ה?מוגז(?!מ)(?:ים|ות)?"
# Longer phrases first. The optional ה covers המוגז הגדול.
MENTION_RE = re.compile(
    rf"(?:בקבוק\s+גדול\s+של\s+(?:מים\s+)?{MOGAZ}"
    rf"|בקבוק\s+(?:מים\s+)?{MOGAZ}\s+ה?גדול(?:ה|ים)?"
    rf"|(?:מים\s+)?{MOGAZ}\s+ה?גדול(?:ה|ים)?"
    rf"|בקבוק\s+סודה\s+גדולה?"
    rf"|סודה\s+גדולה)"
)
PRICE_RE = re.compile(
    r"₪\s*(\d{1,3}(?:[.,]\d{1,2})?)"
    r"|(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:₪|שקלים|שקל|ש\"ח|ש״ח|ש'ח|ש׳ח|שח\b)"
)

BOILERPLATE_SNIPS = (
    "כל הזכויות שמורות",
    "Subscribe to join",
    "חדשות, ידיעות מהארץ והעולם",
    "Your Perspective Belongs Here",
)

CITIES = [
    "תל אביב-יפו",
    "תל אביב",
    "הרצליה פיתוח",
    "רמת השרון",
    "רמת גן",
    "פתח תקווה",
    "פתח תקוה",
    "ראשון לציון",
    "באר שבע",
    "ראש פינה",
    "קריית שמונה",
    "קריית טבעון",
    "מבשרת ציון",
    "מעלה אדומים",
    "זכרון יעקב",
    "פרדס חנה",
    "מצפה רמון",
    "נס ציונה",
    "בית שמש",
    "בת ים",
    "גבעתיים",
    "בני ברק",
    "כפר סבא",
    "הוד השרון",
    "רמת ישי",
    "ירושלים",
    "חיפה",
    "הרצליה",
    "חולון",
    "נתניה",
    "אילת",
    "נהריה",
    "עכו",
    "צפת",
    "טבריה",
    "מודיעין",
    "רעננה",
    "רחובות",
    "אשדוד",
    "אשקלון",
    "כרמיאל",
    "בנימינה",
    "קיסריה",
    "חדרה",
    "עפולה",
    "נצרת",
    "יקנעם",
    "יוקנעם",
    "טבעון",
    "מטולה",
    "ירוחם",
    "ערד",
    "דימונה",
    "אופקים",
    "שדרות",
    "נתיבות",
    "גדרה",
    "יבנה",
    "רמלה",
    "לוד",
    "אריאל",
    "עין כרם",
    "יפו",
    "עכו",
]
CITY_NORMAL = {
    "פתח תקוה": "פתח תקווה",
    "יוקנעם": "יקנעם",
    "תל-אביב": "תל אביב",
    "תל־אביב": "תל אביב",
    "תל אביב-יפו": "תל אביב",
    "תל אביב יפו": "תל אביב",
    "תל-אביב-יפו": "תל אביב",
    'ת"א': "תל אביב",
    'ת"א-יפו': "תל אביב",
    "ת״א": "תל אביב",
    "ת״א-יפו": "תל אביב",
}

POSITIVE = (
    "נהדר",
    "נפלא",
    "מצוין",
    "מושלם",
    "משובח",
    "מומלץ",
    "מדויק",
    "עסיסי",
    "מרגש",
    "מעולה",
    "אהבתי",
    "נהנית",
    "מוצלח",
    "אלגנטי",
    "מושקע",
    "טעים",
    "טעימה",
    "טעימות",
    "נהדרת",
    "מצוינת",
)
NEGATIVE = (
    "איום",
    "איומה",
    "נורא",
    "נוראה",
    "מאכזב",
    "מאכזבת",
    "תפל",
    "תפלה",
    "גרוע",
    "גרועה",
    "בושה",
    "דוחה",
    "יבש",
    "יבשה",
    "שרוף",
    "שרופה",
    "בינוני",
    "בינונית",
    "מיותר",
    "חלש",
    "חלשה",
    "לא אכיל",
    "מזויף",
)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def strip_niqqud(text: str) -> str:
    return NIQQUD.sub("", text)


def clean_text(text: str) -> str:
    text = text.replace("\u00a0", " ")
    text = text.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", '"')
    text = re.sub(r"\s+", " ", text).strip()
    return text


def session() -> requests.Session:
    s = requests.Session(impersonate=IMPERSONATE)
    s.headers.update(
        {
            "Accept-Language": "he-IL,he;q=0.9,en;q=0.6",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }
    )
    return s


def fetch(sess: requests.Session, url: str, accept_xml: bool = False) -> requests.Response:
    headers = {}
    if accept_xml:
        headers["Accept"] = "application/xml,text/xml,*/*"
    last_error = None
    for attempt in range(2):
        try:
            response = sess.get(url, timeout=22, headers=headers, allow_redirects=True)
        except Exception as exc:  # network hiccup, try again
            last_error = exc
            time.sleep(1.5 + attempt)
            continue
        if response.status_code in {429, 500, 502, 503, 504}:
            time.sleep(2 + attempt * 2)
            last_error = RuntimeError(f"HTTP {response.status_code}")
            continue
        return response
    raise RuntimeError(f"failed {url}: {last_error}")


def is_review_url(url: str) -> bool:
    path = urlparse(url).path
    if "/food/restaurants-reviews/" not in path:
        return False
    if path.rstrip("/").endswith("restaurants-reviews"):
        return False
    # Author hubs and section labels have no publication date in the path.
    if not DATE_IN_URL.search(path):
        return False
    return True


def content_id(url: str) -> str:
    match = ID_RE.search(url)
    if match:
        return match.group(1).lower()
    tail = urlparse(url).path.rstrip("/").split("/")[-1]
    return re.sub(r"[^a-zA-Z0-9._-]", "_", tail)[:80]


def date_from_url(url: str) -> str | None:
    match = DATE_IN_URL.search(url)
    if not match:
        return None
    return f"{match.group(1)}-{match.group(2)}-{match.group(3)}"


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_script = False
        self.script_type = ""
        self.script_buf: list[str] = []
        self.jsonlds: list[str] = []
        self.in_rich = False
        self.rich_buf: list[str] = []
        self.paragraphs: list[str] = []
        self.in_title = False
        self.title_buf: list[str] = []
        self.canonical: str | None = None
        self.metas: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        ad = {k: (v or "") for k, v in attrs}
        if tag == "script":
            self.in_script = True
            self.script_type = ad.get("type", "")
            self.script_buf = []
            return
        if self.in_script:
            return
        if tag == "p" and ad.get("data-testid") == "rich-text":
            self.in_rich = True
            self.rich_buf = []
        elif tag == "br" and self.in_rich:
            self.rich_buf.append("\n")
        elif tag == "title":
            self.in_title = True
            self.title_buf = []
        elif tag == "link" and "canonical" in ad.get("rel", ""):
            self.canonical = ad.get("href") or None
        elif tag == "meta":
            key = ad.get("property") or ad.get("name")
            if key and ad.get("content"):
                self.metas[key] = ad["content"]

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self.in_script:
            if self.script_type == "application/ld+json":
                self.jsonlds.append("".join(self.script_buf))
            self.in_script = False
            self.script_buf = []
            return
        if tag == "p" and self.in_rich:
            text = clean_text("".join(self.rich_buf))
            if text and not any(snip in text for snip in BOILERPLATE_SNIPS):
                self.paragraphs.append(text)
            self.in_rich = False
        elif tag == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_script:
            self.script_buf.append(data)
        elif self.in_rich:
            self.rich_buf.append(data)
        elif self.in_title:
            self.title_buf.append(data)


def parse_jsonld(blocks: list[str]) -> dict:
    chosen: dict = {}
    for block in blocks:
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        items = data if isinstance(data, list) else [data]
        for item in items:
            if not isinstance(item, dict):
                continue
            kind = item.get("@type", "")
            if isinstance(kind, list):
                kind = " ".join(kind)
            if "Review" in kind or "Article" in kind or "NewsArticle" in kind:
                if not chosen or "Review" in kind:
                    chosen = item
    return chosen


def as_list(value) -> list:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


def person_name(author) -> str:
    names = []
    for item in as_list(author):
        if isinstance(item, str):
            names.append(item)
        elif isinstance(item, dict):
            name = item.get("name")
            if name:
                names.append(str(name))
    # preserve order, drop duplicates
    seen = []
    for name in names:
        name = clean_text(name)
        if name and name not in seen:
            seen.append(name)
    return ", ".join(seen)


def restaurant_of(ld: dict) -> tuple[str, str, str]:
    reviewed = as_list(ld.get("itemReviewed"))
    for item in reviewed:
        if not isinstance(item, dict):
            continue
        name = clean_text(str(item.get("name") or ""))
        address = item.get("address") or {}
        if isinstance(address, list):
            address = address[0] if address else {}
        if not isinstance(address, dict):
            address = {}
        city = clean_text(str(address.get("addressLocality") or ""))
        street = clean_text(str(address.get("streetAddress") or ""))
        if name or city or street:
            return name, city, street
    return "", "", ""


def strip_wrapping_quotes(name: str) -> str:
    name = name.strip()
    pairs = (('"', '"'), ("״", "״"), ("“", "”"), ("«", "»"), ("'", "'"))
    for opening, closing in pairs:
        if len(name) > 2 and name.startswith(opening) and name.endswith(closing):
            return name[1:-1].strip()
    return name


def quoted_name(title: str) -> str:
    patterns = (
        r'"([^"\n]{2,40})"',
        r"״([^״\n]{2,40})״",
        r"“([^”\n]{2,40})”",
        r"«([^»\n]{2,40})»",
    )
    for pattern in patterns:
        match = re.search(pattern, title)
        if match:
            return clean_text(match.group(1))
    return ""


def find_city(text: str) -> str:
    if not text:
        return ""
    hay = strip_niqqud(text)
    # longest names first, already roughly ordered but sort to be sure
    for city in sorted(CITIES, key=len, reverse=True):
        if city in hay:
            return CITY_NORMAL.get(city, city)
    return ""


def parse_when(value: str | None) -> datetime | None:
    if not value:
        return None
    text = value.strip().replace("Z", "+00:00")
    text = re.sub(r"(\+\d{2})(\d{2})$", r"\1:\2", text)
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        match = re.search(r"\d{4}-\d{2}-\d{2}", text)
        if not match:
            return None
        return datetime.fromisoformat(match.group(0))


def prices_near(text: str, start: int, end: int) -> list[tuple[float, int]]:
    window_start = max(0, start - 70)
    window_end = min(len(text), end + 80)
    window = text[window_start:window_end]
    found = []
    for match in PRICE_RE.finditer(window):
        raw = match.group(1) or match.group(2)
        value = float(raw.replace(",", "."))
        if not 4 <= value <= 120:
            continue
        absolute = window_start + match.start()
        distance = min(abs(absolute - start), abs(absolute - end))
        found.append((value, distance))
    found.sort(key=lambda item: item[1])
    return found


def sentence_around(text: str, start: int, end: int) -> str:
    left = max(text.rfind(".", 0, start), text.rfind("?", 0, start), text.rfind("!", 0, start), text.rfind("\n", 0, start))
    right_candidates = [text.find(mark, end) for mark in ".?!\n"]
    right_candidates = [idx for idx in right_candidates if idx != -1]
    right = min(right_candidates) if right_candidates else len(text)
    snippet = clean_text(text[left + 1 : right + 1])
    if len(snippet) > 320:
        snippet = snippet[:317].rstrip() + "..."
    return snippet


def find_mentions(text: str) -> list[dict]:
    plain = strip_niqqud(text)
    hits = []
    for match in MENTION_RE.finditer(plain):
        prices = prices_near(plain, match.start(), match.end())
        price = prices[0][0] if prices else None
        hits.append(
            {
                "phrase": match.group(0),
                "price_ils": price,
                "evidence": sentence_around(plain, match.start(), match.end()),
            }
        )
    return hits


def sentiment_of(text: str) -> tuple[float | None, str | None]:
    if not text or len(text) < 40:
        return None, None
    hay = strip_niqqud(text)
    pos = sum(hay.count(word) for word in POSITIVE)
    neg = sum(hay.count(word) for word in NEGATIVE)
    if pos + neg < 2:
        return None, None
    score = round((pos - neg) / (pos + neg), 3)
    if score >= 0.25:
        label = "warm"
    elif score <= -0.25:
        label = "sharp"
    else:
        label = "mixed"
    return score, label


def truthy_free(value) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text == "true":
        return True
    if text == "false":
        return False
    return None


def parse_article(url: str, html: str, status: int) -> dict:
    parser = PageParser()
    try:
        parser.feed(html)
    except Exception:
        pass
    ld = parse_jsonld(parser.jsonlds)
    title = clean_text(str(ld.get("headline") or ld.get("name") or ""))
    if not title:
        title = clean_text("".join(parser.title_buf))
    title = re.sub(r"\s*-\s*הארץ\s*$", "", title)
    restaurant, city, street = restaurant_of(ld)
    if not restaurant:
        restaurant = quoted_name(title)
    restaurant = strip_wrapping_quotes(restaurant)
    description = clean_text(str(ld.get("description") or parser.metas.get("description") or ""))
    description = description.replace("&amp;", "&").replace("&quot;", '"')
    author = person_name(ld.get("author"))
    published = parse_when(str(ld.get("datePublished") or "")) or parse_when(date_from_url(url))
    free = truthy_free(ld.get("isAccessibleForFree"))
    paragraphs = parser.paragraphs
    # JSON-LD articleBody is part of the anonymous page source. Use it when
    # the paper included the text there. A short lead still counts as paywalled.
    ld_body = clean_text(re.sub(r"<[^>]+>", " ", str(ld.get("articleBody") or "")))
    paragraph_text = "\n".join(paragraphs)
    public = ld_body if len(ld_body) >= len(paragraph_text) else paragraph_text
    # A body that is actually present in the anonymous HTML counts as open,
    # even if a paywall flag is also set. A short lead in front of the wall does not.
    if len(public) >= 1200:
        body_status = "open"
    elif free is True and len(public) >= 400:
        body_status = "open"
    elif status >= 400 or (not title and not public):
        body_status = "unavailable"
    else:
        body_status = "paywalled"
    mentions = find_mentions(public)
    price_hit = next((hit for hit in mentions if hit["price_ils"] is not None), None)
    mention_hit = mentions[0] if mentions else None
    if not city:
        city = find_city(" ".join([title, description, public[:240], street]))
    city = CITY_NORMAL.get(city, city)
    score, label = sentiment_of(public)
    canonical = parser.canonical or str(ld.get("url") or url)
    if canonical.startswith("/"):
        canonical = "https://www.haaretz.co.il" + canonical
    excerpt = public[:420]
    return {
        "id": content_id(canonical or url),
        "url": canonical or url,
        "requested_url": url,
        "title": title or None,
        "restaurant": restaurant or None,
        "published": published.date().isoformat() if published else date_from_url(url),
        "author": author or None,
        "city": city or None,
        "street": street or None,
        "section": clean_text(str(ld.get("articleSection") or "")) or None,
        "description": description or None,
        "body_status": body_status,
        "is_accessible_for_free": free,
        "public_chars": len(public),
        "mentions_moggaz": bool(mentions),
        "mention_phrase": mention_hit["phrase"] if mention_hit else None,
        "price_ils": price_hit["price_ils"] if price_hit else None,
        "evidence": (price_hit or mention_hit or {}).get("evidence"),
        "public_excerpt": excerpt or None,
        "sentiment_score": score,
        "sentiment_label": label,
        "http_status": status,
    }


def cache_html_path(cid: str) -> Path:
    return HTML_DIR / f"{cid}.html.gz"


def read_cached(cid: str) -> str | None:
    path = cache_html_path(cid)
    if not path.exists():
        return None
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as handle:
        return handle.read()


def write_cached(cid: str, html: str) -> None:
    HTML_DIR.mkdir(parents=True, exist_ok=True)
    with gzip.open(cache_html_path(cid), "wt", encoding="utf-8") as handle:
        handle.write(html)


def collect_sitemap_urls(sess: requests.Session) -> list[str]:
    SITEMAP_DIR.mkdir(parents=True, exist_ok=True)
    index_path = SITEMAP_DIR / "sitemap-index.xml"
    if index_path.exists():
        index_xml = index_path.read_text(encoding="utf-8", errors="replace")
    else:
        response = fetch(sess, SITEMAP_INDEX, accept_xml=True)
        index_xml = response.text
        index_path.write_text(index_xml, encoding="utf-8")
        time.sleep(DELAY_SITEMAP)
    locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", index_xml)
    found: list[str] = []
    seen: set[str] = set()
    for i, loc in enumerate(locs, start=1):
        name = urlparse(loc).path.strip("/").replace("/", "_") or f"map-{i}"
        path = SITEMAP_DIR / f"{name}.xml"
        if path.exists():
            xml = path.read_text(encoding="utf-8", errors="replace")
        else:
            try:
                response = fetch(sess, loc, accept_xml=True)
            except Exception as exc:
                print(f"sitemap skip {loc}: {exc}", flush=True)
                continue
            if response.status_code != 200:
                print(f"sitemap {response.status_code} {loc}", flush=True)
                time.sleep(DELAY_SITEMAP)
                continue
            xml = response.text
            path.write_text(xml, encoding="utf-8")
            time.sleep(DELAY_SITEMAP)
        for url in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml):
            if not is_review_url(url):
                continue
            cid = content_id(url)
            if cid in seen:
                continue
            seen.add(cid)
            found.append(url)
        if i % 20 == 0:
            print(f"sitemaps {i}/{len(locs)} reviews {len(found)}", flush=True)
    print(f"sitemap urls {len(found)}", flush=True)
    return found


def section_page_urls(sess: requests.Session) -> list[str]:
    """The section HTML is a single public page. Query pagination is checked once."""
    found: list[str] = []
    for url in (SECTION, SECTION + "?page=2"):
        try:
            response = fetch(sess, url)
        except Exception as exc:
            print(f"section skip {url}: {exc}", flush=True)
            continue
        if response.status_code != 200:
            print(f"section {response.status_code} {url}", flush=True)
            time.sleep(DELAY_ARTICLE)
            continue
        for match in re.findall(r"https://www\.haaretz\.co\.il/food/restaurants-reviews/[^\"'\s<]+", response.text):
            match = match.replace("\\u0026", "&").split("\\")[0]
            if is_review_url(match):
                found.append(match)
        # relative paths inside the RSC payload
        for match in re.findall(r"/food/restaurants-reviews/[^\"'\s<]+", response.text):
            match = "https://www.haaretz.co.il" + match.replace("\\/", "/").split("\\")[0]
            if is_review_url(match):
                found.append(match)
        time.sleep(DELAY_ARTICLE)
    # dedupe by id, prefer a URL without the teaser ".highlight" segment
    by_id: dict[str, str] = {}
    for url in found:
        cid = content_id(url)
        current = by_id.get(cid)
        if current is None or (".highlight" in current and ".highlight" not in url):
            by_id[cid] = url
    print(f"section html urls {len(by_id)}", flush=True)
    return list(by_id.values())


def merge_urls(*groups: list[str]) -> list[str]:
    by_id: dict[str, str] = {}
    for group in groups:
        for url in group:
            cid = content_id(url)
            current = by_id.get(cid)
            if current is None:
                by_id[cid] = url
                continue
            # prefer the plain canonical path over teaser or premium aliases
            def rank(value: str) -> tuple[int, int]:
                return (".highlight" in value, ".premium" in value)

            if rank(url) < rank(current):
                by_id[cid] = url
    urls = list(by_id.values())
    urls.sort(key=lambda value: date_from_url(value) or "")
    return urls


def counts_of(reviews: list[dict]) -> dict:
    years = [r["published"][:4] for r in reviews if r.get("published")]
    return {
        "reviews": len(reviews),
        "mentions": sum(1 for r in reviews if r.get("mentions_moggaz")),
        "priced": sum(1 for r in reviews if r.get("price_ils") is not None),
        "paywalled": sum(1 for r in reviews if r.get("body_status") == "paywalled"),
        "open": sum(1 for r in reviews if r.get("body_status") == "open"),
        "unavailable": sum(1 for r in reviews if r.get("body_status") == "unavailable"),
        "year_min": min(years) if years else None,
        "year_max": max(years) if years else None,
    }


def write_dataset(reviews: list[dict]) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    reviews = sorted(reviews, key=lambda row: (row.get("published") or "", row.get("id") or ""))
    payload = {
        "source": SECTION,
        "generated_at": now_iso(),
        "method": (
            "Public sitemaps plus the restaurants-reviews section HTML. "
            "Each review page was fetched as an anonymous visitor. "
            "Prices come only from text present in that page. "
            "Paywalled bodies were not guessed."
        ),
        "counts": counts_of(reviews),
        "reviews": reviews,
    }
    (DATA / "reviews.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    fields = [
        "id",
        "url",
        "title",
        "restaurant",
        "published",
        "author",
        "city",
        "street",
        "section",
        "body_status",
        "is_accessible_for_free",
        "public_chars",
        "mentions_moggaz",
        "mention_phrase",
        "price_ils",
        "evidence",
        "sentiment_score",
        "sentiment_label",
        "description",
        "http_status",
    ]
    with (DATA / "reviews.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        for row in reviews:
            writer.writerow(row)
    public = ROOT / "web" / "public" / "data"
    if public.exists() or (ROOT / "web").exists():
        public.mkdir(parents=True, exist_ok=True)
        (public / "reviews.json").write_text(
            json.dumps(payload, ensure_ascii=False),
            encoding="utf-8",
        )
    from import_prices import publish_records

    publish_records(reviews)


def scrape(limit: int | None) -> list[dict]:
    DATA.mkdir(parents=True, exist_ok=True)
    sess = session()
    sitemap_urls = collect_sitemap_urls(sess)
    section_urls = section_page_urls(sess)
    urls = merge_urls(sitemap_urls, section_urls)
    (DATA / "review-urls.txt").write_text("\n".join(urls) + "\n", encoding="utf-8")
    if limit:
        urls = urls[:limit]
    reviews: list[dict] = []
    for index, url in enumerate(urls, start=1):
        cid = content_id(url)
        cached = read_cached(cid)
        slept = False
        if cached is None:
            try:
                response = fetch(sess, url)
            except Exception as exc:
                print(f"fail {cid} {exc}", flush=True)
                reviews.append(
                    {
                        "id": cid,
                        "url": url,
                        "requested_url": url,
                        "title": None,
                        "restaurant": None,
                        "published": date_from_url(url),
                        "author": None,
                        "city": None,
                        "street": None,
                        "section": None,
                        "description": None,
                        "body_status": "unavailable",
                        "is_accessible_for_free": None,
                        "public_chars": 0,
                        "mentions_moggaz": False,
                        "mention_phrase": None,
                        "price_ils": None,
                        "evidence": None,
                        "public_excerpt": None,
                        "sentiment_score": None,
                        "sentiment_label": None,
                        "http_status": 0,
                    }
                )
                time.sleep(DELAY_ARTICLE)
                continue
            status = response.status_code
            html = response.text if status == 200 else ""
            if status == 200 and html:
                write_cached(cid, html)
            time.sleep(DELAY_ARTICLE)
            slept = True
        else:
            html = cached
            status = 200
        if not html:
            record = parse_article(url, "", status if not slept else status)
            record["body_status"] = "unavailable"
            record["http_status"] = status
        else:
            record = parse_article(url, html, status)
        record["fetched_at"] = now_iso()
        reviews.append(record)
        if index % 25 == 0 or index == len(urls):
            write_dataset(reviews)
            priced = sum(1 for row in reviews if row.get("price_ils") is not None)
            mentions = sum(1 for row in reviews if row.get("mentions_moggaz"))
            print(
                f"articles {index}/{len(urls)} mentions {mentions} priced {priced}",
                flush=True,
            )
    write_dataset(reviews)
    return reviews


def self_test() -> None:
    samples = [
        ("המוגז הגדול עלה 28 שקל והיה קר.", "28", "המוגז הגדול"),
        ('בקבוק מוגז גדול ב-32 ש"ח ליד הבר.', "32", "בקבוק מוגז גדול"),
        ("מים מוגזים גדולים: ₪24 בלבד.", "24", "מים מוגזים גדולים"),
        ("סודה גדולה 18 שקלים על השולחן.", "18", "סודה גדולה"),
        ("המנה עולה 90 שקל ואין כאן בקבוק מים.", None, None),
        ("יין 48 שקל, מוגז גדול 22 ש״ח.", "22", "מוגז גדול"),
        ("ארוחה בינונית במחיר מוגזם של 90 שקל.", None, None),
        ("הסכמנו ש-24 שקלים לשלוק זה מוגזם.", None, None),
        ("האלמנטים המוגזמים עלו 40 שקל.", None, None),
    ]
    failed = False
    for text, price, phrase in samples:
        hits = find_mentions(text)
        got_price = hits[0]["price_ils"] if hits and hits[0]["price_ils"] is not None else None
        got_phrase = hits[0]["phrase"] if hits else None
        if price is None:
            ok = not hits
        else:
            ok = got_price == float(price) and got_phrase == phrase
        print(("ok " if ok else "FAIL"), text, "->", got_phrase, got_price)
        failed = failed or not ok
    if failed:
        sys.exit(1)


def reparse() -> list[dict]:
    """Rebuild the dataset from cached HTML. Does not fetch."""
    url_file = DATA / "review-urls.txt"
    urls = [line.strip() for line in url_file.read_text(encoding="utf-8").splitlines() if line.strip()]
    urls = [url for url in urls if is_review_url(url)]
    reviews = []
    missing = 0
    for url in urls:
        cid = content_id(url)
        html = read_cached(cid)
        if html is None:
            missing += 1
            reviews.append(
                {
                    "id": cid,
                    "url": url,
                    "requested_url": url,
                    "title": None,
                    "restaurant": None,
                    "published": date_from_url(url),
                    "author": None,
                    "city": None,
                    "street": None,
                    "section": None,
                    "description": None,
                    "body_status": "unavailable",
                    "is_accessible_for_free": None,
                    "public_chars": 0,
                    "mentions_moggaz": False,
                    "mention_phrase": None,
                    "price_ils": None,
                    "evidence": None,
                    "public_excerpt": None,
                    "sentiment_score": None,
                    "sentiment_label": None,
                    "http_status": 0,
                }
            )
            continue
        record = parse_article(url, html, 200)
        record["fetched_at"] = now_iso()
        reviews.append(record)
    write_dataset(reviews)
    print(f"reparsed {len(reviews)} missing_cache {missing}", flush=True)
    return reviews


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape Haaretz restaurant reviews for מוגז גדול prices")
    parser.add_argument("--limit", type=int, default=None, help="Fetch only the first N review URLs")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--reparse", action="store_true", help="Rebuild JSON from the HTML cache")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    reviews = reparse() if args.reparse else scrape(args.limit)
    info = counts_of(reviews)
    print(json.dumps(info, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
