#!/usr/bin/env python3
"""Shape the archive like the prototype DATA array, and merge subscriber prices.

Each record carries the fields the page actually reads:

    he, tr, loc, date, price, tip, note, sent, src, evidence

Scraper details (paywall status, author, the Hebrew city as printed) stay
under ``meta`` and are not what the chart, the map, the verdicts, or the
ledger use.

``data/haaretz-water-prices.json`` is optional, and so is every
``data/prices/*.json``. Each run starts from the crawl in ``reviews.json``
and merges those files in order, so a later batch can be dropped into
``data/prices/`` and the same command run again. A non-null ``price``
replaces the price on the matching review. An explicit null does not wipe
a price already recorded, and it does not invent a unit price when the
bill mentioned the bottle without pricing one.

Match is by the article UUID inside ``src``, so a highlight URL and the
canonical URL are the same review. Two rows for one article collapse;
the later non-null price wins. Records the crawl never saw are appended.

A file may be a list, or an object with a ``records``, ``reviews``,
``prices``, or ``data`` list. Dates may be YYYY-MM-DD, YYYY-MM, or YYYY.
"""

from __future__ import annotations

import csv
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PUBLIC = ROOT / "web" / "public" / "data"
PRICE_FILE = DATA / "haaretz-water-prices.json"

CANONICAL = ("he", "tr", "loc", "date", "price", "tip", "note", "sent", "src", "evidence")

ID_RE = re.compile(
    r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
    re.I,
)
NIQQUD = re.compile(r"[\u0591-\u05C7]")
HEBREW = re.compile(r"[\u0590-\u05FF]")

# Prototype names, kept so a known restaurant is not run through the letter map.
KNOWN_TR = {
    "אוזריה": "Ouzeria",
    "משייה": "Mashya",
    "טרטוריה אונה": "Trattoria Una",
    "החלוצים 3": "HaHalutzim 3",
    "דוק": "Dok",
    "מר&קו": "Mr & Co.",
    "אמש": "Emesh",
    "הוטל דה ויל": "Hotel de Ville",
    "גאיג'ין": "Gaijin",
    "גאיג׳ין": "Gaijin",
    "לנטו": "Lento",
    "בר פרונטו": "Bar Pronto",
    "נאי": "Nai",
    "קוצ'ינה הס 4": "Cucina Hess 4",
    "רדלר": "Radler",
    "בואו": "Boe",
    "קימורה-יה": "Kimura-ya",
    "צ'וטה": "Chuta",
    "צ׳וטה": "Chuta",
    "נואמה": "Nuema",
    "ימה טו גו": "Yama To Go",
    "הרצל 16": "Herzl 16",
    "נונו הרצליה": "Nono Herzliya",
    "דיוואן": "Diwan",
    "חצר יין": "Hatzer Yayin",
    "גריל 65": "Grill 65",
    "לאי'טצ'ה": "Lai'Tcha",
    "טאורוס": "Taurus",
    "גוצ'ה": "Goocha",
    "גוצ׳ה": "Goocha",
}

CITY_EN = {
    "תל אביב": "Tel Aviv",
    "תל אביב־יפו": "Tel Aviv",
    "תל אביב יפו": "Tel Aviv",
    "תל אביב יפו.": "Tel Aviv",
    ", תל אביב־יפו": "Tel Aviv",
    "יפו תל אביב": "Tel Aviv",
    'יפו-ת"א': "Tel Aviv",
    "יפו": "Jaffa",
    "ירושלים": "Jerusalem",
    "חיפה": "Haifa",
    "הרצליה": "Herzliya",
    "הרצליה פיתוח": "Herzliya Pituach",
    "הוד השרון": "Hod Hasharon",
    "רחובות": "Rehovot",
    "ראשון לציון": "Rishon LeZion",
    "רמת גן": "Ramat Gan",
    "גדרה": "Gedera",
    "רעננה": "Ra'anana",
    "פתח תקווה": "Petah Tikva",
    "נתניה": "Netanya",
    "אשדוד": "Ashdod",
    "עכו": "Acre",
    "קיסריה": "Caesarea",
    "רמלה": "Ramla",
    "גבעתיים": "Givatayim",
    "כפר סבא": "Kfar Saba",
    "רמת השרון": "Ramat Hasharon",
    "בנימינה": "Binyamina",
    "שדרות": "Sderot",
    "ראש פינה": "Rosh Pina",
    "צפת": "Safed",
    "אתונה": "Athens",
    "נס ציונה": "Ness Ziona",
    "בת ים": "Bat Yam",
    "רמת ישי": "Ramat Yishai",
    "טבריה": "Tiberias",
    "זכרון יעקב": "Zichron Yaakov",
    "נצרת": "Nazareth",
    "בית נקופה": "Beit Nekofa",
    "עין הוד": "Ein Hod",
    "סביון": "Savyon",
    "יקנעם": "Yokneam",
    "באר שבע": "Be'er Sheva",
    "אשקלון": "Ashkelon",
    "לוד": "Lod",
    "מודיעין": "Modiin",
    "יבנה": "Yavne",
    "טבעון": "Tivon",
    "סלוניקי": "Thessaloniki",
    "קיבוץ גשר": "Kibbutz Gesher",
    "מושב נוה ימין": "Moshav Neve Yamin",
    "עין רפא": "Ein Rafa",
    "גבעת חיים איחוד": "Givat Haim Ihud",
    "פריז": "Paris",
    "בית יצחק-שער חפר": "Beit Yitzhak-Sha'ar Hefer",
    "אילת": "Eilat",
    "רומא": "Rome",
    "גשר הישנה": "Old Gesher",
    "כרכור": "Karkur",
    "רשפון": "Rishpon",
    "כרכור פרדס חנה": "Karkur Pardes Hanna",
    "כפר תבור": "Kfar Tavor",
    "כנרת": "Kinneret",
    "כפר הנגיד": "Kfar Hanagid",
    "רמת אביב": "Ramat Aviv, Tel Aviv",
    "ורד הגליל": "Vered Hagalil",
    "מושב לימן": "Moshav Liman",
    "גבעת אולגה": "Givat Olga",
    "סגולה": "Segula",
    "רמת הגולן": "Golan Heights",
    "יהוד": "Yehud",
    "בכניסה לקיבוץ משמר השרון": "Kibbutz Mishmar Hasharon",
    "מזכרת בתיה": "Mazkeret Batya",
    "בנימינה גבעת עדה": "Binyamina-Givat Ada",
    "קרית אונו": "Kiryat Ono",
    "מעלות תרשיחא": "Ma'alot-Tarshiha",
    "קרית ענבים": "Kiryat Anavim",
    "מכבים מודיעין רעות": "Modiin-Maccabim-Reut",
    "קרית חיים, חיפה": "Kiryat Haim, Haifa",
    "פרדס חנה-כרכור": "Pardes Hanna-Karkur",
    "דגניה ב'": "Degania Bet",
    "פרדס חנה": "Pardes Hanna",
    "בין צור יצחק לטייבה": "Between Tzur Yitzhak and Tayibe",
    "חיפה (שני־שישי, 18:00–22:30)": "Haifa",
    "פריס, 75012": "Paris",
    "-": None,
}

LETTERS = {
    "א": "a",
    "ב": "b",
    "ג": "g",
    "ד": "d",
    "ה": "h",
    "ו": "v",
    "ז": "z",
    "ח": "ch",
    "ט": "t",
    "י": "y",
    "כ": "k",
    "ך": "kh",
    "ל": "l",
    "מ": "m",
    "ם": "m",
    "נ": "n",
    "ן": "n",
    "ס": "s",
    "ע": "a",
    "פ": "p",
    "ף": "f",
    "צ": "tz",
    "ץ": "tz",
    "ק": "k",
    "ר": "r",
    "ש": "sh",
    "ת": "t",
    "׳": "'",
    "׳": "'",
    "״": '"',
    "'": "'",
    "־": "-",
    "–": "-",
    "—": "-",
}

SENT_MAP = {
    "positive": "positive",
    "warm": "positive",
    "mixed": "mixed",
    "panned": "panned",
    "sharp": "panned",
    "negative": "panned",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def record_key(src: str | None) -> str:
    if not src:
        return ""
    match = ID_RE.search(src)
    if match:
        return match.group(1).lower()
    return src.split("?")[0].rstrip("/")


def transliterate(text: str) -> str:
    """A readable Latin spelling. Known restaurant names bypass this.

    Without vowels marks, vav and yod are treated as vowels inside a word
    (ו → o, י → i) and as consonants at the start (v, y). A final he is dropped.
    """
    if text in KNOWN_TR:
        return KNOWN_TR[text]
    if not HEBREW.search(text):
        return text.strip()
    chars = list(NIQQUD.sub("", text))
    out: list[str] = []
    i = 0
    while i < len(chars):
        ch = chars[i]
        nxt = chars[i + 1] if i + 1 < len(chars) else ""
        prev = chars[i - 1] if i else ""
        prev_he = bool(HEBREW.match(prev)) if prev else False
        if ch == "ו" and nxt == "ו":
            out.append("v")
            i += 2
            continue
        if ch == "י" and nxt == "י":
            out.append("i")
            i += 2
            continue
        if ch == "ו":
            out.append("v" if not prev_he else "o")
            i += 1
            continue
        if ch == "י":
            out.append("y" if not prev_he else "i")
            i += 1
            continue
        if ch in LETTERS:
            out.append(LETTERS[ch])
        elif ch.isspace():
            out.append(" ")
        elif ch in "-&+/0123456789":
            out.append(ch)
        else:
            out.append(ch)
        i += 1
    words = []
    for word in "".join(out).split():
        clean = word.strip("'\"")
        if len(clean) > 3 and clean.endswith("h"):
            clean = clean[:-1]
        if not clean:
            continue
        words.append(clean[:1].upper() + clean[1:])
    return " ".join(words) or text


def english_loc(city: str | None, street: str | None = None) -> str | None:
    raw = (city or "").strip()
    blob = f"{street or ''} {raw}"
    if "רמת אביב" in blob:
        return "Ramat Aviv, Tel Aviv"
    if raw in CITY_EN:
        return CITY_EN[raw]
    if not raw:
        return None
    if HEBREW.search(raw):
        bare = re.sub(r"\s*\([^)]*\)", "", raw).strip(" ,.")
        mapped = CITY_EN.get(bare)
        if mapped:
            return mapped
        spelled = transliterate(bare)
        return spelled or None
    return raw


def city_group(loc: str | None) -> str:
    """Same rule as the prototype: any loc that names Tel Aviv is one city."""
    if not loc:
        return "Unspecified"
    if "Tel Aviv" in loc:
        return "Tel Aviv"
    return loc


def as_number(value) -> int | float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    else:
        text = str(value).strip().replace("₪", "").replace(",", "").replace(" ", "")
        if not text:
            return None
        try:
            number = float(text)
        except ValueError:
            return None
    if number != number:  # NaN
        return None
    if number.is_integer():
        return int(number)
    return round(number, 2)


def as_date(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if re.fullmatch(r"\d{4}", text) or re.fullmatch(r"\d{4}-\d{2}", text):
        return text
    match = re.match(r"(\d{4}-\d{2}-\d{2})", text)
    if match:
        return match.group(1)
    return None


def as_sent(value) -> str | None:
    if value is None or value == "":
        return None
    return SENT_MAP.get(str(value).strip().lower())


NO_UNIT = re.compile(
    r"unit price|no separate price|not exposed|not stated|forgot to charge|included in|comped|no number|0 שקל",
    re.I,
)


def mentioned_without_unit(note: str | None, evidence: str | None, price) -> bool:
    """The bottle is in the review, and the bill does not price one of them."""
    if price is not None:
        return False
    return bool(NO_UNIT.search(note or "") or NO_UNIT.search(evidence or ""))


def note_for(evidence: str | None, existing: str | None) -> str | None:
    if existing:
        return existing
    if evidence and "לא מסוגלים להגיש" in evidence:
        return "Restaurant could not serve a large sparkling water"
    if evidence and "מסתתר" in evidence:
        return "The bottle is hiding in the column; no shekel figure in the public lead"
    return None


def to_record(review: dict) -> dict:
    he = review.get("restaurant") or None
    tr = KNOWN_TR.get(he) if he else None
    if he and not tr:
        tr = transliterate(he)
    evidence = review.get("evidence") or None
    return {
        "he": he,
        "tr": tr,
        "loc": english_loc(review.get("city"), review.get("street")),
        "date": as_date(review.get("published")),
        "price": as_number(review.get("price_ils")),
        "tip": None,
        "note": note_for(evidence, None),
        "sent": as_sent(review.get("sentiment_label")),
        "src": review.get("url"),
        "evidence": evidence,
        "meta": {
            "id": review.get("id"),
            "title": review.get("title"),
            "author": review.get("author"),
            "city_he": review.get("city"),
            "street": review.get("street"),
            "body_status": review.get("body_status"),
            "mentions_moggaz": bool(review.get("mentions_moggaz")),
            "sentiment_score": review.get("sentiment_score"),
            "http_status": review.get("http_status"),
            "price_source": "public" if review.get("price_ils") is not None else None,
        },
    }


def blank_record() -> dict:
    return {
        "he": None,
        "tr": None,
        "loc": None,
        "date": None,
        "price": None,
        "tip": None,
        "note": None,
        "sent": None,
        "src": None,
        "evidence": None,
        "meta": {
            "id": None,
            "title": None,
            "author": None,
            "city_he": None,
            "street": None,
            "body_status": None,
            "mentions_moggaz": False,
            "sentiment_score": None,
            "http_status": None,
            "price_source": None,
        },
    }


def load_price_file(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("records", "reviews", "prices", "data"):
            rows = payload.get(key)
            if isinstance(rows, list):
                return rows
    raise SystemExit(f"{path} is not a list of records")


def _filled(row: dict, *keys):
    for key in keys:
        if key in row and row[key] not in (None, ""):
            return row[key]
    return None


def normalize_incoming(row: dict) -> dict:
    """Accept the prototype keys, plus the scraper's older names."""
    src = _filled(row, "src", "url")
    he = _filled(row, "he", "restaurant")
    loc = row["loc"] if "loc" in row and row["loc"] not in ("",) else row.get("city")
    if isinstance(loc, str) and HEBREW.search(loc):
        loc = english_loc(loc, None)
    elif loc in ("", "-"):
        loc = None
    evidence = _filled(row, "evidence")
    note = _filled(row, "note")
    return {
        "he": he,
        "tr": _filled(row, "tr"),
        "loc": loc,
        "date": as_date(_filled(row, "date", "published")),
        "price": as_number(row["price"]) if "price" in row else as_number(row.get("price_ils")) if "price_ils" in row else None,
        "price_given": "price" in row or "price_ils" in row,
        "tip": as_number(row["tip"]) if "tip" in row else None,
        "tip_given": "tip" in row,
        "note": note_for(evidence, note),
        "sent": as_sent(row.get("sent", row.get("sentiment", row.get("sentiment_label")))),
        "sent_given": any(key in row for key in ("sent", "sentiment", "sentiment_label")),
        "src": src,
        "evidence": evidence,
        "author": _filled(row, "author"),
    }


def merge(records: list[dict], incoming: list[dict]) -> dict:
    by_key: dict[str, dict] = {}
    for record in records:
        key = record_key(record.get("src"))
        if key:
            by_key[key] = record
    matched = 0
    appended = 0
    prices = 0
    for raw in incoming:
        item = normalize_incoming(raw)
        key = record_key(item.get("src"))
        if not key:
            continue
        target = by_key.get(key)
        if target is None:
            target = blank_record()
            target["src"] = item["src"]
            records.append(target)
            by_key[key] = target
            appended += 1
        else:
            matched += 1
        for field in ("he", "tr", "loc", "date", "evidence"):
            if item.get(field) not in (None, ""):
                target[field] = item[field]
        if item.get("note"):
            target["note"] = item["note"]
        elif item["price_given"] and item["price"] is not None:
            # A priced bottle was served. Drop a public-snippet note that said otherwise.
            old = target.get("note") or ""
            if "could not serve" in old or "hiding" in old:
                target["note"] = None
        if item["tip_given"] and item["tip"] is not None:
            target["tip"] = item["tip"]
        if item["sent_given"] and item["sent"] is not None:
            target["sent"] = item["sent"]
        if item.get("author"):
            target["meta"]["author"] = item["author"]
        if not target["meta"].get("id"):
            target["meta"]["id"] = key
        if item.get("evidence"):
            target["meta"]["mentions_moggaz"] = True
        # A verified number replaces an empty price. An explicit null does not
        # wipe a price already read, and it does not become a unit price.
        if item["price_given"] and item["price"] is not None:
            target["price"] = item["price"]
            target["meta"]["price_source"] = "subscriber"
            target["meta"]["price_status"] = "priced"
            target["meta"]["mentions_moggaz"] = True
            prices += 1
        elif mentioned_without_unit(item.get("note"), item.get("evidence"), target.get("price")):
            target["meta"]["price_status"] = "no_unit"
        if target.get("he") and not target.get("tr"):
            target["tr"] = transliterate(target["he"])
    return {"matched": matched, "appended": appended, "prices": prices}


def counts_of(records: list[dict], scraped: int | None = None) -> dict:
    years = [str(row["date"])[:4] for row in records if row.get("date")]
    return {
        "reviews": len(records),
        "scraped": scraped if scraped is not None else len(records),
        "mentions": sum(1 for row in records if row.get("evidence")),
        "priced": sum(1 for row in records if row.get("price") is not None),
        "mentioned_no_unit": sum(
            1
            for row in records
            if mentioned_without_unit(row.get("note"), row.get("evidence"), row.get("price"))
        ),
        "subscriber_prices": sum(
            1 for row in records if (row.get("meta") or {}).get("price_source") == "subscriber"
        ),
        "year_min": min(years) if years else None,
        "year_max": max(years) if years else None,
    }


def price_files() -> list[Path]:
    """The committed batch, then any later batch dropped in data/prices/."""
    files: list[Path] = []
    if PRICE_FILE.exists():
        files.append(PRICE_FILE)
    folder = DATA / "prices"
    if folder.is_dir():
        files.extend(sorted(path for path in folder.glob("*.json") if path.is_file()))
    return files


def write_records(records: list[dict], counts: dict | None = None) -> None:
    records.sort(key=lambda row: (row.get("date") or "", row.get("he") or "", record_key(row.get("src"))))
    payload = {
        "generated_at": now_iso(),
        "schema": list(CANONICAL),
        "counts": counts or counts_of(records),
        "records": records,
    }
    DATA.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    (DATA / "records.json").write_text(text, encoding="utf-8")
    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / "records.json").write_text(text, encoding="utf-8")
    with (DATA / "records.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(CANONICAL), extrasaction="ignore")
        writer.writeheader()
        for row in records:
            writer.writerow(row)


def build(reviews: list[dict] | None = None) -> dict:
    if reviews is None:
        payload = json.loads((DATA / "reviews.json").read_text(encoding="utf-8"))
        reviews = payload["reviews"]
    scraped = len(reviews)
    records = [to_record(review) for review in reviews]
    files = price_files()
    incoming: list[dict] = []
    for path in files:
        incoming.extend(load_price_file(path))
    report = {"matched": 0, "appended": 0, "prices": 0, "price_files": [path.name for path in files]}
    if incoming:
        report.update(merge(records, incoming))
        report["price_files"] = [path.name for path in files]
    # counts_of needs the crawl size, which write_records does not know.
    payload_counts = counts_of(records, scraped)
    write_records(records, payload_counts)
    report["records"] = len(records)
    report["scraped"] = scraped
    report["priced"] = payload_counts["priced"]
    report["mentioned_no_unit"] = payload_counts["mentioned_no_unit"]
    return report


def publish_records(reviews: list[dict]) -> dict:
    """Called at the end of a scrape so the page file stays in this shape."""
    return build(reviews)


def self_test() -> None:
    assert city_group("Ramat Aviv, Tel Aviv") == "Tel Aviv"
    assert city_group("Tel Aviv") == "Tel Aviv"
    assert city_group("Haifa") == "Haifa"
    assert city_group(None) == "Unspecified"
    assert english_loc("תל אביב") == "Tel Aviv"
    assert english_loc("רמת אביב") == "Ramat Aviv, Tel Aviv"
    assert english_loc("תל אביב", "רמת אביב") == "Ramat Aviv, Tel Aviv"
    assert transliterate("גאיג'ין") == "Gaijin"
    assert as_sent("warm") == "positive"
    assert as_sent("sharp") == "panned"
    assert as_number("₪28") == 28
    assert as_date("2015-10-15T00:00:00Z") == "2015-10-15"
    review = {
        "id": "abc",
        "url": "https://www.haaretz.co.il/food/restaurants-reviews/2024-09-19/ty-article/00000192-0490-df16-afbe-6cf40a210000",
        "restaurant": "גאיג'ין",
        "published": "2024-09-19",
        "city": "תל אביב",
        "street": "לילינבלום 29",
        "sentiment_label": "sharp",
        "price_ils": None,
        "evidence": 'ב"גאיג\'ין" לא מסוגלים להגיש מוגז גדול',
        "body_status": "paywalled",
        "mentions_moggaz": True,
    }
    record = to_record(review)
    assert record["he"] == "גאיג'ין"
    assert record["tr"] == "Gaijin"
    assert record["loc"] == "Tel Aviv"
    assert record["sent"] == "panned"
    assert record["price"] is None
    assert "could not serve" in (record["note"] or "")
    assert "price_source" in record["meta"]
    other = blank_record()
    other["src"] = review["url"]
    other["price"] = 18
    other["meta"]["price_source"] = "public"
    report = merge(
        [other],
        [
            {
                "he": "גאיג'ין",
                "tr": "Gaijin",
                "loc": "Tel Aviv",
                "date": "2024-09-19",
                "price": 32,
                "tip": 48,
                "note": None,
                "sent": "panned",
                "src": review["url"].replace("/ty-article/", "/ty-article/.highlight/"),
                "evidence": "מוגז גדול 32 שקל",
            }
        ],
    )
    assert report["matched"] == 1
    assert report["prices"] == 1
    assert other["price"] == 32
    assert other["tip"] == 48
    assert other["meta"]["price_source"] == "subscriber"
    stale = to_record(review)
    merge([stale], [{"src": review["url"], "price": 28, "evidence": "מוגז גדול 28 שקל", "note": None}])
    assert stale["price"] == 28
    assert stale["note"] is None
    # A null in the subscriber file must not erase a price.
    kept = blank_record()
    kept["src"] = "https://example.test/0000017f-dc8e-df62-a9ff-dcdfdcde0000"
    kept["price"] = 21
    merge([kept], [{"src": kept["src"], "price": None}])
    assert kept["price"] == 21
    # Two rows for one article: the later price wins. A following null does not.
    twice = blank_record()
    twice["src"] = kept["src"]
    merge(
        [twice],
        [
            {"src": kept["src"], "price": 21, "he": "פעם"},
            {"src": kept["src"].replace("ty-article", "ty-article/.highlight"), "price": 30, "tr": "Pa'am"},
            {"src": kept["src"], "price": None, "note": "unit price not stated"},
        ],
    )
    assert twice["price"] == 30
    assert twice["tr"] == "Pa'am"
    assert twice["meta"]["price_status"] == "priced"
    bare = blank_record()
    bare["src"] = "https://www.haaretz.co.il/food/restaurants-reviews/2026-03-26/ty-article/0000019d-240f-d868-a1bd-7eefd1570000"
    merge(
        [bare],
        [
            {
                "src": bare["src"],
                "he": "בואו",
                "price": None,
                "note": "Bill lists two bottles for 52; unit price not stated",
                "evidence": "מוגז גדול (X2) 52 שקל",
                "author": "שגיא כהן",
            }
        ],
    )
    assert bare["price"] is None
    assert bare["meta"]["price_status"] == "no_unit"
    assert bare["meta"]["author"] == "שגיא כהן"
    assert counts_of([bare, twice], scraped=1)["mentioned_no_unit"] == 1
    print("import self-test ok")


def main() -> None:
    if "--self-test" in sys.argv:
        self_test()
        return
    report = build()
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
