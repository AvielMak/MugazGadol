# The מוגז גדול Index

How much Haaretz restaurant reviews say a large sparkling water costs, and how that price moves over the years. The page is a static data essay. The numbers come only from text an anonymous visitor can read.

## How to open

The page entry point is `web/index.html`. Double-clicking that file does not work. The script is TypeScript that a browser will not run on its own. From the repo root:

```bash
cd web && npm install && npm run dev
```

Then open http://127.0.0.1:47221.

## What the archive shows

The crawl listed 1,300 reviews, 2005 to 2026. One review it had not listed, Lila on 3 December 2026, is included, so the archive is 1,301 rows. The verified bottles are a subscriber reading of a search for שגיא כהן מוגז גדול: 354 reviews, 348 with a price for one bottle, 2012 to 2026. The second batch is the full set and replaces the first. 2013 has no price. Four reviews from that year were opened, and the bottle's price is not in them.

| | |
| --- | --- |
| Reviews in the crawl | 1,300 |
| Rows in the archive | 1,301 |
| Reviews in the index | 355 |
| Verified price for one bottle | 348 |
| Price range | ₪15 to ₪45 |
| Years with a verified price | 2012, then 2014 to 2026 |
| Mentioned, no usable unit price | 6 |
| Mean / median, written price | ₪26.19 / ₪26 |
| Ordinary least squares, written | ₪0.17 a year (r² 0.03, p 0.0009, n 348) |
| Theil–Sen, written | ₪0.12 a year |
| Yearly-median slope, written | ₪0.30 a year |
| 2027 forecast, written price | ₪27.2 (95% interval ₪20.1–₪34.4) |
| Ordinary least squares, 2025 shekels | −₪0.30 a year (r² 0.07, p < 0.001) |
| Theil–Sen, 2025 shekels | −₪0.30 a year |
| Cheapest | ₪15, Transylvania, 10 Oct 2019, city not stated |
| Dearest | ₪45, La Régence at the King David, Jerusalem, 7 Apr 2016 |
| Latest | ₪24, Lila, Tel Aviv, 3 Dec 2026 |

Written-price median and mean by year: 2012 ₪21 / ₪20.67 (n 3), 2014 ₪25.71 / ₪25.64 (n 24), 2015 ₪26 / ₪25.78 (n 23), 2016 ₪24.5 / ₪25.75 (n 28), 2017 ₪26 / ₪25.14 (n 22), 2018 ₪24 / ₪25.48 (n 27), 2019 ₪27 / ₪26.80 (n 30), 2020 ₪25 / ₪25.57 (n 14), 2021 ₪28 / ₪26.62 (n 29), 2022 ₪26 / ₪26.15 (n 26), 2023 ₪26 / ₪25.77 (n 30), 2024 ₪26 / ₪26.17 (n 36), 2025 ₪28 / ₪27.52 (n 23), 2026 ₪28 / ₪27.88 (n 33). 2020's fifteenth review names the bottle and no number.

The written price creeps up. The fit is real and small: a year explains about 3% of the variation. Theil–Sen, which barely notices one wild bill, says ₪0.12. The medians of each year rise a bit faster, ₪0.30, because 2012 is thin and low. In 2025 shekels the bottle gets cheaper, about ₪0.30 a year, and Theil–Sen agrees. Inflation outran the menu.

Bills far off the line: La Régence at ₪45 in 2016, Ketzir at ₪44 in 2025, Don Camillo at ₪40 in 2018, and Transylvania at ₪15 in 2019. Six reviews mention the bottle without a usable unit price. Two of those, Pigam and Tarza, print 0 with an asterisk and are treated as comped, not as ₪0. Wine House forgot to charge it, OCD included it in the tasting menu, Bo'u wrote two bottles for ₪52, and Pronto's line has no number. 52 is not split.

Tone is an approximate reading of the headline and subtitle, not a verdict the critic wrote down. That is especially true for 2014 to 2016. The reading left 34 cities blank. Where the public listing had already named a city, that name is kept, and 13 priced reviews still have none. The search was not repeated for other wordings, and a "soda x2" line that never says large was left out. 2012 has only three prices.

Israeli CPI is Central Bureau of Statistics series 120010, מדד המחירים לצרכן - כללי, chained from the [public price API](https://api.cbs.gov.il/index/data/price?id=120010&format=json) and rebased so 2010 averages 100. Real prices are in 2025 shekels. A review after the latest published month (October 2026) uses that month.

## Run the page

```bash
cd web
npm install
npm run dev
```

The dev server listens on port 47221. The essay reads `web/public/data/records.json`. Chart, city bars, verdicts, and the ledger use only the record fields `he`, `tr`, `loc`, `date`, `price`, `tip`, `note`, `sent`, `src`, and `evidence`. Any loc that contains “Tel Aviv” counts as Tel Aviv. `analysis.json` supplies the CPI table for the constant-shekel toggle and nothing else.

## Refresh the dataset

The crawler uses a browser TLS fingerprint because Haaretz answers 403 to generic HTTP clients. It does not log in and it does not step around the paywall. A price is recorded only when the anonymous page source pairs a large sparkling water with a shekel amount (`28 שקל`, `₪28`, `28 ש״ח`, and the close forms). Phrases caught include מוגז גדול, בקבוק מוגז גדול, מים מוגזים גדולים, and סודה גדולה. The word מוגזם (excessive) is ignored.

Raw HTML is gzipped under `data/cache/` (gitignored) so a rerun does not refetch.

```bash
pip install -r scraper/requirements.txt
python3 scraper/scrape.py          # crawl, then write data/reviews.json and rebuild records
python3 scraper/scrape.py --reparse  # rebuild the dataset from the cache
python3 scraper/import_prices.py   # merge subscriber prices into the crawl
python3 scraper/analyze.py         # yearly stats, trend, CPI, 2027 band
```

`scrape.py --self-test` checks the price patterns. `import_prices.py --self-test` checks the merge. Both writers already copy JSON into `web/public/data/`.

The page dataset is `data/records.json` (and `data/records.csv`, canonical columns only). Extra scrape facts — author, Hebrew city, body status, HTTP status — live under `meta` and are not used by the chart, the map, the tone bars, or the ledger.

`import_prices.py` always starts from the crawl, then merges `data/haaretz-water-prices.json` and every `data/prices/*.json` in name order. The file in `data/prices/` is the full subscriber set and supersedes the first batch: the same article takes the later non-null price. Running it again is safe. Another file dropped in `data/prices/` merges the same way. Match is the article id inside `src`, so a highlight URL and the canonical URL are the same review. An explicit null does not wipe a price, and it does not become a unit price when the note says the bill never priced one bottle, printed 0 with an asterisk, or captured no number. A verified price also clears a public-snippet note that claimed the bottle was never served.

## Design

The page follows Google's `gemini-frontend-design` skill, installed from `google-gemini/demolab` into `.agents/skills/gemini-frontend-design`. One typeface (Rubik, with tabular figures), a glass-and-aqua palette, a full-bleed hero, and no eyebrow labels. The other skill in that repo, `deep-research`, is a multi-agent research workflow and is not part of this build.

## GitHub Pages

Pushing to `main` deploys the site via GitHub Actions once Pages is set to **GitHub Actions** in repository Settings → Pages. The published URL is https://avielmak.github.io/MugazGadol/.
