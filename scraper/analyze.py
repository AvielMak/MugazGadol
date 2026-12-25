#!/usr/bin/env python3
"""Yearly prices, a linear trend, and a CPI comparison for the מוגז גדול index.

Israeli CPI is the Central Bureau of Statistics series 120010,
"מדד המחירים לצרכן - כללי", taken from the public CBS price API.
Month-to-month percent changes are chained and rebased so the average of
2010 equals 100. A review's real price is the nominal shekel price times
CPI(base) / CPI(month). The base is the latest calendar year with a full
12 months in the series.
"""

from __future__ import annotations

import json
import math
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CPI_URL = "https://api.cbs.gov.il/index/data/price"
SERIES_ID = 120010
SERIES_NAME = "מדד המחירים לצרכן - כללי"

MONTHS = {
    "ינואר": 1,
    "פברואר": 2,
    "מרץ": 3,
    "מרס": 3,
    "אפריל": 4,
    "מאי": 5,
    "יוני": 6,
    "יולי": 7,
    "אוגוסט": 8,
    "ספטמבר": 9,
    "אוקטובר": 10,
    "נובמבר": 11,
    "דצמבר": 12,
}


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def fetch_cpi() -> list[dict]:
    """Download the general CPI in year chunks. The API is public and small."""
    cache = DATA / "cpi_cbs_raw.json"
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    from curl_cffi import requests

    rows: list[dict] = []
    session = requests.Session(impersonate="chrome131")
    this_year = datetime.now(timezone.utc).year
    for year in range(2000, this_year + 1):
        response = session.get(
            CPI_URL,
            params={
                "id": SERIES_ID,
                "format": "json",
                "download": "false",
                "startPeriod": f"01-{year}",
                "endPeriod": f"12-{year}",
            },
            timeout=40,
        )
        response.raise_for_status()
        payload = response.json()
        for entry in payload.get("month", []):
            for point in entry.get("date", []):
                month = point.get("month")
                if not isinstance(month, int):
                    month = MONTHS.get(str(point.get("monthDesc") or "").strip())
                if not month:
                    continue
                rows.append(
                    {
                        "year": int(point["year"]),
                        "month": int(month),
                        "percent": point.get("percent"),
                        "percent_year": point.get("percentYear"),
                        "base_desc": (point.get("currBase") or {}).get("baseDesc"),
                        "base_value": (point.get("currBase") or {}).get("value"),
                    }
                )
        time.sleep(0.25)
    rows.sort(key=lambda row: (row["year"], row["month"]))
    # drop duplicate months, keep the last copy
    dedup: dict[tuple[int, int], dict] = {}
    for row in rows:
        dedup[(row["year"], row["month"])] = row
    rows = [dedup[key] for key in sorted(dedup)]
    cache.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    return rows


def chain_index(rows: list[dict]) -> dict[str, float]:
    """Chain month-over-month percent changes, then rebase so 2010 averages 100."""
    if not rows:
        return {}
    index = 100.0
    levels: dict[str, float] = {}
    first = True
    for row in rows:
        key = f"{row['year']:04d}-{row['month']:02d}"
        percent = row.get("percent")
        if first or percent is None:
            levels[key] = index
            first = False
            continue
        index *= 1 + float(percent) / 100
        levels[key] = index
    base_keys = [key for key in levels if key.startswith("2010-")]
    if len(base_keys) >= 6:
        mean_2010 = statistics.fmean(levels[key] for key in base_keys)
        levels = {key: value * 100 / mean_2010 for key, value in levels.items()}
    return levels


# Same critical values the page uses, so the chart and this file agree.
T95 = [
    0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
    2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045,
    2.042,
]


def t_crit_95(df: int) -> float:
    if df < 1:
        return 12.706
    if df <= 30:
        return T95[df]
    return 1.96


def log_gamma(z: float) -> float:
    c = [
        0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
        12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
    ]
    if z < 0.5:
        return math.log(math.pi / math.sin(math.pi * z)) - log_gamma(1 - z)
    z -= 1
    x = c[0]
    for i in range(1, 9):
        x += c[i] / (z + i)
    t = z + 7.5
    return 0.5 * math.log(2 * math.pi) + (z + 0.5) * math.log(t) - t + math.log(x)


def beta_cf(a: float, b: float, x: float) -> float:
    max_it = 200
    eps = 3e-14
    fpmin = 1e-300
    qab = a + b
    qap = a + 1
    qam = a - 1
    c = 1.0
    d = 1 - (qab * x) / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1 / d
    h = d
    for m in range(1, max_it + 1):
        m2 = 2 * m
        aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
        d = 1 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1 / d
        h *= d * c
        aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
        d = 1 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1 / d
        delta = d * c
        h *= delta
        if abs(delta - 1) < eps:
            break
    return h


def regularized_beta(a: float, b: float, x: float) -> float:
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    bt = math.exp(log_gamma(a + b) - log_gamma(a) - log_gamma(b) + a * math.log(x) + b * math.log(1 - x))
    if x < (a + 1) / (a + b + 2):
        return (bt * beta_cf(a, b, x)) / a
    return 1 - (bt * beta_cf(b, a, 1 - x)) / b


def t_two_tail(t_stat: float, df: int) -> float:
    if df <= 0 or not math.isfinite(t_stat):
        return 1.0
    return regularized_beta(df / 2, 0.5, df / (df + t_stat * t_stat))


def fit(points: list[tuple[float, float]]) -> dict | None:
    """Ordinary least squares, the same arithmetic the page runs."""
    n = len(points)
    if n < 3:
        return None
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    x_mean = statistics.fmean(xs)
    y_mean = statistics.fmean(ys)
    ssx = sum((x - x_mean) ** 2 for x in xs)
    sxy = sum((x - x_mean) * (y - y_mean) for x, y in points)
    syy = sum((y - y_mean) ** 2 for y in ys)
    if ssx <= 0 or syy <= 0:
        return None
    slope = sxy / ssx
    df = n - 2
    residual = math.sqrt(max(0.0, (syy - slope * sxy) / df))
    se_slope = residual / math.sqrt(ssx)
    t_stat = 0.0 if se_slope == 0 else slope / se_slope
    return {
        "n": n,
        "slope_ils_per_year": slope,
        "intercept": y_mean - slope * x_mean,
        "r": math.sqrt((sxy * sxy) / (ssx * syy)) * (1 if sxy >= 0 else -1),
        "r_squared": (sxy * sxy) / (ssx * syy),
        "p_value": t_two_tail(abs(t_stat), df),
        "slope_stderr": se_slope,
        "residual_se": residual,
        "t_crit_95": t_crit_95(df),
        "x_mean": x_mean,
        "ssx": ssx,
        "x_min": min(xs),
        "x_max": max(xs),
    }


def theil_sen(points: list[tuple[float, float]]) -> dict | None:
    """Median of pairwise slopes. One wild bill barely moves it."""
    n = len(points)
    if n < 3:
        return None
    slopes: list[float] = []
    for i in range(n):
        x1, y1 = points[i]
        for j in range(i + 1, n):
            dx = points[j][0] - x1
            if abs(dx) < 1e-9:
                continue
            slopes.append((points[j][1] - y1) / dx)
    if not slopes:
        return None
    slope = statistics.median(slopes)
    intercept = statistics.median(y - slope * x for x, y in points)
    return {"n": n, "slope_ils_per_year": slope, "intercept": intercept}


def outliers(points: list[tuple[float, float]], model: dict | None, rows: list[dict]) -> list[dict]:
    if not model or model.get("residual_se") in (None, 0):
        return []
    limit = 2.5 * model["residual_se"]
    flagged = []
    for (x, y), row in zip(points, rows):
        resid = y - (model["intercept"] + model["slope_ils_per_year"] * x)
        if abs(resid) <= limit:
            continue
        flagged.append(
            {
                "restaurant": row.get("he"),
                "tr": row.get("tr"),
                "date": row.get("date"),
                "loc": row.get("loc"),
                "price": row.get("price"),
                "residual": round(resid, 2),
            }
        )
    flagged.sort(key=lambda item: abs(item["residual"]), reverse=True)
    return flagged


def prediction_band(model: dict, x0: float) -> dict | None:
    if not model or model.get("residual_se") is None or model["n"] < 3:
        return None
    s_err = model["residual_se"]
    n = model["n"]
    ssx = model["ssx"] or 1
    mean_se = s_err * math.sqrt(1 / n + (x0 - model["x_mean"]) ** 2 / ssx)
    pred_se = s_err * math.sqrt(1 + 1 / n + (x0 - model["x_mean"]) ** 2 / ssx)
    t_crit = model["t_crit_95"]
    yhat = model["intercept"] + model["slope_ils_per_year"] * x0
    return {
        "x": round(x0, 3),
        "yhat": round(yhat, 2),
        "mean_low": round(yhat - t_crit * mean_se, 2),
        "mean_high": round(yhat + t_crit * mean_se, 2),
        "pred_low": round(yhat - t_crit * pred_se, 2),
        "pred_high": round(yhat + t_crit * pred_se, 2),
    }


def fractional_year(iso_date: str) -> float | None:
    """Year-only sits at mid-year, month-only at mid-month, a full date at its fraction."""
    parts = [part for part in str(iso_date).split("-") if part]
    try:
        year = int(parts[0])
    except (ValueError, IndexError):
        return None
    if len(parts) == 1:
        return year + 0.5
    try:
        month = int(parts[1])
    except ValueError:
        return None
    if len(parts) == 2:
        return year + (month - 1 + 0.5) / 12
    try:
        day = int(parts[2][:2])
    except ValueError:
        return None
    start = datetime(year, 1, 1, tzinfo=timezone.utc)
    end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
    stamp = datetime(year, month, day, tzinfo=timezone.utc)
    return year + (stamp - start).total_seconds() / (end - start).total_seconds()


def yearly(rows: list[dict], key: str) -> list[dict]:
    buckets: dict[int, list[float]] = {}
    for row in rows:
        if row.get(key) is None or not row.get("date"):
            continue
        year = int(str(row["date"])[:4])
        buckets.setdefault(year, []).append(float(row[key]))
    output = []
    for year in sorted(buckets):
        values = buckets[year]
        output.append(
            {
                "year": year,
                "n": len(values),
                "mean": round(statistics.fmean(values), 2),
                "median": round(statistics.median(values), 2),
                "min": round(min(values), 2),
                "max": round(max(values), 2),
            }
        )
    return output


def main() -> None:
    payload = json.loads((DATA / "records.json").read_text(encoding="utf-8"))
    reviews = payload["records"]
    cpi_rows = fetch_cpi()
    levels = chain_index(cpi_rows)
    full_years: dict[int, list[float]] = {}
    for key, value in levels.items():
        year = int(key[:4])
        full_years.setdefault(year, []).append(value)
    annual = {
        year: statistics.fmean(values)
        for year, values in full_years.items()
        if len(values) >= 12
    }
    base_year = max(annual) if annual else None
    base_level = annual[base_year] if base_year else None

    priced = []
    for row in reviews:
        if row.get("price") is None or not row.get("date"):
            continue
        month_key = str(row["date"])[:7]
        if len(month_key) == 4:
            month_key = month_key + "-07"
        level = levels.get(month_key)
        if level is None:
            prior = [key for key in levels if key <= month_key]
            level = levels[max(prior)] if prior else None
        real = None
        if level and base_level:
            real = round(float(row["price"]) * base_level / level, 2)
        enriched = dict(row)
        enriched["cpi_index_2010"] = round(level, 2) if level else None
        enriched["price_real"] = real
        priced.append(enriched)

    nominal_points = []
    real_points = []
    for row in priced:
        x = fractional_year(row["date"])
        if x is None:
            continue
        nominal_points.append((x, float(row["price"])))
        if row.get("price_real") is not None:
            real_points.append((x, float(row["price_real"])))

    nominal_fit = fit(nominal_points)
    real_fit = fit(real_points)
    nominal_robust = theil_sen(nominal_points)
    real_robust = theil_sen(real_points)
    nominal_outliers = outliers(nominal_points, nominal_fit, [row for row in priced if fractional_year(row["date"]) is not None])
    target = 2027.0
    nominal_2027 = prediction_band(nominal_fit, target) if nominal_fit else None
    real_2027 = prediction_band(real_fit, target) if real_fit else None

    def extreme(which: str) -> dict | None:
        pool = [row for row in priced if row.get("price") is not None]
        if not pool:
            return None
        row = min(pool, key=lambda item: item["price"]) if which == "min" else max(
            pool, key=lambda item: item["price"]
        )
        return {
            "price_ils": row["price"],
            "restaurant": row.get("he"),
            "published": row.get("date"),
            "city": row.get("loc"),
            "url": row.get("src"),
            "title": (row.get("meta") or {}).get("title"),
        }

    dated = [row for row in priced if row.get("date")]
    latest = max(dated, key=lambda row: row["date"]) if dated else None

    by_year_counts: dict[str, int] = {}
    for row in reviews:
        if row.get("date"):
            year = str(row["date"])[:4]
            by_year_counts[year] = by_year_counts.get(year, 0) + 1

    from import_prices import city_group

    cities: dict[str, int] = {}
    for row in reviews:
        city = city_group(row.get("loc"))
        cities[city] = cities.get(city, 0) + 1
    city_rows = [
        {"city": city, "n": count}
        for city, count in sorted(cities.items(), key=lambda item: (-item[1], item[0]))
    ]

    sentiment = {"positive": 0, "mixed": 0, "panned": 0, "unscored": 0}
    for row in reviews:
        label = row.get("sent")
        if label in sentiment:
            sentiment[label] += 1
        else:
            sentiment["unscored"] += 1

    analysis = {
        "generated_at": now_iso(),
        "counts": payload.get("counts"),
        "cpi": {
            "source": "Central Bureau of Statistics (הלשכה המרכזית לסטטיסטיקה)",
            "series_id": SERIES_ID,
            "series_name": SERIES_NAME,
            "api": f"{CPI_URL}?id={SERIES_ID}&format=json",
            "method": (
                "Month-over-month percent changes are chained from January 2000 "
                "and rebased so the mean of calendar 2010 is 100."
            ),
            "base_year": base_year,
            "base_level_2010eq100": round(base_level, 2) if base_level else None,
            "annual_index_2010eq100": {str(year): round(value, 2) for year, value in sorted(annual.items())},
            "monthly_index_2010eq100": {key: round(value, 4) for key, value in sorted(levels.items())},
        },
        "prices": [
            {
                "id": (row.get("meta") or {}).get("id"),
                "published": row["date"],
                "year_fraction": round(fractional_year(row["date"]) or 0, 4),
                "price_ils": row["price"],
                "price_real": row.get("price_real"),
                "cpi_index_2010": row.get("cpi_index_2010"),
                "restaurant": row.get("he"),
                "city": row.get("loc"),
                "url": row.get("src"),
                "evidence": row.get("evidence"),
                "author": (row.get("meta") or {}).get("author"),
            }
            for row in priced
        ],
        "yearly_nominal": yearly(priced, "price"),
        "yearly_real": yearly(priced, "price_real"),
        "reviews_per_year": [
            {"year": int(year), "n": by_year_counts[year]} for year in sorted(by_year_counts)
        ],
        "nominal_trend": nominal_fit,
        "real_trend": real_fit,
        "nominal_theil_sen": nominal_robust,
        "real_theil_sen": real_robust,
        "nominal_outliers": nominal_outliers,
        "nominal_2027": nominal_2027,
        "real_2027": real_2027,
        "cheapest": extreme("min"),
        "dearest": extreme("max"),
        "latest": (
            {
                "price_ils": latest["price"],
                "price_real": latest.get("price_real"),
                "restaurant": latest.get("he"),
                "published": latest.get("date"),
                "city": latest.get("loc"),
                "url": latest.get("src"),
                "title": (latest.get("meta") or {}).get("title"),
                "evidence": latest.get("evidence"),
            }
            if latest
            else None
        ),
        "cities": city_rows,
        "sentiment": sentiment,
    }
    text = json.dumps(analysis, ensure_ascii=False, indent=2)
    (DATA / "analysis.json").write_text(text, encoding="utf-8")
    public = ROOT / "web" / "public" / "data"
    public.mkdir(parents=True, exist_ok=True)
    (public / "analysis.json").write_text(text, encoding="utf-8")
    # keep the site copy of the reviews in step with analysis
    records_path = DATA / "records.json"
    (public / "records.json").write_text(records_path.read_text(encoding="utf-8"), encoding="utf-8")
    print(
        json.dumps(
            {
                "priced": len(priced),
                "nominal": nominal_fit,
                "real": real_fit,
                "nominal_theil_sen": nominal_robust,
                "real_theil_sen": real_robust,
                "outliers": nominal_outliers,
                "nominal_2027": nominal_2027,
                "latest": analysis["latest"],
                "cheapest": analysis["cheapest"],
                "dearest": analysis["dearest"],
                "base_year": base_year,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
