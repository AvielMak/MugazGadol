type Sent = "positive" | "mixed" | "panned" | null;

/** Prototype DATA row. Chart, map, verdicts, and ledger read only these fields. */
type WaterRecord = {
  he: string | null;
  tr: string | null;
  loc: string | null;
  date: string | null;
  price: number | null;
  tip?: number | null;
  note: string | null;
  sent: Sent;
  src: string | null;
  evidence: string | null;
};

type Dataset = {
  generated_at: string;
  counts: {
    reviews: number;
    scraped?: number;
    mentions: number;
    priced: number;
    mentioned_no_unit?: number;
    subscriber_prices?: number;
    year_min: string | null;
    year_max: string | null;
  };
  records: WaterRecord[];
};

type Trend = {
  n: number;
  slope_ils_per_year: number;
  intercept: number;
  r_squared: number;
  p_value: number;
  residual_se: number | null;
  t_crit_95: number | null;
  x_mean: number;
  ssx: number;
  x_min: number;
  x_max: number;
};

type Analysis = {
  cpi: {
    base_year: number | null;
    annual_index_2010eq100: Record<string, number>;
    monthly_index_2010eq100?: Record<string, number>;
    series_id?: number;
    series_name?: string;
    api?: string;
  };
};

type SeriesKey = "nominal" | "real";
type FilterKey = "water" | "all" | "priced" | "mention" | "missing";
type SortKey = "date" | "he" | "loc" | "price" | "sent";

const state: {
  series: SeriesKey;
  filter: FilterKey;
  query: string;
  sort: SortKey;
  dir: 1 | -1;
  page: number;
} = {
  series: "nominal",
  filter: "water",
  query: "",
  sort: "date",
  dir: -1,
  page: 1,
};

let dataset: Dataset | null = null;
let analysis: Analysis | null = null;

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function esc(value: string | null | undefined): string {
  return (value ?? "").replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[ch] ?? ch;
  });
}

function shekel(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `₪${text}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Undated";
  const parts = iso.split("-").map(Number);
  if (parts.length === 1 && parts[0]) return String(parts[0]);
  if (parts.length === 2 && parts[0] && parts[1]) {
    return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(
      new Date(parts[0], parts[1] - 1, 1),
    );
  }
  const [year, month, day] = parts;
  if (!year || !month || !day) return iso;
  return dateFmt.format(new Date(year, month - 1, day));
}

/** Prototype date rule: year-only sits at mid-year, month-only at mid-month. */
function decYear(iso: string | null): number | null {
  if (!iso) return null;
  const parts = iso.split("-").map(Number);
  const year = parts[0];
  if (!year) return null;
  if (parts.length === 1) return year + 0.5;
  const month = parts[1];
  if (!month) return null;
  if (parts.length === 2) return year + (month - 1 + 0.5) / 12;
  const day = parts[2];
  if (!day) return null;
  const stamp = Date.UTC(year, month - 1, day);
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return year + (stamp - start) / (end - start);
}

/** Any loc that names Tel Aviv is one city, as in the prototype. */
function cityOf(loc: string | null): string {
  if (!loc) return "Unspecified";
  if (loc.includes("Tel Aviv")) return "Tel Aviv";
  return loc;
}

function pText(p: number): string {
  if (p < 0.001) return "p < 0.001";
  return `p ${p.toFixed(3)}`;
}

function placeName(row: WaterRecord): string {
  return row.he || row.tr || "Untitled review";
}

function shekelFixed(value: number, digits: number): string {
  const sign = value < 0 ? "−" : "";
  return `${sign}₪${Math.abs(value).toFixed(digits)}`;
}

function unserved(row: WaterRecord): boolean {
  if (row.price != null) return false;
  return /could not serve|never served/i.test(row.note ?? "") || /לא מסוגלים להגיש/.test(row.evidence ?? "");
}

/** The review names the bottle and does not price a single one. */
function noUnit(row: WaterRecord): boolean {
  if (row.price != null) return false;
  return /unit price|no separate price|not exposed|not stated|forgot to charge|included in|comped|no number|0 שקל/i.test(
    `${row.note ?? ""} ${row.evidence ?? ""}`,
  );
}

function comped(row: WaterRecord): boolean {
  if (row.price != null) return false;
  return /comped|0 שקל/i.test(`${row.note ?? ""} ${row.evidence ?? ""}`);
}

function inIndex(row: WaterRecord): boolean {
  return row.price != null || noUnit(row) || Boolean(row.evidence);
}

function verdictWord(label: Sent): string {
  return label ?? "unknown";
}

function waterWord(row: WaterRecord): string {
  if (row.price != null) return shekel(row.price);
  if (unserved(row)) return "none served";
  if (comped(row)) return "comped";
  if (noUnit(row)) return "no unit price";
  if (row.evidence) return "paywalled";
  return "no price";
}

function cpiLevel(date: string | null): number | null {
  if (!date) return null;
  const monthly = analysis?.cpi.monthly_index_2010eq100;
  const annual = analysis?.cpi.annual_index_2010eq100;
  if (monthly) {
    const month = date.slice(0, 7);
    if (monthly[month] != null) return monthly[month];
    const prior = Object.keys(monthly)
      .filter((key) => key <= month)
      .sort();
    const last = prior[prior.length - 1];
    if (last && monthly[last] != null) return monthly[last];
  }
  const year = date.slice(0, 4);
  return annual?.[year] ?? null;
}

function realShekels(price: number, date: string | null): number | null {
  const annual = analysis?.cpi.annual_index_2010eq100;
  const baseYear = analysis?.cpi.base_year;
  if (!annual || !baseYear) return null;
  const level = cpiLevel(date);
  const base = annual[String(baseYear)];
  if (!level || !base) return null;
  return (price * base) / level;
}

function trendSentence(trend: Trend | null, kind: "written" | "real"): string {
  if (!trend) {
    return "Fewer than three public prices, so there is no line to fit.";
  }
  const direction = trend.slope_ils_per_year >= 0 ? "rises" : "falls";
  const noun = kind === "written" ? "The written price" : "The same bottles, in constant shekels,";
  return `${noun} ${direction} about ${shekel(Math.abs(trend.slope_ils_per_year))} a year (r² ${trend.r_squared.toFixed(2)}, ${pText(trend.p_value)}, n ${trend.n}).`;
}

function figure(value: string, label: string, sub?: string): string {
  const note = sub ? `<span class="sub">${esc(sub)}</span>` : "";
  return `<p><span class="tone-num num">${esc(value)}</span><span class="k">${esc(label)}</span>${note}</p>`;
}

function pricedRows(): WaterRecord[] {
  return (dataset?.records ?? []).filter((row) => row.price != null && decYear(row.date) != null);
}

function renderLede(): void {
  if (!dataset) return;
  const note = document.querySelector("#lede-note");
  if (!note) return;
  const counts = dataset.counts;
  const span = `${counts.reviews.toLocaleString("en-GB")} reviews, ${counts.year_min} to ${counts.year_max}.`;
  const priced = pricedRows();
  if (!priced.length) {
    const leads = counts.mentions === 1 ? "One public lead says" : `${counts.mentions} public leads say`;
    note.textContent = `The number is not in the public text. ${span} ${leads} the words, and none of them states a price.`;
    return;
  }
  const latest = [...priced].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
  const cheap = [...priced].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  const dear = [...priced].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0];
  const years = priced.map((row) => row.date?.slice(0, 4)).filter((year): year is string => Boolean(year)).sort();
  const window = years.length ? `, ${years[0]} to ${years[years.length - 1]}` : "";
  note.textContent = `${span} Verified prices: ${priced.length}${window}. Latest verified price: ${shekel(latest.price ?? 0)} at ${placeName(latest)}, ${formatDate(latest.date)}. Cheapest ${shekel(cheap.price ?? 0)}, dearest ${shekel(dear.price ?? 0)}.`;
}

function renderTrend(): void {
  if (!dataset) return;
  const intro = document.querySelector("#price-intro");
  const controls = document.querySelector("#trend-controls");
  const chart = document.querySelector("#trend-chart");
  const stats = document.querySelector("#statgrid");
  const caveat = document.querySelector("#caveat");
  if (!intro || !controls || !chart || !stats || !caveat) return;

  const core =
    'Every verified <bdi lang="he" dir="rtl">מוגז גדול</bdi> price we could confirm, plotted against the review date, with an ordinary least squares trend line. The forecast for 2027 is real arithmetic and should be enjoyed as such.';
  const robust = theilSen(seriesPoints());
  const sturdy = robust
    ? " The paler dotted line is Theil–Sen, so one extravagant bill cannot drag the slope around."
    : "";
  intro.innerHTML = activeTrend()
    ? core + sturdy
    : `${core} This edition confirmed none, so the chart keeps the years and withholds the dots.`;

  const base = analysis?.cpi.base_year;
  const realOk = pricedRows().some((row) => realShekels(row.price ?? 0, row.date) != null);
  controls.innerHTML = realOk
    ? `<div class="seg" role="radiogroup" aria-label="Price series">
        <label><input type="radio" name="series" value="nominal" ${state.series === "nominal" ? "checked" : ""}/> Written price</label>
        <label><input type="radio" name="series" value="real" ${state.series === "real" ? "checked" : ""}/> In ${esc(String(base))} shekels</label>
      </div>`
    : "";
  controls.querySelectorAll<HTMLInputElement>('input[name="series"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) {
        state.series = input.value === "real" ? "real" : "nominal";
        renderTrend();
      }
    });
  });
  chart.innerHTML = drawChart();
  stats.innerHTML = renderStatGrid();
  caveat.textContent = caveatText();
}

function renderStatGrid(): string {
  if (!dataset) return "";
  const prices = pricedRows();
  const useReal = state.series === "real";
  const amount = (row: WaterRecord) =>
    useReal ? realShekels(row.price ?? 0, row.date) : row.price;
  const valued = prices.filter((row) => amount(row) != null);
  const mean = valued.length
    ? shekel(valued.reduce((sum, row) => sum + (amount(row) ?? 0), 0) / valued.length)
    : "None";
  const dear = valued.length
    ? [...valued].sort((a, b) => (amount(b) ?? 0) - (amount(a) ?? 0) || (b.date ?? "").localeCompare(a.date ?? ""))[0]
    : null;
  const peak = dear && amount(dear) != null ? shekel(amount(dear) ?? 0) : "None";
  const peakYear = dear?.date?.slice(0, 4);
  const base = analysis?.cpi.base_year;
  const peakLabel = useReal && base
    ? `Peak in ${base} shekels`
    : peakYear
      ? `Current peak (${peakYear})`
      : "Current peak";
  const meanLabel = useReal && base ? `Mean in ${base} shekels` : "Mean verified price";
  const archive = [
    figure(dataset.counts.reviews.toLocaleString("en-GB"), "Reviews tracked"),
    figure(String(dataset.counts.priced), "Verified prices"),
    figure(mean, meanLabel),
    figure(peak, peakLabel),
  ].join("");

  const trend = activeTrend();
  const band = trend ? predict(trend, 2027) : null;
  let regression: string;
  if (!trend || !band) {
    regression = [
      figure("None", "Slope per year", "Fewer than three public prices, so the water does not get a rate. Gazelles are safe for now."),
      figure("None", "R², goodness of fit", "No price variance for the passage of time to explain. The rest is a paywall."),
      figure("None", "P-value, slope ≠ 0", "The water refuses to commit."),
      figure("None", "2027 forecast", "No prediction interval yet. Budget for a subscription instead."),
    ].join("");
  } else {
    const slope = trend.slope_ils_per_year;
    const robustFit = theilSen(seriesPoints());
    const yearly = yearlyMedianSlope();
    const slopeJoke =
      (slope > 0.05
        ? `The water inflates at about ${shekelFixed(slope, 2)} a year. Gazelles have nothing on this.`
        : slope < -0.05
          ? `The water cheapens at about ${shekelFixed(Math.abs(slope), 2)} a year. Gazelles have nothing on this.`
          : "The water holds still. Gazelles have nothing on this.") +
      (robustFit ? ` Theil–Sen says ${shekelFixed(robustFit.slope, 2)}.` : "") +
      (yearly != null ? ` Yearly medians move at ${shekelFixed(yearly, 2)}.` : "");
    const fit = `${Math.round(trend.r_squared * 100)}% of price variance explained by the passage of time. The rest is vibes.`;
    const significant = trend.p_value < 0.05;
    const pJoke = !significant
      ? "Not significant at p<0.05. The water refuses to commit."
      : slope < 0
        ? "Statistically significant at p<0.05. The cheapening is real (probably)."
        : "Statistically significant at p<0.05. The inflation is real (probably).";
    const pValue = trend.p_value < 0.001 ? "<0.001" : trend.p_value.toFixed(3);
    const forecast = band
      ? `95% prediction interval ${shekelFixed(band.low, 1)}–${shekelFixed(band.high, 1)}. Budget accordingly.`
      : "No prediction interval yet.";
    regression = [
      figure(shekelFixed(slope, 2), "Slope per year", slopeJoke),
      figure(trend.r_squared.toFixed(2), "R², goodness of fit", fit),
      figure(pValue, "P-value, slope ≠ 0", pJoke),
      figure(band ? shekelFixed(band.y, 1) : "None", "2027 forecast", forecast),
    ].join("");
  }
  return `<div class="figures">${archive}</div><div class="figures">${regression}</div>`;
}

function caveatText(): string {
  if (!dataset) return "";
  const priced = pricedRows();
  const n = priced.length;
  const unnamed = dataset.records.filter(noUnit).length;
  const compedN = dataset.records.filter(comped).length;
  const blankLoc = priced.filter((row) => !row.loc).length;
  const early = priced.filter((row) => row.date?.startsWith("2012")).length;
  const prices2013 = priced.filter((row) => row.date?.startsWith("2013")).length;
  const years = priced.map((row) => row.date?.slice(0, 4)).filter((year): year is string => Boolean(year)).sort();
  const window = years.length ? `, ${years[0]} to ${years[years.length - 1]}` : "";
  const sparse = early ? ` Only ${early} of them are from 2012.` : "";
  const gap = prices2013 === 0 ? " 2013 contributes none: four reviews from that year were opened, and the bottle's price is not in them." : "";
  const unnamedBit =
    unnamed === 0
      ? ""
      : ` ${unnamed} reviews mention the bottle without a usable price for one${compedN ? `, ${compedN} of them printed as 0 with an asterisk and treated as comped` : ""}.`;
  const locBit = blankLoc ? ` ${blankLoc} priced reviews never state a city.` : "";
  const wild = outlierSentence();
  const sport = fitTrend(seriesPoints())
    ? "Treat the 2027 forecast as sport, not science."
    : "There is no 2027 forecast to treat as sport.";
  return `Honest caveat: n = ${n} verified prices${window}.${sparse}${gap}${unnamedBit}${locBit}${wild} The list comes from one search, Sagi Cohen plus large sparkling water, so other wordings may be missing, and a soda-times-two line that never says large was left out. ${sport} A statistician would call this "a start."`;
}

function outlierSentence(): string {
  const points = seriesPoints();
  const trend = fitTrend(points);
  if (!trend?.residual_se) return "";
  const limit = 2.5 * trend.residual_se;
  const flagged = points
    .map((point) => ({
      ...point,
      resid: point.y - (trend.intercept + trend.slope_ils_per_year * point.x),
    }))
    .filter((point) => Math.abs(point.resid) > limit)
    .sort((a, b) => Math.abs(b.resid) - Math.abs(a.resid));
  if (!flagged.length) return "";
  const names = flagged
    .slice(0, 3)
    .map((point) => point.label)
    .join("; ");
  const extra = flagged.length > 3 ? ` ${flagged.length - 3} more sit with them.` : "";
  return ` ${flagged.length} ${flagged.length === 1 ? "bill sits" : "bills sit"} more than 2.5 standard errors off the line: ${names}.${extra}`;
}

function seriesPoints(): { x: number; y: number; label: string }[] {
  const useReal = state.series === "real";
  const points = [];
  for (const row of pricedRows()) {
    const nominal = row.price;
    if (nominal == null) continue;
    const y = useReal ? realShekels(nominal, row.date) : nominal;
    const x = decYear(row.date);
    if (y == null || x == null) continue;
    points.push({
      x,
      y,
      label: `${row.tr || placeName(row)}, ${formatDate(row.date)}, ${shekel(y)}`,
    });
  }
  return points;
}

const T95 = [
  0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
  2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045,
  2.042,
];

function tCrit95(df: number): number {
  if (df < 1) return 12.706;
  if (df <= 30) return T95[df];
  return 1.96;
}

function fitTrend(points: { x: number; y: number }[]): Trend | null {
  const n = points.length;
  if (n < 3) return null;
  const xMean = points.reduce((sum, point) => sum + point.x, 0) / n;
  const yMean = points.reduce((sum, point) => sum + point.y, 0) / n;
  let ssx = 0;
  let sxy = 0;
  let syy = 0;
  for (const point of points) {
    ssx += (point.x - xMean) ** 2;
    sxy += (point.x - xMean) * (point.y - yMean);
    syy += (point.y - yMean) ** 2;
  }
  if (ssx <= 0 || syy <= 0) return null;
  const slope = sxy / ssx;
  const df = n - 2;
  const residual = Math.sqrt(Math.max(0, (syy - slope * sxy) / df));
  const seSlope = residual / Math.sqrt(ssx);
  const tStat = seSlope === 0 ? 0 : slope / seSlope;
  return {
    n,
    slope_ils_per_year: slope,
    intercept: yMean - slope * xMean,
    r_squared: (sxy * sxy) / (ssx * syy),
    p_value: tTwoTail(Math.abs(tStat), df),
    residual_se: residual,
    t_crit_95: tCrit95(df),
    x_mean: xMean,
    ssx,
    x_min: Math.min(...points.map((point) => point.x)),
    x_max: Math.max(...points.map((point) => point.x)),
  };
}

function logGamma(z: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaCf(a: number, b: number, x: number): number {
  const maxIt = 200;
  const eps = 3e-14;
  const fpmin = 1e-300;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIt; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betaCf(a, b, x)) / a;
  return 1 - (bt * betaCf(b, a, 1 - x)) / b;
}

function tTwoTail(t: number, df: number): number {
  if (!Number.isFinite(t) || df <= 0) return 1;
  return regularizedBeta(df / 2, 0.5, df / (df + t * t));
}

function theilSen(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length;
  if (n < 3) return null;
  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = points[j].x - points[i].x;
      if (Math.abs(dx) < 1e-9) continue;
      slopes.push((points[j].y - points[i].y) / dx);
    }
  }
  if (!slopes.length) return null;
  const slope = medianOf(slopes);
  const intercept = medianOf(points.map((point) => point.y - slope * point.x));
  return { slope, intercept };
}

function yearlyMedianSlope(): number | null {
  const useReal = state.series === "real";
  const buckets = new Map<number, number[]>();
  for (const row of pricedRows()) {
    const value = useReal ? realShekels(row.price ?? 0, row.date) : row.price;
    if (value == null || !row.date) continue;
    const year = Number(row.date.slice(0, 4));
    const list = buckets.get(year) ?? [];
    list.push(value);
    buckets.set(year, list);
  }
  const points = [...buckets.entries()].map(([year, values]) => ({ x: year + 0.5, y: medianOf(values) }));
  return fitTrend(points)?.slope_ils_per_year ?? null;
}

function activeTrend(): Trend | null {
  return fitTrend(seriesPoints());
}

function predict(trend: Trend, x: number): { y: number; low: number; high: number } | null {
  if (trend.residual_se == null || trend.t_crit_95 == null || trend.ssx <= 0) return null;
  const y = trend.intercept + trend.slope_ils_per_year * x;
  const se =
    trend.residual_se *
    Math.sqrt(1 + 1 / trend.n + (x - trend.x_mean) ** 2 / trend.ssx);
  const pad = trend.t_crit_95 * se;
  return { y, low: y - pad, high: y + pad };
}

function drawChart(): string {
  const points = seriesPoints();
  const trend = activeTrend();
  const width = 960;
  const height = 520;
  const padL = 64;
  const padR = 24;
  const padT = 28;
  const padB = 48;
  const xs = points.map((point) => point.x);
  const yearFloor = dataset?.counts.year_min ? Number(dataset.counts.year_min) : 2005;
  let xMin = points.length ? Math.floor(Math.min(...xs)) : yearFloor;
  let xMax = 2027.5;
  if (xMin > 2010) xMin -= 0.4;
  const ys = points.map((point) => point.y);
  let yMax = points.length ? Math.max(...ys) : 40;
  if (trend) {
    const end = predict(trend, 2027);
    if (end) yMax = Math.max(yMax, end.high, end.y);
  }
  yMax = Math.max(10, Math.ceil((yMax * 1.12) / 5) * 5);
  const yMin = 0;
  const xScale = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (width - padL - padR);
  const yScale = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * (height - padT - padB);

  const grid: string[] = [];
  const step = yMax > 80 ? 20 : 10;
  for (let y = 0; y <= yMax; y += step) {
    const py = yScale(y);
    grid.push(
      `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${width - padR}" y2="${py.toFixed(1)}" stroke="rgba(183,216,212,0.25)" stroke-width="1"/>`,
      `<text x="${padL - 10}" y="${(py + 4).toFixed(1)}" text-anchor="end" fill="#b7d8d4" font-size="14" font-family="Rubik, Arial, sans-serif">${y}</text>`,
    );
  }
  const yearStart = Math.ceil(xMin);
  const span = xMax - xMin;
  const yearStep = span > 18 ? 2 : 1;
  for (let year = yearStart; year <= 2027; year += yearStep) {
    const px = xScale(year);
    grid.push(
      `<text x="${px.toFixed(1)}" y="${height - 16}" text-anchor="middle" fill="#b7d8d4" font-size="14" font-family="Rubik, Arial, sans-serif">${year}</text>`,
    );
  }

  let band = "";
  let line = "";
  if (trend) {
    const samples: number[] = [];
    const start = trend.x_min;
    for (let x = start; x <= 2027.001; x += 0.25) samples.push(Math.min(x, 2027));
    if (samples[samples.length - 1] !== 2027) samples.push(2027);
    const preds = samples
      .map((x) => ({ x, pred: predict(trend, x) }))
      .filter((row): row is { x: number; pred: NonNullable<ReturnType<typeof predict>> } => row.pred != null);
    if (preds.length) {
      const upper = preds.map((row) => `${xScale(row.x).toFixed(1)},${yScale(row.pred.high).toFixed(1)}`);
      const lower = preds
        .slice()
        .reverse()
        .map((row) => `${xScale(row.x).toFixed(1)},${yScale(row.pred.low).toFixed(1)}`);
      band = `<polygon points="${upper.join(" ")} ${lower.join(" ")}" fill="rgba(126,219,212,0.18)" stroke="none"/>`;
      const fitted = preds.filter((row) => row.x <= trend.x_max + 0.01);
      const future = preds.filter((row) => row.x >= trend.x_max - 0.01);
      const pathOf = (rows: typeof preds) =>
        rows
          .map((row, index) => `${index === 0 ? "M" : "L"}${xScale(row.x).toFixed(1)},${yScale(row.pred.y).toFixed(1)}`)
          .join(" ");
      line =
        `<path d="${pathOf(fitted)}" fill="none" stroke="#7edbd4" stroke-width="2.5"/>` +
        `<path d="${pathOf(future)}" fill="none" stroke="#7edbd4" stroke-width="2.5" stroke-dasharray="6 6"/>`;
    }
  }

  const robust = theilSen(points);
  let robustLine = "";
  if (robust) {
    const x1 = trend?.x_min ?? Math.min(...xs);
    const y1 = robust.intercept + robust.slope * x1;
    const y2 = robust.intercept + robust.slope * 2027;
    robustLine = `<path d="M${xScale(x1).toFixed(1)},${yScale(y1).toFixed(1)} L${xScale(2027).toFixed(1)},${yScale(y2).toFixed(1)}" fill="none" stroke="#e7fbf8" stroke-width="1.75" stroke-dasharray="1.5 5"/>`;
  }

  const limit = trend?.residual_se ? 2.5 * trend.residual_se : Infinity;
  const radius = points.length > 120 ? 3.5 : 5;
  const dots = points
    .map((point) => {
      const cx = xScale(point.x).toFixed(1);
      const cy = yScale(point.y).toFixed(1);
      const off =
        trend != null &&
        Math.abs(point.y - (trend.intercept + trend.slope_ils_per_year * point.x)) > limit;
      const ring = off ? ` stroke="#e7fbf8" stroke-width="1.5"` : "";
      return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="#e39a55"${ring}><title>${esc(point.label)}</title></circle>`;
    })
    .join("");

  const label = points.length
    ? state.series === "real" && analysis?.cpi.base_year
      ? `Large sparkling water in ${analysis.cpi.base_year} shekels, with a 95% prediction band to 2027`
      : "Large sparkling water as written in the review, with a 95% prediction band to 2027"
    : "Year axis from the archive to 2027 with no verified sparkling water price to plot";
  const emptyNote = points.length
    ? ""
    : `<text x="${(width / 2).toFixed(0)}" y="${(height / 2).toFixed(0)}" text-anchor="middle" fill="#e7fbf8" font-size="18" font-family="Rubik, Arial, sans-serif">No verified price to plot</text>`;

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">
    ${grid.join("")}
    ${band}
    ${line}
    ${robustLine}
    ${dots}
    ${emptyNote}
  </svg>`;
}

function renderYears(): void {
  if (!dataset) return;
  const host = document.querySelector("#years-table");
  const note = document.querySelector("#years-note");
  if (!host || !note) return;
  const byYear = new Map<number, { n: number; prices: number[] }>();
  for (const row of dataset.records) {
    if (!row.date) continue;
    const year = Number(row.date.slice(0, 4));
    const bucket = byYear.get(year) ?? { n: 0, prices: [] };
    bucket.n += 1;
    if (row.price != null) bucket.prices.push(row.price);
    byYear.set(year, bucket);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const priced = pricedRows();
  const gap = priced.length && !priced.some((row) => row.date?.startsWith("2013"))
    ? " 2013 is a gap: four reviews from that year were opened, and none names a price."
    : "";
  note.textContent = priced.length
    ? `Medians use only reviews with a verified price.${gap}${analysis?.cpi.base_year ? ` The constant-shekel line on the chart is rebased with the consumer price index to ${analysis.cpi.base_year}.` : ""}`
    : "Every year in the archive has reviews. None of them has a verified price, so the median stays empty.";
  if (!years.length) {
    host.innerHTML = `<p class="empty">No dated reviews.</p>`;
    return;
  }
  const rows = years
    .map((year) => {
      const bucket = byYear.get(year);
      const prices = bucket?.prices ?? [];
      const median = prices.length ? medianOf(prices) : null;
      const mean = prices.length ? prices.reduce((sum, value) => sum + value, 0) / prices.length : null;
      return `<tr>
        <td class="num">${year}</td>
        <td class="num">${bucket?.n ?? 0}</td>
        <td class="num">${prices.length}</td>
        <td class="num">${median != null ? esc(shekel(median)) : "None"}</td>
        <td class="num">${mean != null ? esc(shekel(mean)) : "None"}</td>
      </tr>`;
    })
    .join("");
  host.innerHTML = `<table class="year-table">
    <caption class="sr-only">Reviews and sparkling water prices by year</caption>
    <thead><tr><th>Year</th><th>Reviews</th><th>With a price</th><th>Median</th><th>Mean</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function renderTone(): void {
  if (!dataset) return;
  const bars = document.querySelector("#bars");
  const cases = document.querySelector("#cases");
  if (!bars || !cases) return;
  const counts = { positive: 0, mixed: 0, panned: 0, unknown: 0 };
  for (const row of dataset.records) {
    counts[row.sent ?? "unknown"] += 1;
  }
  const rows: { name: string; n: number; tone: string }[] = [
    { name: "Positive", n: counts.positive, tone: "positive" },
    { name: "Mixed", n: counts.mixed, tone: "mixed" },
    { name: "Panned", n: counts.panned, tone: "panned" },
    { name: "Unknown", n: counts.unknown, tone: "unknown" },
  ];
  const total = dataset.counts.reviews || 1;
  bars.innerHTML = rows
    .map((row) => {
      const width = Math.max(row.n > 0 ? 2 : 0, Math.round((row.n / total) * 100));
      return `<div class="barrow">
        <span class="bar-name">${row.name}</span>
        <span class="bartrack" role="img" aria-label="${row.name}: ${row.n}"><span class="barfill ${row.tone}" style="--w:${width}%"></span></span>
        <span class="num">${row.n}</span>
      </div>`;
    })
    .join("");
  cases.innerHTML = renderIncidents();
}

function renderIncidents(): string {
  if (!dataset) return "";
  const mentions = dataset.records.filter((row) => row.evidence || unserved(row));
  const failed = mentions.filter(unserved);
  const others = mentions.filter((row) => !unserved(row));
  const blocks: string[] = [];
  for (const row of failed) {
    const gaijin = (row.he ?? "").includes("גאיג") || (row.tr ?? "").toLowerCase() === "gaijin";
    const heading = gaijin
      ? `<bdi lang="he" dir="rtl">גאיג'ין</bdi>: the one that got away`
      : `${esc(placeName(row))}: the one that got away`;
    const body = gaijin
      ? "The only recorded failure of supply in the dataset: Gaijin could not serve a large sparkling water at all. The critic survived. The index took a zero it refuses to call a zero."
      : `${esc(placeName(row))} could not serve a large sparkling water at all. The critic survived. The index took a zero it refuses to call a zero.`;
    blocks.push(`<div class="incident"><h3>${heading}</h3><p>${body}</p></div>`);
  }
  for (const row of others) {
    if (row.price != null) continue;
    const hiding = /מסתתר/.test(row.evidence ?? "");
    if (hiding) {
      blocks.push(`<div class="incident"><h3><bdi lang="he" dir="rtl">המוגז הגדול</bdi>: the one still hiding</h3><p>On ${esc(formatDate(row.date))} the column told its readers to find the large sparkling water hiding in the piece, color it in, and ask themselves if they had anything better to do. No shekel figure came with the dare. The index looked. The bottle is still hiding.</p></div>`);
    } else if (comped(row)) {
      blocks.push(`<div class="incident"><h3 lang="he">${esc(placeName(row))}</h3><p>${esc(formatDate(row.date))}. The bill prints 0 with an asterisk. The index calls that comped, not a price. ${esc(row.note ?? "")}</p>${row.evidence ? `<p lang="he" dir="rtl">${esc(row.evidence)}</p>` : ""}</div>`);
    } else if (noUnit(row)) {
      blocks.push(`<div class="incident"><h3 lang="he">${esc(placeName(row))}</h3><p>${esc(formatDate(row.date))}. The review mentions the water and does not state a price for one bottle. ${esc(row.note ?? "")}</p>${row.evidence ? `<p lang="he" dir="rtl">${esc(row.evidence)}</p>` : ""}</div>`);
    } else if (row.evidence) {
      blocks.push(`<div class="incident"><h3 lang="he">${esc(placeName(row))}</h3><p>${esc(formatDate(row.date))}. The public lead says the words and stops before a price.</p><p lang="he" dir="rtl">${esc(row.evidence)}</p></div>`);
    }
  }
  blocks.push(
    `<div class="incident"><h3>Tip rate: unknowable</h3><p>Where a second number appears, it is the price of a dish the review recommended, not a gratuity. No tip amount and no bill total survived. Degrees of freedom: negative. We decline to compute a percentage on principle.</p></div>`,
  );
  return blocks.join("");
}

function renderCities(): void {
  if (!dataset) return;
  const host = document.querySelector("#cities-root");
  if (!host) return;
  const buckets = new Map<string, WaterRecord[]>();
  for (const row of dataset.records) {
    const city = cityOf(row.loc);
    const list = buckets.get(city) ?? [];
    list.push(row);
    buckets.set(city, list);
  }
  const cities = [...buckets.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  if (!cities.length) {
    host.innerHTML = `<p>No city was stated in the public record.</p>`;
    return;
  }
  const top = cities.slice(0, 14);
  const rest = cities.length - top.length;
  const max = top[0]?.[1].length ?? 1;
  const rows = top
    .map(([city, list]) => {
      const width = Math.max(4, Math.round((list.length / max) * 100));
      const pricedHere = list.filter((row) => row.price != null);
      const avg = pricedHere.length
        ? `<span class="sub">avg ${esc(shekel(pricedHere.reduce((sum, row) => sum + (row.price ?? 0), 0) / pricedHere.length))}</span>`
        : "";
      return `<div class="city">
        <span class="city-name">${esc(city)}</span>
        <span class="city-bar" aria-hidden="true"><span style="--w:${width}%"></span></span>
        <span class="num">${list.length}${avg}</span>
      </div>`;
    })
    .join("");
  const more = rest > 0 ? `<p class="muted">${rest} more cities follow.</p>` : "";
  const intro = pricedRows().length
    ? "Reviews grouped by city. Any location that names Tel Aviv counts as Tel Aviv. An average appears where a bottle was priced. A review that never states a place stays Unspecified."
    : "Reviews grouped by city. No verified price has surfaced to name beside them.";
  host.innerHTML = `<p>${intro}</p><div class="city-list">${rows}</div>${more}`;
}

function passes(row: WaterRecord): boolean {
  if (state.filter === "water" && !inIndex(row)) return false;
  if (state.filter === "priced" && row.price == null) return false;
  if (state.filter === "mention" && !row.evidence) return false;
  if (state.filter === "missing" && row.price != null) return false;
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  const hay = [row.he, row.tr, row.loc, row.note, row.evidence, row.date]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function compare(a: WaterRecord, b: WaterRecord): number {
  const dir = state.dir;
  const key = state.sort;
  const value = (row: WaterRecord): string | number | null => {
    if (key === "he") return (row.tr || row.he || "").toLowerCase();
    if (key === "loc") return cityOf(row.loc).toLowerCase();
    if (key === "sent") return verdictWord(row.sent);
    if (key === "price") return row.price;
    return decYear(row.date);
  };
  const av = value(a);
  const bv = value(b);
  if (av == null && bv == null) return 0;
  if (av == null) return 1;
  if (bv == null) return -1;
  if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
  return String(av).localeCompare(String(bv), "en") * dir;
}

function renderLedger(): void {
  if (!dataset) return;
  const host = document.querySelector("#ledger-root");
  if (!host) return;
  const count = document.querySelector("#nrows");
  if (count) count.textContent = dataset.records.filter(inIndex).length.toLocaleString("en-GB");
  const rows = dataset.records.filter(passes).sort(compare);
  const pageSize = rows.length > 400 ? 40 : rows.length || 1;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  if (state.page > pages) state.page = pages;
  if (state.page < 1) state.page = 1;
  const view = rows.slice((state.page - 1) * pageSize, state.page * pageSize);
  const body = view
    .map((row) => {
      const name = row.he || row.tr || "—";
      const tr = row.he && row.tr ? `<span class="sub">${esc(row.tr)}</span>` : "";
      const showEvidence = row.price == null || Boolean(row.note);
      const evidence = showEvidence && row.evidence ? `<span class="sub" lang="he" dir="rtl">${esc(row.evidence)}</span>` : "";
      const note = row.note ? `<span class="sub">${esc(row.note)}</span>` : "";
      const dish = row.tip != null ? `<span class="sub">dish ${esc(shekel(row.tip))}</span>` : "";
      const water = waterWord(row);
      const waterClass = row.price != null ? "num price" : "quiet";
      const href = row.src ?? "#";
      return `<tr>
        <td>
          <a href="${esc(href)}" lang="${row.he ? "he" : "en"}" dir="${row.he ? "rtl" : "ltr"}">${esc(name)}</a>
          ${tr}
          ${note}
          ${evidence}
        </td>
        <td class="num">${esc(formatDate(row.date))}</td>
        <td>${esc(row.loc ?? "Unspecified")}</td>
        <td class="${waterClass}">${esc(water)}${dish}</td>
        <td>${verdictWord(row.sent)}</td>
        <td>${row.src ? `<a class="source" href="${esc(row.src)}">Haaretz</a>` : ""}</td>
      </tr>`;
    })
    .join("");
  const aria = (key: SortKey) => (state.sort === key ? (state.dir === 1 ? "ascending" : "descending") : "none");
  host.innerHTML = `<div class="tools">
      <label>Show
        <select id="ledger-filter">
          <option value="water">The index</option>
          <option value="all">All reviews</option>
          <option value="priced">With a price</option>
          <option value="mention">Mentions the bottle</option>
          <option value="missing">No verified price</option>
        </select>
      </label>
      <label>Search
        <input id="ledger-search" type="search" placeholder="Restaurant, city, critic" value="${esc(state.query)}"/>
      </label>
    </div>
    <p class="muted num">${rows.length.toLocaleString("en-GB")} shown${pages > 1 ? `, page ${state.page} of ${pages}` : ""}</p>
    ${pages > 1 ? `<p class="pager"><button class="pager-btn" type="button" id="page-prev">Previous</button> <button class="pager-btn" type="button" id="page-next">Next</button></p>` : ""}
    <div class="ledger-scroll">
      <table class="ledger">
        <caption class="sr-only">Sortable ledger of Haaretz restaurant reviews</caption>
        <thead>
          <tr>
            <th aria-sort="${aria("he")}"><button class="sort" data-sort="he" type="button">Restaurant</button></th>
            <th aria-sort="${aria("date")}"><button class="sort" data-sort="date" type="button">Date</button></th>
            <th aria-sort="${aria("loc")}"><button class="sort" data-sort="loc" type="button">Location</button></th>
            <th aria-sort="${aria("price")}"><button class="sort" data-sort="price" type="button">Water</button></th>
            <th aria-sort="${aria("sent")}"><button class="sort" data-sort="sent" type="button">Tone</button></th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>${body || `<tr><td colspan="6">Nothing matches.</td></tr>`}</tbody>
      </table>
    </div>`;
  const filter = host.querySelector<HTMLSelectElement>("#ledger-filter");
  const search = host.querySelector<HTMLInputElement>("#ledger-search");
  if (filter) {
    filter.value = state.filter;
    filter.addEventListener("change", () => {
      state.filter = filter.value as FilterKey;
      state.page = 1;
      renderLedger();
    });
  }
  if (search) {
    search.addEventListener("input", () => {
      state.query = search.value;
      state.page = 1;
      const caret = search.selectionStart;
      renderLedger();
      const next = document.querySelector<HTMLInputElement>("#ledger-search");
      if (next) {
        next.focus();
        if (caret != null) next.setSelectionRange(caret, caret);
      }
    });
  }
  host.querySelector("#page-prev")?.addEventListener("click", () => {
    state.page = Math.max(1, state.page - 1);
    renderLedger();
  });
  host.querySelector("#page-next")?.addEventListener("click", () => {
    state.page += 1;
    renderLedger();
  });
  host.querySelectorAll<HTMLButtonElement>(".sort").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.sort as SortKey;
      if (state.sort === key) state.dir = state.dir === 1 ? -1 : 1;
      else {
        state.sort = key;
        state.dir = key === "date" || key === "price" ? -1 : 1;
      }
      state.page = 1;
      renderLedger();
    });
  });
}

function renderMethod(): void {
  if (!dataset) return;
  const host = document.querySelector("#method-root");
  if (!host) return;
  const counts = dataset.counts;
  const failedRows = dataset.records.filter(unserved);
  const failed = failedRows.length;
  const gaijin = failedRows.some((row) => (row.he ?? "").includes("גאיג"));
  const served =
    failed === 0
      ? ""
      : failed === 1 && gaijin
        ? " One was never served (hi, Gaijin)."
        : failed === 1
          ? " One was never served."
          : ` ${failed} were never served.`;
  const nominal = fitTrend(
    pricedRows().map((row) => ({ x: decYear(row.date) ?? 0, y: row.price ?? 0 })),
  );
  const real = fitTrend(
    pricedRows()
      .map((row) => {
        const y = realShekels(row.price ?? 0, row.date);
        const x = decYear(row.date);
        return y == null || x == null ? null : { x, y };
      })
      .filter((point): point is { x: number; y: number } => point != null),
  );
  const waiting = nominal
    ? ""
    : " With fewer than three verified prices, the slope, the r², and the 2027 forecast stay blank on purpose.";
  const trendBit = nominal ? ` ${trendSentence(nominal, "written")}` : "";
  const realBit = real
    ? ` ${trendSentence(real, "real")}`
    : " No real-price line is fit, for the same reason.";
  const scraped = counts.scraped ?? counts.reviews;
  const added = counts.reviews - scraped;
  const addedBit =
    added > 0
      ? ` ${added} ${added === 1 ? "review the crawl had not listed was added" : "reviews the crawl had not listed were added"} from the subscriber file.`
      : "";
  const noUnitN = counts.mentioned_no_unit ?? dataset.records.filter(noUnit).length;
  const noUnitBit =
    noUnitN === 0
      ? ""
      : ` ${noUnitN} ${noUnitN === 1 ? "review mentions" : "reviews mention"} the bottle without a price for one.`;
  const subscriber = counts.subscriber_prices
    ? ` ${counts.subscriber_prices.toLocaleString("en-GB")} prices were read from the full article in a subscriber session and merged by article id.${noUnitBit}${addedBit} Run the import again when the next file arrives; a new price replaces a blank, and a null does not erase one.`
    : " A subscriber file can fill prices later; until it does, a missing price stays blank.";
  const cpi = analysis?.cpi;
  const cpiParagraph = cpi
    ? `<p>${counts.priced ? "Israeli prices are deflated" : "Israeli prices, once any are verified, are deflated"} with Central Bureau of Statistics series ${cpi.series_id ?? 120010}, <bdi lang="he" dir="rtl">${esc(cpi.series_name ?? "מדד המחירים לצרכן - כללי")}</bdi>. Month-to-month changes are chained from the public <a href="${esc(cpi.api ?? "https://api.cbs.gov.il/index/data/price?id=120010&format=json")}">CBS price API</a> and rebased so 2010 averages 100. Real prices are stated in ${esc(String(cpi.base_year))} shekels, using the index for the review's month. A review dated after the latest published month uses that month.${esc(realBit)}</p>`
    : "";
  host.innerHTML = `<h2>Methodology &amp; provenance</h2>
    <p>Data: ${scraped.toLocaleString("en-GB")} review records collected from the public <a href="https://www.haaretz.co.il/food/restaurants-reviews">Haaretz restaurant reviews</a> sitemaps and the section page, read as an anonymous visitor. Water prices verified for ${counts.priced}.${served}${subscriber}</p>
    <p>Regression is ordinary least squares on decimal review date; year-only dates are placed mid-year and month-only dates mid-month. P-value is the two-tailed test on the slope. All statistics are computed from the committed dataset; nothing is hard-coded except the jokes.${esc(waiting)}${esc(trendBit)}</p>
    <p>Tone is an approximate reading of the headline and subtitle, not a verdict the critic wrote down. That reading is thinnest from 2014 to 2016, where the headline did most of the work, and it is still only a reading for the later years. Source links go to Haaretz (Hebrew). A price counts only when the review states a shekel figure for one large sparkling water. A line for two bottles, a forgotten charge, water included in the menu, or a zero with an asterisk is not a unit price. A search for <bdi lang="he" dir="rtl">שגיא כהן מוגז גדול</bdi> produced this list. Other wordings were not searched again, and a "soda x2" line that never says large was left out, so the index may not be every bottle. Cities that name Tel Aviv are counted as one city. The ordinary-least-squares line is the aqua one. The paler dotted line is Theil–Sen. A bill more than 2.5 residual standard errors from the line is ringed.</p>
    ${cpiParagraph}`;
}

function mount(): void {
  renderLede();
  renderTrend();
  renderYears();
  renderTone();
  renderCities();
  renderLedger();
  renderMethod();
}

async function load(): Promise<void> {
  const recordsRes = await fetch(`${import.meta.env.BASE_URL}data/records.json`);
  if (!recordsRes.ok) throw new Error("dataset missing");
  dataset = (await recordsRes.json()) as Dataset;
  try {
    const analysisRes = await fetch(`${import.meta.env.BASE_URL}data/analysis.json`);
    if (analysisRes.ok) analysis = (await analysisRes.json()) as Analysis;
  } catch {
    analysis = null;
  }
  mount();
}

function showError(): void {
  const intro = document.querySelector("#price-intro");
  if (intro) {
    intro.textContent = "The dataset did not load. From the project root run the scraper, then the analysis, and refresh this page.";
  }
}

const header = document.querySelector("header");
const onScroll = () => header?.classList.toggle("is-scrolled", window.scrollY > 8);
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

load().catch(showError);
