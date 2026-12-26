type Sent = "positive" | "mixed" | "panned" | null;

type RecordMeta = {
  id?: string | null;
  title?: string | null;
  author?: string | null;
  city_he?: string | null;
  street?: string | null;
  price_status?: string | null;
};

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
  meta?: RecordMeta;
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

type StepKey = "all" | "nominal" | "real" | "outliers" | "tone";
type SeriesKey = "nominal" | "real" | "tone";
type FilterKey = "water" | "all" | "priced" | "mention" | "missing";
type SortKey = "date" | "he" | "loc" | "price" | "sent";

type ChartPoint = {
  index: number;
  x: number;
  y: number;
  nominal: number;
  real: number | null;
  row: WaterRecord;
};

const CITY_HE: Record<string, string> = {
  "Tel Aviv": "תל אביב",
  Jerusalem: "ירושלים",
  Jaffa: "יפו",
  Haifa: "חיפה",
  Herzliya: "הרצליה",
  "Herzliya Pituach": "הרצליה פיתוח",
  Rehovot: "רחובות",
  "Rishon LeZion": "ראשון לציון",
  "Ramat Gan": "רמת גן",
  Gedera: "גדרה",
  "Hod Hasharon": "הוד השרון",
  Acre: "עכו",
  "Petah Tikva": "פתח תקווה",
  Caesarea: "קיסריה",
  "Bat Yam": "בת ים",
  "Ein Hod": "עין הוד",
  "Ramat HaSharon": "רמת השרון",
  "Kfar Saba": "כפר סבא",
  RaAnana: "רעננה",
  "Ra'anana": "רעננה",
  Netanya: "נתניה",
  Ashdod: "אשדוד",
  "Be'er Sheva": "באר שבע",
  "Beer Sheva": "באר שבע",
  Eilat: "אילת",
  Modiin: "מודיעין",
  "Modi'in": "מודיעין",
  Nazareth: "נצרת",
  Tiberias: "טבריה",
  Zichron: "זכרון יעקב",
  "Zikhron Ya'akov": "זכרון יעקב",
  Holon: "חולון",
  Givatayim: "גבעתיים",
  "Giv'atayim": "גבעתיים",
  "Kiryat Tivon": "קריית טבעון",
  "Beit Zayit": "בית זית",
  "Glilot, Tel Aviv": "גלילות",
  "Hutsot Shefayim": "חוצות שפיים",
  "Kiryat Anavim": "קריית ענבים",
  "Kiryat Shmona": "קריית שמונה",
  "Moshav Shomera": "מושב שומרה",
  "Moshava Kinneret": "המושבה כנרת",
  "Ramat Yishai": "רמת ישי",
  "Tzur Moshe": "צור משה",
  "Vered HaGalil": "ורד הגליל",
  Unspecified: "לא צוינה עיר",
};

const state: {
  step: StepKey;
  series: SeriesKey;
  selectedIdx: number | null;
  filter: FilterKey;
  query: string;
  sort: SortKey;
  dir: 1 | -1;
  page: number;
} = {
  step: "all",
  series: "nominal",
  selectedIdx: null,
  filter: "water",
  query: "",
  sort: "date",
  dir: -1,
  page: 1,
};

let dataset: Dataset | null = null;
let analysis: Analysis | null = null;
let lastPoints: ChartPoint[] = [];

const heDateFmt = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const heMonthFmt = new Intl.DateTimeFormat("he-IL", {
  month: "long",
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
  return `\u200E₪${text}`;
}

function shekelSigned(value: number, digits = 2): string {
  const sign = value < 0 ? "−" : value > 0 ? "+" : "";
  return `\u200E${sign}₪${Math.abs(value).toFixed(digits)}`;
}

function shekelFixed(value: number, digits = 2): string {
  const sign = value < 0 ? "−" : "";
  return `\u200E${sign}₪${Math.abs(value).toFixed(digits)}`;
}

function formatDateHe(iso: string | null): string {
  if (!iso) return "ללא תאריך";
  const parts = iso.split("-").map(Number);
  if (parts.length === 1 && parts[0]) return String(parts[0]);
  if (parts.length === 2 && parts[0] && parts[1]) {
    return heMonthFmt.format(new Date(parts[0], parts[1] - 1, 1));
  }
  const [year, month, day] = parts;
  if (!year || !month || !day) return iso;
  return heDateFmt.format(new Date(year, month - 1, day));
}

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

function cityKeyOf(loc: string | null): string {
  if (!loc) return "Unspecified";
  if (loc.includes("Tel Aviv")) return "Tel Aviv";
  return loc;
}

function cityHeOf(row: WaterRecord): string {
  const key = cityKeyOf(row.loc);
  if (key === "Tel Aviv") return "תל אביב";
  if (CITY_HE[key]) return CITY_HE[key];
  const metaCity = row.meta?.city_he?.trim();
  if (metaCity && metaCity !== "-") return metaCity;
  return row.loc || "לא צוינה עיר";
}

function placeName(row: WaterRecord): string {
  return row.he || row.tr || "ביקורת ללא שם";
}

function cleanHeadline(title: string | null | undefined): string {
  if (!title) return "";
  return title.replace(/\s*[-–—]\s*ביקורת מסעדות\s*$/, "").trim();
}

function unserved(row: WaterRecord): boolean {
  if (row.price != null) return false;
  return /could not serve|never served/i.test(row.note ?? "") || /לא מסוגלים להגיש/.test(row.evidence ?? "");
}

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

function toneHe(label: Sent): string {
  if (label === "positive") return "חיובית";
  if (label === "mixed") return "מעורבת";
  if (label === "panned") return "קטילה";
  return "לא הוגדר";
}

function waterWordHe(row: WaterRecord): string {
  if (row.price != null) return shekel(row.price);
  if (unserved(row)) return "לא הוגש";
  if (comped(row)) return "על חשבון הבית (0*)";
  if (noUnit(row)) return "ללא מחיר לבקבוק";
  if (row.evidence) return "אזכור בלבד";
  return "ללא מחיר";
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

function realShekels(price: number, date: string | null, targetYear?: number): number | null {
  const annual = analysis?.cpi.annual_index_2010eq100;
  const baseYear = targetYear ?? analysis?.cpi.base_year;
  if (!annual || !baseYear) return null;
  const level = cpiLevel(date);
  const base = annual[String(baseYear)];
  if (!level || !base) return null;
  return (price * base) / level;
}

function pricedRows(): WaterRecord[] {
  return (dataset?.records ?? []).filter((row) => row.price != null && decYear(row.date) != null);
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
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
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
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

function fitTrend(points: { x: number; y: number }[]): Trend | null {
  const n = points.length;
  if (n < 3) return null;
  const xMean = points.reduce((sum, p) => sum + p.x, 0) / n;
  const yMean = points.reduce((sum, p) => sum + p.y, 0) / n;
  let ssx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    ssx += (p.x - xMean) ** 2;
    sxy += (p.x - xMean) * (p.y - yMean);
    syy += (p.y - yMean) ** 2;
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
    x_min: Math.min(...points.map((p) => p.x)),
    x_max: Math.max(...points.map((p) => p.x)),
  };
}

function buildChartPoints(useReal: boolean): ChartPoint[] {
  const out: ChartPoint[] = [];
  let idx = 0;
  for (const row of pricedRows()) {
    const nominal = row.price;
    const x = decYear(row.date);
    if (nominal == null || x == null) continue;
    const real = realShekels(nominal, row.date);
    const y = useReal ? real : nominal;
    if (y == null) continue;
    out.push({ index: idx++, x, y, nominal, real, row });
  }
  return out;
}

function renderLede(): void {
  if (!dataset) return;
  const note = document.querySelector("#lede-note");
  if (!note) return;
  const counts = dataset.counts;
  const priced = pricedRows();
  if (!priced.length) return;
  const latest = [...priced].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
  const cheap = [...priced].sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  const dear = [...priced].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0];
  note.textContent = `${counts.reviews.toLocaleString("he-IL")} ביקורות בארכיון (${counts.year_min} עד ${counts.year_max}), מתוכן ${priced.length} בקבוקי מוגז גדול במחיר מאומת. העדכני ביותר: ${shekel(latest.price ?? 0)} ב״${placeName(latest)}״ (${formatDateHe(latest.date)}). הזול ביותר: ${shekel(cheap.price ?? 0)} ב״${placeName(cheap)}״. היקר ביותר: ${shekel(dear.price ?? 0)} ב״${placeName(dear)}״.`;
}

type YearlyPoint = {
  year: number;
  n: number;
  mean: number;
  median: number;
  ciLow: number | null;
  ciHigh: number | null;
  cpiIndexed: number | null;
};

function annualCpi(year: number): number | null {
  const ann = analysis?.cpi.annual_index_2010eq100;
  if (ann?.[String(year)] != null) return ann[String(year)];
  const mon = analysis?.cpi.monthly_index_2010eq100;
  if (!mon) return null;
  const prefix = `${year}-`;
  const vals = Object.entries(mon)
    .filter(([k]) => k.startsWith(prefix))
    .map(([, v]) => v);
  if (vals.length) return vals.reduce((s, v) => s + v, 0) / vals.length;
  return null;
}

function meanCi95(values: number[]): { mean: number; low: number; high: number } | null {
  const n = values.length;
  if (n < 2) return null;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  const pad = tCrit95(n - 1) * se;
  return { mean, low: mean - pad, high: mean + pad };
}

function buildYearlySeries(): { rows: YearlyPoint[]; anchor2014: number | null; cpi2014: number | null } {
  const byYear = new Map<number, number[]>();
  for (const r of pricedRows()) {
    if (!r.date || r.price == null) continue;
    const yr = Number(r.date.slice(0, 4));
    if (yr < 2014) continue;
    const list = byYear.get(yr) ?? [];
    list.push(r.price);
    byYear.set(yr, list);
  }
  const p2014 = byYear.get(2014) ?? [];
  const anchor2014 = p2014.length ? p2014.reduce((s, v) => s + v, 0) / p2014.length : null;
  const cpi2014 = annualCpi(2014);

  const years = [...byYear.keys()].sort((a, b) => a - b);
  const rows: YearlyPoint[] = years.map((year) => {
    const vals = byYear.get(year) ?? [];
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const median = medianOf(vals);
    const ci = meanCi95(vals);
    const cpiY = annualCpi(year);
    const cpiIndexed = anchor2014 != null && cpi2014 && cpiY ? anchor2014 * (cpiY / cpi2014) : null;
    return {
      year,
      n: vals.length,
      mean,
      median,
      ciLow: ci?.low ?? null,
      ciHigh: ci?.high ?? null,
      cpiIndexed,
    };
  });
  return { rows, anchor2014, cpi2014 };
}

function stageCaptionFor(step: StepKey, series: SeriesKey): string {
  if (series === "real" || step === "real") {
    return "ממוצע המוגז בפועל מול קו האינפלציה (מדד הלמ״ס, בסיס 2014)";
  }
  if (step === "nominal") {
    return "ממוצע המוגז השנתי עם רווח סמך 95% (ציר ממוקד: ₪20 עד ₪34)";
  }
  if (series === "tone" || step === "tone") {
    return "348 הבקבוקים לפי סנטימנט הביקורת והממוצע בכל קבוצה";
  }
  if (step === "outliers") {
    return "שערוריות המחיר במדד: מעל 2.5 סטיות תקן מקו המגמה";
  }
  return "כל 348 הבקבוקים המאומתים (₪15 עד ₪45) והקונצנזוס ב־₪28";
}

function dotColor(point: ChartPoint, step: StepKey, series: SeriesKey, isOutlier: boolean): string {
  if (series === "tone" || step === "tone") {
    if (point.row.sent === "positive") return "#38b6f5";
    if (point.row.sent === "mixed") return "#e69d45";
    if (point.row.sent === "panned") return "#f47267";
    return "#7e9bb5";
  }
  if (step === "outliers") {
    return isOutlier ? "#f47267" : "rgba(184, 205, 224, 0.28)";
  }
  if (step === "all" && point.nominal === 28) {
    return "#38b6f5";
  }
  return "#e69d45";
}

const STEP_ORDER: StepKey[] = ["all", "nominal", "real", "outliers", "tone"];

const MOBILE_CHAPTERS: Record<StepKey, { title: string; subHtml: string }> = {
  all: {
    title: "348 בקבוקים, קונצנזוס אחד ב־28 שקל",
    subHtml:
      "מ־15 שקל ב״טרנסילבניה״ ועד 45 שקל ב״לה רג׳אנס״. בין הקצוות נוצר מחיר־על ישראלי: <strong>28 שקל</strong> ב־80 ביקורות שונות.",
  },
  nominal: {
    title: "הממוצע השנתי: כמעט לא זז בעשור",
    subHtml:
      "בציר ממוקד (₪20 עד ₪34), הממוצע השנתי ורווח הסמך (95%) עולים רק מ־<strong>25.6 שקל</strong> ב־2014 ל־<strong>27.9 שקל</strong> ב־2026.",
  },
  real: {
    title: "קו האינפלציה חושף את הטוויסט",
    subHtml:
      "עד 2021 המוגז עקב אחרי המדד. מ־2022 האינפלציה טסה ל־<strong>30.7 שקל</strong> (+19.6%), והמוגז נשאר <strong>2.8 שקל מתחתיה</strong>.",
  },
  outliers: {
    title: "שערוריות המחיר שבלטו מעל הקו",
    subHtml:
      "ארבעה חשבונות חרגו מעל 2.5 סטיות תקן: ״לה רג׳אנס״ (₪45), ״קציר״ (₪44), ״דון קמילו״ (₪40) ומנגד ״טרנסילבניה״ (₪15).",
  },
  tone: {
    title: "מים יקרים יותר, קטילה כואבת יותר",
    subHtml:
      "במסעדות שנקטלו הממוצע גבוה יותר (₪26.7 לעומת ₪26.0 בחיוביות), וכמעט כל שיאי המחיר מלווים בביקורת צולפת.",
  },
};

function drawFocusedInflationChart(showInflation: boolean): string {
  const points = buildChartPoints(false);
  lastPoints = points;
  const { rows } = buildYearlySeries();

  const compact = window.innerWidth <= 720;
  const width = compact ? 580 : 860;
  const height = compact ? 380 : 465;
  const padL = compact ? 50 : 58;
  const padR = compact ? 124 : 178;
  const padT = compact ? 50 : 50;
  const padB = compact ? 50 : 54;
  const fontSize = 14;

  const xMin = 2013.6;
  const xMax = 2026.25;
  const yMin = 20;
  const yMax = 33.5;

  const xScale = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (width - padL - padR);
  const yScale = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * (height - padT - padB);

  const grid: string[] = [];
  const yTicks = compact ? [20, 24, 28, 32] : [20, 22, 24, 26, 28, 30, 32];
  for (const y of yTicks) {
    const py = yScale(y);
    grid.push(
      `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${width - padR}" y2="${py.toFixed(1)}" stroke="rgba(184,205,224,0.18)" stroke-width="1"/>`,
      `<text x="${padL - 10}" y="${(py + 5).toFixed(1)}" direction="ltr" text-anchor="end" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">₪${y}</text>`,
    );
  }

  const yearsToDraw = compact ? [2014, 2018, 2022, 2026] : [2014, 2016, 2018, 2020, 2022, 2024, 2026];
  for (const year of yearsToDraw) {
    const px = xScale(year);
    grid.push(
      `<text x="${px.toFixed(1)}" y="${height - 24}" direction="ltr" text-anchor="middle" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">${year}</text>`,
    );
  }

  // Honest axis-focus disclosure right below the axis (right-aligned in RTL)
  const axisNote = `<text x="${width - padR}" y="${height - 6}" direction="rtl" text-anchor="start" fill="#89a8c4" font-size="12" font-family="Heebo, Arial, sans-serif">ציר ממוקד: \u200E₪20 עד \u200E₪34 (לא מתחיל מאפס)</text>`;

  // Subtle background scatter dots within 20..33.5 (clamped inside 2014..2026 plot so right gutter stays spotless)
  const bgDots = points
    .filter((p) => p.x >= 2013.8 && p.y >= yMin && p.y <= yMax)
    .map((p) => {
      const cx = xScale(Math.min(2026, p.x)).toFixed(1);
      const cy = yScale(p.y).toFixed(1);
      const isSelected = state.selectedIdx === p.index;
      const aria = `${placeName(p.row)}, ${formatDateHe(p.row.date)}, ${shekel(p.y)}`;
      return `<circle class="chart-dot" data-idx="${p.index}" tabindex="0" role="button" aria-label="${esc(aria)}" cx="${cx}" cy="${cy}" r="${isSelected ? 7 : 3.4}" fill="${isSelected ? "#f3f8fc" : "#b8cde0"}" opacity="${isSelected ? 1 : 0.2}"><title>${esc(aria)}</title></circle>`;
    })
    .join("");

  // 95% CI translucent band around actual yearly means
  const ciRows = rows.filter((r) => r.ciLow != null && r.ciHigh != null);
  let ciBand = "";
  if (ciRows.length >= 2) {
    const upper = ciRows.map((r) => `${xScale(r.year).toFixed(1)},${yScale(Math.min(yMax, r.ciHigh!)).toFixed(1)}`);
    const lower = ciRows
      .slice()
      .reverse()
      .map((r) => `${xScale(r.year).toFixed(1)},${yScale(Math.max(yMin, r.ciLow!)).toFixed(1)}`);
    ciBand = `<polygon points="${upper.join(" ")} ${lower.join(" ")}" fill="rgba(56,182,245,0.16)" stroke="none"/>`;
  }

  // Shaded divergence zone between CBS inflation and actual sparkling water (2021..2026)
  let gapRibbon = "";
  let inflationPath = "";
  let inflationNodes = "";
  let gapCallout = "";
  const inflRows = rows.filter((r) => r.cpiIndexed != null);
  if (showInflation && inflRows.length >= 2) {
    const divRows = inflRows.filter((r) => r.year >= 2021);
    if (divRows.length >= 2) {
      const topEdge = divRows.map((r) => `${xScale(r.year).toFixed(1)},${yScale(r.cpiIndexed!).toFixed(1)}`);
      const botEdge = divRows
        .slice()
        .reverse()
        .map((r) => `${xScale(r.year).toFixed(1)},${yScale(r.mean).toFixed(1)}`);
      gapRibbon = `<polygon points="${topEdge.join(" ")} ${botEdge.join(" ")}" fill="rgba(244,114,103,0.22)" stroke="none"/>`;
    }
    const dInfl = inflRows
      .map((r, i) => `${i === 0 ? "M" : "L"}${xScale(r.year).toFixed(1)},${yScale(r.cpiIndexed!).toFixed(1)}`)
      .join(" ");
    inflationPath = `<path d="${dInfl}" fill="none" stroke="#f47267" stroke-width="3.2" stroke-dasharray="7 5"/>`;

    const lastInfl = inflRows[inflRows.length - 1];
    const ex = xScale(lastInfl.year);
    const eyInfl = yScale(lastInfl.cpiIndexed!);
    const eyAct = yScale(lastInfl.mean);
    const gapAbs = Math.abs(lastInfl.mean - lastInfl.cpiIndexed!).toFixed(1);

    // Direct end-of-line labels placed inside the right gutter (ex + 12 .. width)
    // In SVG: direction="ltr" text-anchor="start" left-aligns numbers; direction="rtl" text-anchor="end" left-aligns Hebrew!
    inflationNodes =
      `<circle cx="${ex.toFixed(1)}" cy="${eyInfl.toFixed(1)}" r="5.5" fill="#f47267" stroke="#081726" stroke-width="2"/>` +
      `<text x="${(ex + 12).toFixed(1)}" y="${(eyInfl - 5).toFixed(1)}" direction="ltr" text-anchor="start" fill="#f47267" font-size="${fontSize}" font-weight="800" font-family="Heebo, Arial, sans-serif">${esc(shekelFixed(lastInfl.cpiIndexed!, 1))}</text>` +
      `<text x="${(ex + 12).toFixed(1)}" y="${(eyInfl + 16).toFixed(1)}" direction="rtl" text-anchor="end" fill="#f8b4ae" font-size="${compact ? 12 : 13}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "צמוד אינפלציה" : "צמוד לאינפלציה (+19.6%)"}</text>`;

    // Vertical gap bracket at 2026 + clean callout box anchored cleanly in open space above the 2021-2024 curve
    const midY2026 = (eyInfl + eyAct) / 2;
    const boxW = compact ? 168 : 206;
    const boxX = xScale(compact ? 2020.0 : 2020.9);
    const boxY = yScale(32.5);
    const leaderEndX = xScale(2024.4);
    const r2024 = inflRows.find((r) => r.year === 2024);
    const leaderEndY = r2024 && r2024.cpiIndexed != null ? yScale((r2024.cpiIndexed + r2024.mean) / 2) : midY2026;

    gapCallout =
      `<line x1="${ex.toFixed(1)}" y1="${(eyInfl + 7).toFixed(1)}" x2="${ex.toFixed(1)}" y2="${(eyAct - 7).toFixed(1)}" stroke="#f3f8fc" stroke-width="1.6" stroke-dasharray="2 2"/>` +
      `<line x1="${(boxX + boxW * 0.65).toFixed(1)}" y1="${(boxY + 26).toFixed(1)}" x2="${leaderEndX.toFixed(1)}" y2="${leaderEndY.toFixed(1)}" stroke="#f47267" stroke-width="1.4"/>` +
      `<circle cx="${leaderEndX.toFixed(1)}" cy="${leaderEndY.toFixed(1)}" r="3.2" fill="#f47267"/>` +
      `<rect x="${boxX.toFixed(1)}" y="${boxY.toFixed(1)}" width="${boxW}" height="26" fill="#081726" fill-opacity="0.95" stroke="#f47267" stroke-width="1.2"/>` +
      `<text x="${(boxX + boxW / 2).toFixed(1)}" y="${(boxY + 18).toFixed(1)}" direction="rtl" text-anchor="middle" fill="#f3f8fc" font-size="${compact ? 12 : 13}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? `${gapAbs} שקל מתחת למדד` : `פער 2026: ${gapAbs} שקל מתחת למדד`}</text>`;
  }

  // Actual yearly mean line + nodes
  const dActual = rows
    .map((r, i) => `${i === 0 ? "M" : "L"}${xScale(r.year).toFixed(1)},${yScale(r.mean).toFixed(1)}`)
    .join(" ");
  const actualPath = `<path d="${dActual}" fill="none" stroke="#38b6f5" stroke-width="3.4"/>`;
  const actualNodes = rows
    .map((r) => {
      const cx = xScale(r.year).toFixed(1);
      const cy = yScale(r.mean).toFixed(1);
      const tip = `${r.year}: ממוצע ${shekelFixed(r.mean, 1)} (n=${r.n})${r.cpiIndexed != null ? `, צמוד אינפלציה ${shekelFixed(r.cpiIndexed, 1)}` : ""}`;
      return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="#38b6f5" stroke="#081726" stroke-width="1.8"><title>${esc(tip)}</title></circle>`;
    })
    .join("");

  // Start anchor label (2014) and direct end-of-line label (2026)
  let directLabels = "";
  if (rows.length >= 2) {
    const first = rows[0];
    const last = rows[rows.length - 1];
    const sx = xScale(first.year);
    const sy = yScale(first.mean);
    const ex = xScale(last.year);
    const ey = yScale(last.mean);
    directLabels =
      `<text x="${(sx + 6).toFixed(1)}" y="${(sy - 17).toFixed(1)}" direction="ltr" text-anchor="start" fill="#f3f8fc" stroke="#081726" stroke-width="4" paint-order="stroke" font-size="${compact ? 12 : 13}" font-weight="700" font-family="Heebo, Arial, sans-serif">${first.year}: ${esc(shekelFixed(first.mean, 1))}</text>` +
      `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5.5" fill="#38b6f5" stroke="#081726" stroke-width="2"/>` +
      `<text x="${(ex + 12).toFixed(1)}" y="${(ey + 1).toFixed(1)}" direction="ltr" text-anchor="start" fill="#38b6f5" font-size="${fontSize}" font-weight="800" font-family="Heebo, Arial, sans-serif">${esc(shekelFixed(last.mean, 1))}</text>` +
      `<text x="${(ex + 12).toFixed(1)}" y="${(ey + 22).toFixed(1)}" direction="rtl" text-anchor="end" fill="#b8cde0" font-size="${compact ? 12 : 13}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "מוגז בפועל" : "מוגז בפועל (+8.7%)"}</text>`;
  }

  // Self-explanatory top inline SVG legend (RTL: text-anchor="start" starts at x and flows leftward)
  const legendRight = width - 16;
  let legend =
    `<line x1="${legendRight - 22}" y1="20" x2="${legendRight}" y2="20" stroke="#38b6f5" stroke-width="3.2"/>` +
    `<rect x="${legendRight - 22}" y="13" width="22" height="14" fill="rgba(56,182,245,0.22)"/>` +
    `<text x="${legendRight - 28}" y="25" direction="rtl" text-anchor="start" fill="#f3f8fc" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "מוגז בפועל (CI 95%)" : "ממוצע המוגז בפועל + רווח סמך 95%"}</text>`;

  if (showInflation) {
    const secondX = compact ? legendRight - 190 : legendRight - 298;
    legend +=
      `<line x1="${secondX - 22}" y1="20" x2="${secondX}" y2="20" stroke="#f47267" stroke-width="3" stroke-dasharray="6 4"/>` +
      `<text x="${secondX - 28}" y="25" direction="rtl" text-anchor="start" fill="#f8b4ae" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "קו האינפלציה (למ״ס)" : "אילו היה צמוד לאינפלציה (למ״ס)"}</text>`;
  }

  const svgLabel = showInflation
    ? "השוואה בגרף אחד: ממוצע המוגז הגדול בפועל (₪25.6 ל־₪27.9) מול מחיר צמוד לאינפלציה של הלמ״ס (₪25.6 ל־₪30.7) בשנים 2014 עד 2026"
    : "ממוצע מחיר המוגז הגדול השנתי עם רווח סמך 95% בשנים 2014 עד 2026 בציר ממוקד מ־20 עד 34 שקל";

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(svgLabel)}">
    ${grid.join("")}
    ${axisNote}
    ${bgDots}
    ${ciBand}
    ${gapRibbon}
    ${inflationPath}
    ${actualPath}
    ${actualNodes}
    ${inflationNodes}
    ${directLabels}
    ${gapCallout}
    ${legend}
  </svg>`;
}

function drawChart(): string {
  // Unified focused trend & inflation chart (does not start at 0, draws inflation directly on the same chart)
  if (state.step === "nominal" || state.step === "real" || state.series === "real") {
    const showInflation = state.step === "real" || state.series === "real";
    return drawFocusedInflationChart(showInflation);
  }

  const points = buildChartPoints(false);
  lastPoints = points;
  const trend = fitTrend(points);
  const { rows: yearly } = buildYearlySeries();

  const compact = window.innerWidth <= 720;
  const width = compact ? 580 : 860;
  const height = compact ? 380 : 465;
  const padL = compact ? 50 : 58;
  const padR = compact ? 18 : 26;
  const padT = compact ? 50 : 50;
  const padB = compact ? 48 : 54;
  const fontSize = 14;

  const xs = points.map((p) => p.x);
  const xMin = points.length ? Math.floor(Math.min(...xs)) - 0.35 : 2011.6;
  const xMax = 2027.2;
  // Focused scatter range (starts at ₪12, not ₪0, so the distribution is much clearer)
  const yMin = 12;
  const yMax = 48;

  const xScale = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (width - padL - padR);
  const yScale = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * (height - padT - padB);

  const grid: string[] = [];
  const yTicks = compact ? [15, 25, 35, 45] : [15, 20, 25, 30, 35, 40, 45];
  for (const y of yTicks) {
    const py = yScale(y);
    grid.push(
      `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${width - padR}" y2="${py.toFixed(1)}" stroke="rgba(184,205,224,0.18)" stroke-width="1"/>`,
      `<text x="${padL - 10}" y="${(py + 5).toFixed(1)}" direction="ltr" text-anchor="end" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">₪${y}</text>`,
    );
  }

  const yearsToDraw = compact ? [2012, 2016, 2020, 2024, 2026] : [2012, 2014, 2016, 2018, 2020, 2022, 2024, 2026];
  for (const year of yearsToDraw) {
    const px = xScale(year);
    grid.push(
      `<text x="${px.toFixed(1)}" y="${height - 24}" direction="ltr" text-anchor="middle" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">${year}</text>`,
    );
  }

  const axisNote = `<text x="${width - padR}" y="${height - 6}" direction="rtl" text-anchor="start" fill="#89a8c4" font-size="12" font-family="Heebo, Arial, sans-serif">ציר ממוקד: \u200E₪12 עד \u200E₪48 (כל נקודה = ביקורת אחת)</text>`;

  // Reference consensus line on step "all"
  let consensus = "";
  if (state.step === "all" && state.series !== "tone") {
    const y28 = yScale(28);
    consensus = `<line x1="${padL}" y1="${y28.toFixed(1)}" x2="${width - padR}" y2="${y28.toFixed(1)}" stroke="#38b6f5" stroke-width="1.85" stroke-dasharray="5 5"/>`;
  }

  // Subtle actual trend + CBS inflation reference lines on scatter/outliers views
  let refLines = "";
  const inflRows = yearly.filter((r) => r.cpiIndexed != null);
  if (inflRows.length >= 2 && state.step !== "tone") {
    const dInfl = inflRows
      .map((r, i) => `${i === 0 ? "M" : "L"}${xScale(r.year).toFixed(1)},${yScale(r.cpiIndexed!).toFixed(1)}`)
      .join(" ");
    const dAct = yearly
      .map((r, i) => `${i === 0 ? "M" : "L"}${xScale(r.year).toFixed(1)},${yScale(r.mean).toFixed(1)}`)
      .join(" ");
    refLines =
      `<path d="${dInfl}" fill="none" stroke="#f47267" stroke-width="2.2" stroke-dasharray="6 4" opacity="0.82"/>` +
      `<path d="${dAct}" fill="none" stroke="#38b6f5" stroke-width="2.4" opacity="0.88"/>`;
  }

  const limit = trend?.residual_se ? 2.5 * trend.residual_se : Infinity;
  const outlierLabels: string[] = [];

  const dots = points
    .map((p) => {
      const cx = xScale(p.x).toFixed(1);
      const cy = yScale(p.y).toFixed(1);
      const resid = trend ? p.y - (trend.intercept + trend.slope_ils_per_year * p.x) : 0;
      const isOutlier = trend != null && Math.abs(resid) > limit;
      const isSelected = state.selectedIdx === p.index;
      const fill = dotColor(p, state.step, state.series, isOutlier);
      const baseR = compact ? 4.6 : 4.2;
      const r = isSelected ? 7.8 : isOutlier && state.step === "outliers" ? 6.8 : baseR;
      const stroke = isSelected
        ? ` stroke="#f3f8fc" stroke-width="2.5"`
        : isOutlier
          ? ` stroke="#f3f8fc" stroke-width="1.5"`
          : "";
      const opacity = state.step === "outliers" && !isOutlier && !isSelected ? "0.38" : "0.92";

      if (state.step === "outliers" && isOutlier && (!compact || p.y >= 40 || p.y <= 15)) {
        const yOff = resid > 0 ? -12 : 21;
        const anchor = p.x > 2023 ? "start" : "middle";
        const shortName = placeName(p.row).split(",")[0];
        outlierLabels.push(
          `<text x="${cx}" y="${(Number(cy) + yOff).toFixed(1)}" text-anchor="${anchor}" direction="rtl" fill="#f3f8fc" stroke="#081726" stroke-width="4.5" paint-order="stroke" font-size="${fontSize}" font-weight="700" font-family="Heebo, Arial, sans-serif">${esc(shortName)} ${esc(shekel(p.y))}</text>`,
        );
      }

      const aria = `${placeName(p.row)}, ${formatDateHe(p.row.date)}, ${shekel(p.y)}`;
      return `<circle class="chart-dot" data-idx="${p.index}" tabindex="0" role="button" aria-label="${esc(aria)}" cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${opacity}"${stroke}><title>${esc(aria)}</title></circle>`;
    })
    .join("");

  let legend = "";
  const rightX = width - padR;
  if (state.series === "tone" || state.step === "tone") {
    const meanOf = (s: Sent) => {
      const ps = points.filter((p) => p.row.sent === s).map((p) => p.y);
      return ps.length ? shekelFixed(ps.reduce((a, b) => a + b, 0) / ps.length, 1) : "";
    };
    const gap = compact ? 156 : 196;
    const items = [
      { label: `חיובית (${meanOf("positive")})`, color: "#38b6f5", x: rightX - 6 },
      { label: `מעורבת (${meanOf("mixed")})`, color: "#e69d45", x: rightX - 6 - gap },
      { label: `קטילה (${meanOf("panned")})`, color: "#f47267", x: rightX - 6 - gap * 2 },
    ];
    legend = items
      .map(
        (it) =>
          `<circle cx="${it.x}" cy="20" r="5.5" fill="${it.color}"/>` +
          `<text x="${it.x - 11}" y="25" direction="rtl" text-anchor="start" fill="#f3f8fc" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">${esc(it.label)}</text>`,
      )
      .join("");
  } else if (state.step === "outliers") {
    const x2 = compact ? rightX - 208 : rightX - 245;
    const x3 = compact ? rightX - 318 : rightX - 390;
    legend =
      `<circle cx="${rightX - 6}" cy="20" r="5.5" fill="#f47267" stroke="#f3f8fc" stroke-width="1.4"/>` +
      `<text x="${rightX - 17}" y="25" direction="rtl" text-anchor="start" fill="#f3f8fc" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "חריגה (>2.5 SD)" : "חריגה מעל 2.5 סטיות תקן"}</text>` +
      `<line x1="${x2 - 18}" y1="20" x2="${x2}" y2="20" stroke="#38b6f5" stroke-width="2.6"/>` +
      `<text x="${x2 - 24}" y="25" direction="rtl" text-anchor="start" fill="#b8cde0" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">ממוצע</text>` +
      `<line x1="${x3 - 18}" y1="20" x2="${x3}" y2="20" stroke="#f47267" stroke-width="2.4" stroke-dasharray="5 4"/>` +
      `<text x="${x3 - 24}" y="25" direction="rtl" text-anchor="start" fill="#f8b4ae" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">אינפלציה</text>`;
  } else {
    // Chapter 1 ("all"): self-explanatory legend for consensus ₪28, actual mean, and CBS inflation
    const x2 = compact ? rightX - 210 : rightX - 256;
    const x3 = compact ? rightX - 344 : rightX - 424;
    legend =
      `<circle cx="${rightX - 6}" cy="20" r="5" fill="#38b6f5"/>` +
      `<text x="${rightX - 17}" y="25" direction="rtl" text-anchor="start" fill="#f3f8fc" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">${compact ? "הכי נפוץ: 28 שקל (80)" : "הכי נפוץ: \u200E₪28 (80 בקבוקים)"}</text>` +
      `<line x1="${x2 - 18}" y1="20" x2="${x2}" y2="20" stroke="#38b6f5" stroke-width="2.6"/>` +
      `<text x="${x2 - 24}" y="25" direction="rtl" text-anchor="start" fill="#b8cde0" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">ממוצע בפועל</text>` +
      `<line x1="${x3 - 18}" y1="20" x2="${x3}" y2="20" stroke="#f47267" stroke-width="2.4" stroke-dasharray="5 4"/>` +
      `<text x="${x3 - 24}" y="25" direction="rtl" text-anchor="start" fill="#f8b4ae" font-size="${compact ? 13 : 14}" font-weight="700" font-family="Heebo, Arial, sans-serif">קו האינפלציה</text>`;
  }

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="גרף כל 348 מחירי בקבוק המוגז הגדול בביקורות שגיא כהן (ציר ממוקד מ־12 עד 48 שקל)">
    ${grid.join("")}
    ${axisNote}
    ${consensus}
    ${refLines}
    ${dots}
    ${outlierLabels.join("")}
    ${legend}
  </svg>`;
}

function renderInspector(idx: number | null): void {
  const host = document.querySelector("#chart-inspector");
  if (!host) return;
  if (idx == null || !lastPoints[idx]) {
    const peak = [...lastPoints].sort((a, b) => b.nominal - a.nominal)[0];
    if (!peak) {
      host.innerHTML = `<span class="inspector-main">רחפו או לחצו על כל נקודה בגרף כדי לקרוא את פרטי הביקורת המקורית.</span>`;
      return;
    }
    host.innerHTML = `<span class="inspector-main">הקישו על כל נקודה בגרף לפרטי המסעדה והקישור ל״הארץ״. לדוגמה: <strong>${esc(placeName(peak.row))}</strong> (${esc(shekel(peak.nominal))}, ${esc(formatDateHe(peak.row.date))}).</span>`;
    return;
  }

  const p = lastPoints[idx];
  const r = p.row;
  const headline = cleanHeadline(r.meta?.title);
  const realNote = p.real != null ? ` (בשקלי ${analysis?.cpi.base_year ?? 2025}: ${shekel(p.real)})` : "";
  host.innerHTML = `<div class="inspector-main">
      <span class="inspector-title">${esc(placeName(r))} · ${esc(cityHeOf(r))} · ${esc(formatDateHe(r.date))} · ${esc(shekel(p.nominal))}${esc(realNote)} · סנטימנט: ${esc(toneHe(r.sent))}</span>
      ${headline ? `<span class="inspector-headline">״${esc(headline)}״</span>` : ""}
    </div>
    <div class="inspector-links">
      <button type="button" class="inspector-btn" data-load-idx="${idx}">בדיקה במחשבון</button>
      ${r.src ? `<a href="${esc(r.src)}" target="_blank" rel="noopener">לביקורת ב״הארץ״</a>` : ""}
    </div>`;

  host.querySelector<HTMLButtonElement>("[data-load-idx]")?.addEventListener("click", () => {
    loadRowIntoCalculator(r);
  });
}

function renderStatGrid(): string {
  if (!dataset) return "";
  const { rows } = buildYearlySeries();
  const r2014 = rows.find((r) => r.year === 2014);
  const latest = rows[rows.length - 1];
  const realTrend = fitTrend(buildChartPoints(true));

  const actual2026 = latest ? shekelFixed(latest.mean, 1) : "ללא";
  const infl2026 = latest?.cpiIndexed != null ? shekelFixed(latest.cpiIndexed, 1) : "ללא";
  const gap2026 = latest?.cpiIndexed != null ? shekelSigned(latest.mean - latest.cpiIndexed, 1) : "ללא";
  const nomPct = r2014 && latest ? Math.round(((latest.mean - r2014.mean) / r2014.mean) * 1000) / 10 : 8.7;
  const cpi2014 = annualCpi(2014);
  const cpiLatest = latest ? annualCpi(latest.year) : null;
  const cpiPct = cpi2014 && cpiLatest ? Math.round(((cpiLatest - cpi2014) / cpi2014) * 1000) / 10 : 19.6;

  const fig = (val: string, label: string, sub?: string) =>
    `<p><span class="tone-num num">${esc(val)}</span><span class="k">${esc(label)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</p>`;

  const realSlopeSub = realTrend
    ? `בשקלי 2025: ירידה ריאלית של ${shekelFixed(Math.abs(realTrend.slope_ils_per_year), 2)} בשנה (p < 0.001).`
    : "";

  return `<div class="figures">
    ${fig(dataset.counts.priced.toLocaleString("he-IL"), "בקבוקים מאומתים", `מתוך ${dataset.counts.reviews.toLocaleString("he-IL")} ביקורות בארכיון.`)}
    ${fig(actual2026, `ממוצע ${latest?.year ?? 2026} בפועל`, `חציון ${latest ? shekel(latest.median) : "₪28"} · עלייה של +${nomPct}% בלבד מ־2014.`)}
    ${fig(infl2026, "אילו היה צמוד לאינפלציה", `מדד המחירים לצרכן (למ״ס) עלה ב־+${cpiPct}% מ־2014.`)}
    ${fig(gap2026, "הפער מתחת לאינפלציה", realSlopeSub)}
  </div>`;
}

function renderCaveat(): void {
  if (!dataset) return;
  const host = document.querySelector("#caveat");
  if (!host) return;
  const priced = pricedRows();
  const unnamed = dataset.records.filter(noUnit).length;
  const compedN = dataset.records.filter(comped).length;
  host.textContent = `גילוי נאות סטטיסטי: המדד נשען על ${priced.length} מחירים מאומתים בשנים 2012 ו־2014 עד 2026 (בשנת 2013 נפתחו ארבע ביקורות אך אף אחת מהן לא נקבה במחיר הבקבוק). קו האינפלציה מעוגן לממוצע 2014 (השנה המלאה הראשונה, n = 24) ומוכפל בשינוי מדד המחירים לצרכן הכללי של הלמ״ס. ${unnamed} ביקורות נוספות מזכירות מוגז גדול בלי מחיר ליחידה, מהן ${compedN} שנספרות כהזמנה על חשבון הבית.`;
}

let manualLockScrollY: number | null = null;

function renderTrend(): void {
  if (!dataset) return;
  const controls = document.querySelector("#trend-controls");
  const chart = document.querySelector("#trend-chart");
  const stats = document.querySelector("#statgrid");
  const caption = document.querySelector("#stage-caption");
  if (!controls || !chart || !stats || !caption) return;

  caption.textContent = stageCaptionFor(state.step, state.series);

  controls.innerHTML = `<div class="seg" role="radiogroup" aria-label="תצוגת הגרף">
    <label><input type="radio" name="series" value="real" ${state.series === "real" ? "checked" : ""}/> מול האינפלציה</label>
    <label><input type="radio" name="series" value="nominal" ${state.series === "nominal" ? "checked" : ""}/> כל הבקבוקים</label>
    <label><input type="radio" name="series" value="tone" ${state.series === "tone" ? "checked" : ""}/> לפי סנטימנט</label>
  </div>`;

  controls.querySelectorAll<HTMLInputElement>('input[name="series"]').forEach((input) => {
    const applyChoice = () => {
      manualLockScrollY = window.scrollY;
      state.series = input.value as SeriesKey;
      if (state.series === "real") state.step = "real";
      else if (state.series === "tone") state.step = "tone";
      else state.step = "all";
      syncStepHighlights();
      renderTrend();
    };
    input.addEventListener("change", () => {
      if (input.checked) applyChoice();
    });
    input.addEventListener("click", () => {
      if (input.value === "nominal" && state.step !== "all") applyChoice();
    });
  });

  chart.innerHTML = drawChart();
  stats.innerHTML = renderStatGrid();
  renderCaveat();
  renderYears();
  renderInspector(state.selectedIdx);

  chart.querySelectorAll<SVGCircleElement>(".chart-dot").forEach((dot) => {
    const selectDot = () => {
      const idx = Number(dot.dataset.idx);
      if (Number.isFinite(idx)) {
        state.selectedIdx = idx;
        renderInspector(idx);
      }
    };
    dot.addEventListener("mouseenter", selectDot);
    dot.addEventListener("focus", selectDot);
    dot.addEventListener("click", () => {
      selectDot();
      renderTrend();
    });
    dot.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        selectDot();
        renderTrend();
      }
    });
  });
}

let mobileSwapTimer: number | null = null;

function syncStepHighlights(): void {
  document.querySelectorAll<HTMLElement>("#scrolly-steps .step").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.step === state.step);
  });

  const activeIdx = STEP_ORDER.indexOf(state.step);
  document.querySelectorAll<HTMLButtonElement>(".mobile-progress .m-seg").forEach((btn, idx) => {
    const isActive = idx === activeIdx;
    btn.classList.toggle("is-active", isActive);
    btn.classList.toggle("is-done", idx < activeIdx);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
  });

  const titleEl = document.querySelector<HTMLElement>("#mobile-step-title");
  const subEl = document.querySelector<HTMLElement>("#mobile-step-sub");
  const copyWrap = document.querySelector<HTMLElement>("#mobile-chapter-copy");
  const chapter = MOBILE_CHAPTERS[state.step];
  if (titleEl && subEl && chapter && titleEl.textContent !== chapter.title) {
    if (copyWrap && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (mobileSwapTimer) window.clearTimeout(mobileSwapTimer);
      copyWrap.classList.add("is-swapping");
      mobileSwapTimer = window.setTimeout(() => {
        titleEl.textContent = chapter.title;
        subEl.innerHTML = chapter.subHtml;
        copyWrap.classList.remove("is-swapping");
      }, 90);
    } else {
      titleEl.textContent = chapter.title;
      subEl.innerHTML = chapter.subHtml;
    }
  }
}

function activateStep(step: StepKey): void {
  if (state.step === step) return;
  state.step = step;
  if (step === "real") state.series = "real";
  else if (step === "tone") state.series = "tone";
  else state.series = "nominal";
  state.selectedIdx = null;
  syncStepHighlights();
  renderTrend();
}

function setupScrollytelling(): void {
  const scrollyEl = document.querySelector<HTMLElement>("#scrolly");
  const steps = Array.from(document.querySelectorAll<HTMLElement>("#scrolly-steps .step"));
  if (!steps.length || !scrollyEl) return;

  steps.forEach((stepEl) => {
    const trigger = () => {
      const key = stepEl.dataset.step as StepKey | undefined;
      if (key) activateStep(key);
    };
    stepEl.addEventListener("click", trigger);
    stepEl.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        trigger();
      }
    });
  });

  // Mobile progress segment tabs: tap any chapter to jump smoothly and activate it
  document.querySelectorAll<HTMLButtonElement>(".mobile-progress .m-seg").forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.step as StepKey | undefined;
      if (!key) return;
      manualLockScrollY = null;
      activateStep(key);
      if (window.innerWidth <= 960) {
        const rect = scrollyEl.getBoundingClientRect();
        const scrollyTop = window.scrollY + rect.top;
        const runway = Math.max(1, rect.height - window.innerHeight * 0.85);
        const targetY = scrollyTop + (idx / STEP_ORDER.length) * runway + 12;
        window.scrollTo({ top: Math.max(0, targetY - 64), behavior: "smooth" });
      }
    });
  });

  // Desktop (>960px): side-by-side IntersectionObserver
  const observer = new IntersectionObserver(
    (entries) => {
      if (window.innerWidth <= 960) return;
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const key = (visible.target as HTMLElement).dataset.step as StepKey | undefined;
      if (key) activateStep(key);
    },
    { rootMargin: "-25% 0px -45% 0px", threshold: [0.2, 0.5, 0.8] },
  );
  steps.forEach((el) => observer.observe(el));

  // Mobile (<=960px): deterministic scroll-progress driver while chart stays sticky
  let ticking = false;
  const updateMobileStepFromScroll = () => {
    ticking = false;
    if (window.innerWidth > 960) return;
    if (manualLockScrollY != null && Math.abs(window.scrollY - manualLockScrollY) < 48) {
      return;
    }
    manualLockScrollY = null;

    const rect = scrollyEl.getBoundingClientRect();
    const runway = Math.max(1, rect.height - window.innerHeight * 0.85);
    const offset = -rect.top + 64;
    if (offset <= 0) {
      activateStep(STEP_ORDER[0]);
      return;
    }
    if (offset >= runway) {
      activateStep(STEP_ORDER[STEP_ORDER.length - 1]);
      return;
    }
    const ratio = offset / runway;
    const idx = Math.min(STEP_ORDER.length - 1, Math.max(0, Math.floor(ratio * STEP_ORDER.length)));
    activateStep(STEP_ORDER[idx]);
  };

  window.addEventListener(
    "scroll",
    () => {
      if (window.innerWidth > 960 || ticking) return;
      ticking = true;
      requestAnimationFrame(updateMobileStepFromScroll);
    },
    { passive: true },
  );

  // Re-render SVG cleanly when crossing mobile/desktop breakpoint
  const mq = window.matchMedia("(max-width: 720px)");
  mq.addEventListener("change", () => renderTrend());
}

function renderYears(): void {
  if (!dataset) return;
  const host = document.querySelector("#years-table");
  const note = document.querySelector("#years-note");
  if (!host || !note) return;

  const { anchor2014, cpi2014 } = buildYearlySeries();
  const byYear = new Map<number, { n: number; prices: number[] }>();
  for (const row of dataset.records) {
    if (!row.date) continue;
    const year = Number(row.date.slice(0, 4));
    const bucket = byYear.get(year) ?? { n: 0, prices: [] };
    bucket.n += 1;
    if (row.price != null) bucket.prices.push(row.price);
    byYear.set(year, bucket);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  note.textContent = `החציונים, הממוצעים ורווחי הסמך (95% CI לפי התפלגות t עם n−1 דרגות חופש) מחושבים מביקורות עם מחיר מאומת. העמודה ״צמוד אינפלציה״ מראה כמה היה עולה בקבוק ממוצע מ־2014 (${anchor2014 != null ? shekelFixed(anchor2014, 1) : "₪25.6"}) לפי מדד המחירים לצרכן של הלמ״ס.`;

  const rows = years
    .map((year) => {
      const b = byYear.get(year);
      const prices = b?.prices ?? [];
      const med = prices.length ? shekel(medianOf(prices)) : "אין";
      const mean = prices.length ? shekel(prices.reduce((s, v) => s + v, 0) / prices.length) : "אין";
      const ci = meanCi95(prices);
      const ciText = ci ? `${shekelFixed(ci.low, 1)} עד ${shekelFixed(ci.high, 1)}` : "אין";
      const cpiY = year >= 2014 ? annualCpi(year) : null;
      const inflVal = anchor2014 != null && cpi2014 && cpiY ? shekelFixed(anchor2014 * (cpiY / cpi2014), 1) : "אין";
      return `<tr>
        <td class="num">${year}</td>
        <td class="num">${b?.n ?? 0}</td>
        <td class="num">${prices.length}</td>
        <td class="num">${esc(med)}</td>
        <td class="num">${esc(mean)}</td>
        <td class="num">${esc(ciText)}</td>
        <td class="num">${esc(inflVal)}</td>
      </tr>`;
    })
    .join("");

  host.innerHTML = `<table class="year-table">
    <caption class="sr-only">ביקורות, מחירי מוגז גדול, רווחי סמך 95% ומחיר צמוד אינפלציה לפי שנה</caption>
    <thead><tr><th>שנה</th><th>ביקורות</th><th>עם מחיר</th><th>חציון</th><th>ממוצע בפועל</th><th>רווח סמך 95% (CI)</th><th>צמוד אינפלציה</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

/* ===== Viral Receipt Calculator + PNG Card Generator ===== */

type ReceiptEval = {
  place: string;
  price: number;
  city: string;
  year: number;
  percentile: number;
  cheaperCount: number;
  total: number;
  diffMedian: number;
  real2014: number | null;
  twin: WaterRecord | null;
  verdict: string;
};

function verdictForPrice(price: number, percentile: number): string {
  if (price <= 18) {
    return "מציאה נדירה בנוף המקומי. בדקו בנימוס אם המלצר לא מילא לכם ברז עם לימון.";
  }
  if (price <= 23) {
    return "מחיר הוגן להפליא, כמעט רומנטי. שגיא היה מסיים את הערב רגוע יותר מהרגיל.";
  }
  if (price <= 26) {
    return "בול על החציון ההיסטורי של המדד. בלי יומרות, בלי הפתעות, בדיוק כמו שצריך.";
  }
  if (price <= 29) {
    return "בלב הקונצנזוס התל אביבי. 28 שקל היא המטבע הרשמי של המים המוגזים בישראל.";
  }
  if (price <= 35) {
    return `יקר יותר מ־${percentile}% מהבקבוקים בעשור האחרון. כדאי שהמנות הראשונות יצדיקו את התמחור.`;
  }
  if (price <= 41) {
    return "נכנסתם לטריטוריית הקטילות של שגיא כהן. באזור הזה המים כבר עולים כמו קינוח.";
  }
  return "מחיר שמאתגר את השיא של מלון המלך דוד. שגיא כבר משחיז את העיפרון לשורת הסיכום.";
}

function computeReceipt(): ReceiptEval {
  const placeInput = document.querySelector<HTMLInputElement>("#calc-place");
  const priceInput = document.querySelector<HTMLInputElement>("#calc-price");
  const citySelect = document.querySelector<HTMLSelectElement>("#calc-city");
  const yearSelect = document.querySelector<HTMLSelectElement>("#calc-year");

  const place = (placeInput?.value.trim() || "המסעדה שלכם").slice(0, 42);
  const price = Math.max(12, Math.min(55, Number(priceInput?.value || 32)));
  const city = citySelect?.value || "תל אביב";
  const year = Number(yearSelect?.value || 2026);

  const priced = pricedRows();
  const total = priced.length || 348;
  const cheaperCount = priced.filter((r) => (r.price ?? 0) < price).length;
  const percentile = Math.round((cheaperCount / total) * 100);
  const median = priced.length ? medianOf(priced.map((r) => r.price ?? 26)) : 26;
  const diffMedian = price - median;
  const real2014 = realShekels(price, `${year}-06-15`, 2014);

  let twin: WaterRecord | null = null;
  if (priced.length) {
    const exact = priced.filter((r) => r.price === price);
    const pool = exact.length ? exact : priced;
    twin = [...pool].sort((a, b) => {
      const da = Math.abs((a.price ?? 0) - price);
      const db = Math.abs((b.price ?? 0) - price);
      if (da !== db) return da - db;
      return (b.date ?? "").localeCompare(a.date ?? "");
    })[0];
  }

  return {
    place,
    price,
    city,
    year,
    percentile,
    cheaperCount,
    total,
    diffMedian,
    real2014,
    twin,
    verdict: verdictForPrice(price, percentile),
  };
}

function updateReceiptUI(): void {
  const ev = computeReceipt();
  const out = document.querySelector("#calc-price-out");
  const rcMeta = document.querySelector("#rc-meta");
  const rcPlace = document.querySelector("#rc-place");
  const rcPrice = document.querySelector("#rc-price");
  const rcFill = document.querySelector<HTMLElement>("#rc-meter-fill");
  const rcPct = document.querySelector("#rc-percentile");
  const rcDiff = document.querySelector("#rc-diff");
  const rcReal = document.querySelector("#rc-real2014");
  const rcTwin = document.querySelector("#rc-twin");
  const rcVerdict = document.querySelector("#rc-verdict");
  const sharePre = document.querySelector("#receipt-share-text");

  if (out) out.textContent = shekel(ev.price);
  if (rcMeta) rcMeta.textContent = `${ev.city}, ${ev.year}`;
  if (rcPlace) rcPlace.textContent = ev.place;
  if (rcPrice) rcPrice.textContent = shekel(ev.price);
  if (rcFill) {
    const ratio = Math.max(0.05, Math.min(1, ev.percentile / 100));
    rcFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
  }
  if (rcPct) {
    rcPct.textContent =
      ev.percentile >= 99
        ? `שיא נדיר: יקר יותר מ־${ev.cheaperCount} מתוך ${ev.total} בקבוקים במדד`
        : ev.percentile <= 2
          ? `תחתית המדד: זול יותר מ־${100 - ev.percentile}% מהבקבוקים של שגיא כהן`
          : `אחוזון ${ev.percentile}: יקר יותר מ־${ev.cheaperCount} מתוך ${ev.total} בקבוקים במדד`;
  }
  if (rcDiff) {
    rcDiff.textContent = ev.diffMedian === 0 ? "בדיוק בחציון" : shekelSigned(ev.diffMedian, 0);
  }
  if (rcReal) {
    rcReal.textContent = ev.real2014 != null ? shekel(ev.real2014) : "ללא נתון";
  }
  if (rcTwin) {
    if (ev.twin) {
      const yr = ev.twin.date?.slice(0, 4) ?? "";
      const txt = `${placeName(ev.twin)} (${yr}, ${shekel(ev.twin.price ?? 0)})`;
      rcTwin.innerHTML = ev.twin.src
        ? `<a href="${esc(ev.twin.src)}" target="_blank" rel="noopener">${esc(txt)}</a>`
        : esc(txt);
    } else {
      rcTwin.textContent = "ללא";
    }
  }
  if (rcVerdict) rcVerdict.textContent = ev.verdict;
  if (sharePre) {
    const twinLine = ev.twin ? `תאום בארכיון: ${placeName(ev.twin)} (${shekel(ev.twin.price ?? 0)})` : "";
    sharePre.textContent = [
      `מדד המוגז הגדול | ${ev.place} (${ev.city})`,
      `מוגז גדול: ${shekel(ev.price)} (אחוזון ${ev.percentile} מול 348 ביקורות של שגיא כהן ב״הארץ״)`,
      ev.verdict,
      twinLine,
      "https://avielmak.github.io/MugazGadol/",
    ]
      .filter(Boolean)
      .join("\n");
  }
}

function loadRowIntoCalculator(row: WaterRecord): void {
  const placeInput = document.querySelector<HTMLInputElement>("#calc-place");
  const priceInput = document.querySelector<HTMLInputElement>("#calc-price");
  const citySelect = document.querySelector<HTMLSelectElement>("#calc-city");
  const yearSelect = document.querySelector<HTMLSelectElement>("#calc-year");

  if (placeInput) placeInput.value = placeName(row);
  if (priceInput && row.price != null) {
    priceInput.value = String(Math.max(12, Math.min(55, Math.round(row.price))));
  }
  if (citySelect) {
    const cityHe = cityHeOf(row);
    const hasOpt = Array.from(citySelect.options).some((o) => o.value === cityHe);
    citySelect.value = hasOpt ? cityHe : "אחר";
  }
  if (yearSelect && row.date) {
    const yr = row.date.slice(0, 4);
    const hasYr = Array.from(yearSelect.options).some((o) => o.value === yr);
    if (hasYr) yearSelect.value = yr;
  }
  updateReceiptUI();
  document.querySelector("#receipt")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(/\s+/);
  let line = "";
  let curY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = word;
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

type GeneratedReceiptPng = {
  blob: Blob;
  file: File;
  filename: string;
  ev: ReceiptEval;
};

async function renderReceiptPng(): Promise<GeneratedReceiptPng | null> {
  if ("fonts" in document && document.fonts.status !== "loaded") {
    await document.fonts.ready;
  }
  const ev = computeReceipt();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deep Haaretz midnight navy backdrop
  const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, "#081726");
  grad.addColorStop(1, "#0f2438");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle cyan-blue mineral bubbles
  const bubbles: [number, number, number, number][] = [
    [130, 180, 18, 0.16],
    [180, 260, 8, 0.22],
    [950, 210, 14, 0.18],
    [920, 1180, 22, 0.14],
    [170, 1150, 12, 0.18],
    [860, 1240, 9, 0.2],
    [260, 1220, 6, 0.24],
  ];
  for (const [bx, by, br, alpha] of bubbles) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(56, 182, 245, ${alpha})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.direction = "rtl";
  ctx.textAlign = "right";

  // Top poster title
  ctx.fillStyle = "#f3f8fc";
  ctx.font = '900 74px "Frank Ruhl Libre", serif';
  ctx.fillText("מדד המוגז הגדול", 990, 138);

  ctx.fillStyle = "#38b6f5";
  ctx.font = '700 28px "Heebo", sans-serif';
  ctx.fillText("מחווה מבוססת נתונים לביקורות שגיא כהן ב״הארץ״", 990, 190);

  // Crisp editorial paper receipt card
  const rx = 90;
  const ry = 248;
  const rw = 900;
  const rh = 930;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(rx, ry, rw, rh);

  // Haaretz cyan top accent bar and double broadsheet bottom rule
  ctx.fillStyle = "#0076b6";
  ctx.fillRect(rx, ry, rw, 10);
  ctx.fillStyle = "#0a1929";
  ctx.fillRect(rx, ry + rh - 16, rw, 2);
  ctx.fillRect(rx, ry + rh - 8, rw, 8);

  // Header inside receipt
  ctx.fillStyle = "#0076b6";
  ctx.font = '900 30px "Frank Ruhl Libre", serif';
  ctx.textAlign = "right";
  ctx.fillText("החשבון", rx + rw - 54, ry + 78);

  ctx.fillStyle = "#3d566e";
  ctx.font = '500 26px "Heebo", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText(`${ev.city}, ${ev.year}`, rx + 54, ry + 78);

  ctx.strokeStyle = "rgba(10, 25, 41, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rx + 54, ry + 104);
  ctx.lineTo(rx + rw - 54, ry + 104);
  ctx.stroke();

  // Restaurant Name
  ctx.textAlign = "right";
  ctx.fillStyle = "#0a1929";
  ctx.font = '900 62px "Frank Ruhl Libre", serif';
  const afterNameY = wrapCanvasText(ctx, ev.place, rx + rw - 54, ry + 190, rw - 108, 72);

  // Dashed price row
  const lineY = Math.max(afterNameY + 18, ry + 265);
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = "rgba(10, 25, 41, 0.35)";
  ctx.beginPath();
  ctx.moveTo(rx + 54, lineY);
  ctx.lineTo(rx + rw - 54, lineY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rx + 54, lineY + 110);
  ctx.lineTo(rx + rw - 54, lineY + 110);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#0a1929";
  ctx.font = '500 34px "Heebo", sans-serif';
  ctx.textAlign = "right";
  ctx.fillText("מוגז גדול (בקבוק אחד)", rx + rw - 54, lineY + 68);

  ctx.save();
  ctx.direction = "ltr";
  ctx.fillStyle = "#0076b6";
  ctx.font = '900 72px "Frank Ruhl Libre", serif';
  ctx.textAlign = "left";
  ctx.fillText(`₪${ev.price}`, rx + 54, lineY + 76);
  ctx.restore();

  // Percentile bar
  const barY = lineY + 158;
  const barW = rw - 108;
  ctx.fillStyle = "#f1f6fa";
  ctx.fillRect(rx + 54, barY, barW, 20);

  const fillW = Math.max(24, Math.round(barW * (ev.percentile / 100)));
  const barGrad = ctx.createLinearGradient(rx + rw - 54, 0, rx + 54, 0);
  barGrad.addColorStop(0, "#0076b6");
  barGrad.addColorStop(1, "#c4362c");
  ctx.fillStyle = barGrad;
  ctx.fillRect(rx + rw - 54 - fillW, barY, fillW, 20);

  ctx.textAlign = "right";
  ctx.fillStyle = "#0a1929";
  ctx.font = '700 30px "Heebo", sans-serif';
  ctx.fillText(
    `אחוזון ${ev.percentile}: יקר יותר מ־${ev.cheaperCount} מתוך ${ev.total} בקבוקים במדד`,
    rx + rw - 54,
    barY + 66,
  );

  // Key comparison facts
  const factsY = barY + 128;
  ctx.fillStyle = "#3d566e";
  ctx.font = '500 24px "Heebo", sans-serif';
  const twinText = ev.twin ? `${placeName(ev.twin)} (${shekel(ev.twin.price ?? 0)})` : "ללא";
  const real2014Text = ev.real2014 != null ? shekel(ev.real2014) : "ללא";
  ctx.fillText(
    `שווי בשקלי 2014: ${real2014Text}   |   תאום בארכיון: ${twinText}`,
    rx + rw - 54,
    factsY,
  );

  // Verdict
  ctx.fillStyle = "#0a1929";
  ctx.font = '700 36px "Frank Ruhl Libre", serif';
  wrapCanvasText(ctx, ev.verdict, rx + rw - 54, factsY + 84, rw - 108, 52);

  // Footer inside receipt
  ctx.fillStyle = "#3d566e";
  ctx.font = '500 23px "Heebo", sans-serif';
  ctx.fillText("מבוסס על 348 בקבוקים מאומתים בביקורות שגיא כהן ב״הארץ״", rx + rw - 54, ry + rh - 44);

  // Outer attribution
  ctx.fillStyle = "#38b6f5";
  ctx.font = '700 26px "Heebo", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("avielmak.github.io/MugazGadol", 540, 1265);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), "image/png");
  });
  if (!blob) return null;

  const filename = `mugaz-gadol-${ev.price}nis.png`;
  const file = new File([blob], filename, { type: "image/png" });
  return { blob, file, filename, ev };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

let shareStatusTimer: number | null = null;

function setShareStatus(message: string): void {
  const el = document.querySelector<HTMLElement>("#share-status");
  if (!el) return;
  if (shareStatusTimer) window.clearTimeout(shareStatusTimer);
  el.textContent = message;
  shareStatusTimer = window.setTimeout(() => {
    el.textContent = "";
  }, 6000);
}

async function downloadReceiptPng(): Promise<void> {
  const generated = await renderReceiptPng();
  if (!generated) return;
  triggerBlobDownload(generated.blob, generated.filename);
  setShareStatus("כרטיס ה־PNG הורד למכשיר.");
}

async function shareReceiptToWhatsApp(): Promise<void> {
  const generated = await renderReceiptPng();
  if (!generated) return;
  const shareText = document.querySelector("#receipt-share-text")?.textContent?.trim() ?? "";

  // Mobile & browsers with Web Share API Level 2 (files): share the actual PNG image directly to WhatsApp
  if (typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    const withText: ShareData = {
      files: [generated.file],
      title: `מדד המוגז הגדול | ${generated.ev.place}`,
      text: shareText,
    };
    const fileOnly: ShareData = { files: [generated.file] };

    if (navigator.canShare(withText) || navigator.canShare(fileOnly)) {
      try {
        await navigator.share(navigator.canShare(withText) ? withText : fileOnly);
        setShareStatus("תמונת ה־PNG נשלחה לשיתוף.");
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Some mobile browsers reject combining files + text; retry with the PNG file alone
        if (navigator.canShare(fileOnly)) {
          try {
            await navigator.share(fileOnly);
            setShareStatus("תמונת ה־PNG נשלחה לשיתוף.");
            return;
          } catch (retryErr) {
            if (retryErr instanceof DOMException && retryErr.name === "AbortError") return;
          }
        }
      }
    }
  }

  // Desktop fallback: copy the PNG image to clipboard (or download it) and open WhatsApp Web
  let copiedImage = false;
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": generated.blob })]);
      copiedImage = true;
    } catch {
      copiedImage = false;
    }
  }

  if (!copiedImage) {
    triggerBlobDownload(generated.blob, generated.filename);
  }

  const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");

  setShareStatus(
    copiedImage
      ? "תמונת ה־PNG הועתקה ללוח ווואטסאפ נפתח. הדביקו (Ctrl+V / Cmd+V) לשליחת התמונה."
      : "תמונת ה־PNG הורדה ווואטסאפ נפתח. צרפו את הקובץ לצ׳אט.",
  );
}

/* Copy Button (Modern Web Guidance: Invoker Commands + fallback + role="status") */
const copyTimers = new WeakMap<HTMLElement, number>();
let lastCopyMessage = "";

function reportCopy(button: HTMLElement, ok: boolean): void {
  const tip = button.nextElementSibling as HTMLElement | null;
  if (!tip) return;
  const prevTimer = copyTimers.get(button);
  if (prevTimer) window.clearTimeout(prevTimer);
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let message = ok ? "הועתק ללוח" : "העתקה נכשלה";
  if (message === lastCopyMessage) message += "\u00A0";
  lastCopyMessage = message;
  tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  requestAnimationFrame(() => {
    tip.textContent = message;
  });
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      tip.textContent = "";
    }, 2200),
  );
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

async function handleCopy(button: HTMLElement, target: HTMLElement): Promise<void> {
  const text = target.textContent?.trim() ?? "";
  if (!text) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (!legacyCopy(text)) {
      throw new Error("copy failed");
    }
    reportCopy(button, true);
  } catch {
    if (legacyCopy(text)) reportCopy(button, true);
    else reportCopy(button, false);
  }
}

function setupCopyAndShare(): void {
  if ("CommandEvent" in window) {
    document.addEventListener(
      "command",
      (event: Event) => {
        const ce = event as Event & { command?: string; source?: HTMLElement };
        if (ce.command === "--copy" && ce.source && event.target instanceof HTMLElement) {
          void handleCopy(ce.source, event.target);
        }
      },
      true,
    );
  } else {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented) return;
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[command="--copy"]');
      if (!btn) return;
      const targetId = btn.getAttribute("commandfor");
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) void handleCopy(btn, target);
    });
  }

  document.querySelector("#btn-share-whatsapp")?.addEventListener("click", () => {
    void shareReceiptToWhatsApp();
  });

  document.querySelector("#btn-download-card")?.addEventListener("click", () => {
    void downloadReceiptPng();
  });
}

function setupCalculator(): void {
  const placeInput = document.querySelector<HTMLInputElement>("#calc-place");
  const priceInput = document.querySelector<HTMLInputElement>("#calc-price");
  const citySelect = document.querySelector<HTMLSelectElement>("#calc-city");
  const yearSelect = document.querySelector<HTMLSelectElement>("#calc-year");
  const presetSelect = document.querySelector<HTMLSelectElement>("#calc-preset");

  [placeInput, priceInput, citySelect, yearSelect].forEach((el) => {
    el?.addEventListener("input", updateReceiptUI);
    el?.addEventListener("change", updateReceiptUI);
  });

  presetSelect?.addEventListener("change", () => {
    if (!presetSelect.value) return;
    const [p, pr, c, y] = presetSelect.value.split("|");
    if (placeInput && p) placeInput.value = p;
    if (priceInput && pr) priceInput.value = pr;
    if (citySelect && c) citySelect.value = c;
    if (yearSelect && y) yearSelect.value = y;
    updateReceiptUI();
  });

  updateReceiptUI();
}

/* ===== Tone & Incidents ===== */

function renderToneAndIncidents(): void {
  if (!dataset) return;
  const bars = document.querySelector("#bars");
  const cases = document.querySelector("#cases");
  if (!bars || !cases) return;

  const counts = { positive: 0, mixed: 0, panned: 0, unknown: 0 };
  const pricesByTone: Record<string, number[]> = { positive: [], mixed: [], panned: [], unknown: [] };
  for (const row of dataset.records) {
    const key = row.sent ?? "unknown";
    counts[key] += 1;
    if (row.price != null) pricesByTone[key].push(row.price);
  }

  const rows = [
    { key: "positive", name: "חיובית", n: counts.positive },
    { key: "mixed", name: "מעורבת", n: counts.mixed },
    { key: "panned", name: "קטילה", n: counts.panned },
    { key: "unknown", name: "לא הוגדר", n: counts.unknown },
  ];
  const total = dataset.counts.reviews || 1;
  bars.innerHTML = rows
    .map((r) => {
      const width = Math.max(r.n > 0 ? 3 : 0, Math.round((r.n / total) * 100));
      const ps = pricesByTone[r.key];
      const avg = ps.length ? ` · ממוצע ${shekel(ps.reduce((s, v) => s + v, 0) / ps.length)}` : "";
      return `<div class="barrow">
        <span class="bar-name">${r.name}</span>
        <span class="bartrack" role="img" aria-label="${r.name}: ${r.n} ביקורות"><span class="barfill ${r.key}" style="--w:${width}%"></span></span>
        <span class="bar-meta num"><strong>${r.n}</strong>${esc(avg)}</span>
      </div>`;
    })
    .join("");

  const mentions = dataset.records.filter((r) => r.price == null && (r.evidence || unserved(r)));
  const blocks: string[] = [];

  for (const row of mentions) {
    if (/מסתתר/.test(row.evidence ?? "")) {
      blocks.push(`<article class="incident">
        <h3>המוגז הגדול שמסתתר בטור</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))}</p>
        <p class="incident-quote">״${esc(row.evidence)}״</p>
        <p>הטור עצמו אתגר את קוראי ״הארץ״ לחפש את המוגז הגדול ולצבוע בצבעים עליזים. חיפשנו. הבקבוק עדיין מסתתר, ובלי תג מחיר.</p>
      </article>`);
    } else if (comped(row)) {
      blocks.push(`<article class="incident">
        <h3>${esc(placeName(row))}: אפס שקלים עם כוכבית</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))} · ${esc(cityHeOf(row))}</p>
        ${row.evidence ? `<p class="incident-quote">״${esc(row.evidence)}״</p>` : ""}
        <p>החשבון הדפיס 0 שקל עם כוכבית. המדד מתייחס לכך כפינוק על חשבון הבית, לא כמחיר שוק של 0 שקלים.</p>
      </article>`);
    } else if (/שכחו לחייב/.test(row.evidence ?? "")) {
      blocks.push(`<article class="incident">
        <h3>${esc(placeName(row))}: שכחו לחייב</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))} · ${esc(cityHeOf(row))}</p>
        <p class="incident-quote">״${esc(row.evidence)}״</p>
        <p>הבקבוק הגיע לשולחן, הופיע בחשבון המודפס של שגיא כהן, ונשמט מהקופה. המחיר האמיתי נשאר תעלומה.</p>
      </article>`);
    } else if (/נכלל במחיר/.test(row.evidence ?? "")) {
      blocks.push(`<article class="incident">
        <h3>${esc(placeName(row))}: כלול בארוחת הטעימות</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))} · ${esc(cityHeOf(row))}</p>
        <p class="incident-quote">״${esc(row.evidence)}״</p>
        <p>בארוחת הטעימות המים המוגזים נכללו במחיר הכולל, ולכן אי אפשר לפרק מהם מחיר לבקבוק בודד.</p>
      </article>`);
    } else if (/X2|x2/.test(row.evidence ?? "")) {
      blocks.push(`<article class="incident">
        <h3>${esc(placeName(row))}: שני בקבוקים במחיר אחד</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))} · ${esc(cityHeOf(row))}</p>
        <p class="incident-quote">״${esc(row.evidence)}״</p>
        <p>שני בקבוקים נרשמו יחד ב־52 שקל. מטעמי טהרנות מתודולוגית המדד מסרב לחלק בשתיים כשמחיר היחידה לא צוין.</p>
      </article>`);
    } else {
      blocks.push(`<article class="incident">
        <h3>${esc(placeName(row))}: הבקבוק בלי המספר</h3>
        <p class="incident-date">${esc(formatDateHe(row.date))} · ${esc(cityHeOf(row))}</p>
        <p>הביקורת מציינת שהוזמן מוגז גדול, אך בגרסה הציבורית של הטקסט לא נלכד מספר שקלי לצידו.</p>
      </article>`);
    }
  }

  blocks.push(`<article class="incident">
    <h3>אחוז הטיפ: בלתי ניתן לחישוב</h3>
    <p>כאשר מופיע מספר שני ליד הביקורת, מדובר לרוב במחיר מנה מומלצת ולא בתשר. בלי סכום חשבון סופי ובלי שורת טיפ עקבית, המדד נמנע מחישוב אחוזי תשר מתוך עיקרון.</p>
  </article>`);

  cases.innerHTML = blocks.join("");
}

/* ===== Cities Spread ===== */

function renderCities(): void {
  if (!dataset) return;
  const host = document.querySelector("#cities-root");
  if (!host) return;

  const buckets = new Map<string, WaterRecord[]>();
  for (const row of dataset.records) {
    const city = cityHeOf(row);
    const list = buckets.get(city) ?? [];
    list.push(row);
    buckets.set(city, list);
  }
  const cities = [...buckets.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "he"));
  const top = cities.slice(0, 12);
  const rest = cities.length - top.length;
  const max = top[0]?.[1].length ?? 1;

  const rows = top
    .map(([city, list]) => {
      const width = Math.max(4, Math.round((list.length / max) * 100));
      const pricedHere = list.filter((r) => r.price != null);
      const countText = pricedHere.length === 1 ? "מחיר אחד" : `${pricedHere.length} מחירים`;
      const avg = pricedHere.length
        ? `<span class="sub">ממוצע ${esc(shekel(pricedHere.reduce((s, r) => s + (r.price ?? 0), 0) / pricedHere.length))} (${countText})</span>`
        : `<span class="sub">ללא מחיר מאומת</span>`;
      return `<div class="city">
        <span class="city-name">${esc(city)}</span>
        <span class="city-bar" aria-hidden="true"><span style="--w:${width}%"></span></span>
        <span class="num">${list.length} ביקורות${avg}</span>
      </div>`;
    })
    .join("");

  const more = rest > 0 ? `<p class="muted">ועוד ${rest} יישובים נוספים ברחבי הארץ.</p>` : "";
  host.innerHTML = `<p class="prose">התפלגות הביקורות לפי עיר, כולל מחיר ממוצע של מוגז גדול בכל עיר שבה נמצאו בקבוקים מאומתים. תל אביב שולטת בנפח, אך ירושלים והרצליה מובילות בממוצע למחיר הבקבוק.</p>
    <div class="city-list">${rows}</div>
    ${more}`;
}

/* ===== Full Searchable Hebrew Ledger ===== */

function passesLedger(row: WaterRecord): boolean {
  if (state.filter === "water" && !inIndex(row)) return false;
  if (state.filter === "priced" && row.price == null) return false;
  if (state.filter === "mention" && !row.evidence) return false;
  if (state.filter === "missing" && row.price != null) return false;
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    row.he,
    row.tr,
    cityHeOf(row),
    row.loc,
    row.meta?.title,
    row.evidence,
    row.date,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function compareLedger(a: WaterRecord, b: WaterRecord): number {
  const dir = state.dir;
  const key = state.sort;
  const val = (r: WaterRecord): string | number | null => {
    if (key === "he") return placeName(r);
    if (key === "loc") return cityHeOf(r);
    if (key === "sent") return toneHe(r.sent);
    if (key === "price") return r.price;
    return decYear(r.date);
  };
  const av = val(a);
  const bv = val(b);
  if (av == null && bv == null) return 0;
  if (av == null) return 1;
  if (bv == null) return -1;
  if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
  return String(av).localeCompare(String(bv), "he") * dir;
}

function renderLedger(): void {
  if (!dataset) return;
  const host = document.querySelector("#ledger-root");
  if (!host) return;
  const count = document.querySelector("#nrows");
  if (count) count.textContent = dataset.records.filter(inIndex).length.toLocaleString("he-IL");

  const rows = dataset.records.filter(passesLedger).sort(compareLedger);
  const pageSize = 35;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  if (state.page > pages) state.page = pages;
  if (state.page < 1) state.page = 1;
  const view = rows.slice((state.page - 1) * pageSize, state.page * pageSize);

  const body = view
    .map((row, idx) => {
      const name = placeName(row);
      const headline = cleanHeadline(row.meta?.title);
      const subLine = headline ? `<span class="sub">${esc(headline)}</span>` : "";
      const evLine = row.price == null && row.evidence ? `<span class="sub">״${esc(row.evidence)}״</span>` : "";
      const waterClass = row.price != null ? "num price-cell" : "quiet";
      const toneClass = row.sent ? `tone-cell-${row.sent}` : "quiet";
      const calcAction =
        row.price != null
          ? `<button type="button" class="row-calc-btn" data-view-idx="${idx}">למחשבון</button>`
          : "";
      return `<tr>
        <td>
          ${row.src ? `<a href="${esc(row.src)}" target="_blank" rel="noopener">${esc(name)}</a>` : `<strong>${esc(name)}</strong>`}
          ${subLine}
          ${evLine}
        </td>
        <td class="num">${esc(formatDateHe(row.date))}</td>
        <td>${esc(cityHeOf(row))}</td>
        <td class="${waterClass}">${esc(waterWordHe(row))}</td>
        <td class="${toneClass}">${esc(toneHe(row.sent))}</td>
        <td>
          ${row.src ? `<a href="${esc(row.src)}" target="_blank" rel="noopener">הארץ</a>` : ""}
          ${calcAction}
        </td>
      </tr>`;
    })
    .join("");

  const ariaSort = (key: SortKey) => (state.sort === key ? (state.dir === 1 ? "ascending" : "descending") : "none");

  host.innerHTML = `<div class="tools">
      <label>סינון תצוגה
        <select id="ledger-filter">
          <option value="water">כל רשומות המדד (355)</option>
          <option value="priced">עם מחיר מאומת בלבד (348)</option>
          <option value="mention">מזכירות את הבקבוק</option>
          <option value="all">כל 1,301 הביקורות בארכיון</option>
          <option value="missing">ללא מחיר מאומת</option>
        </select>
      </label>
      <label>חיפוש חופשי
        <input id="ledger-search" type="search" placeholder="שם מסעדה, עיר, מילה בכותרת..." value="${esc(state.query)}"/>
      </label>
    </div>
    <p class="muted num">מוצגות ${rows.length.toLocaleString("he-IL")} רשומות${pages > 1 ? ` · עמוד ${state.page} מתוך ${pages}` : ""}</p>
    ${
      pages > 1
        ? `<p class="pager"><button class="pager-btn" type="button" id="page-prev">העמוד הקודם</button> <button class="pager-btn" type="button" id="page-next">העמוד הבא</button></p>`
        : ""
    }
    <div class="ledger-scroll">
      <table class="ledger">
        <caption class="sr-only">טבלה מלאה הניתנת למיון של ביקורות המסעדות של שגיא כהן ב״הארץ״</caption>
        <thead>
          <tr>
            <th aria-sort="${ariaSort("he")}"><button class="sort" data-sort="he" type="button">מסעדה</button></th>
            <th aria-sort="${ariaSort("date")}"><button class="sort" data-sort="date" type="button">תאריך</button></th>
            <th aria-sort="${ariaSort("loc")}"><button class="sort" data-sort="loc" type="button">עיר</button></th>
            <th aria-sort="${ariaSort("price")}"><button class="sort" data-sort="price" type="button">מוגז גדול</button></th>
            <th aria-sort="${ariaSort("sent")}"><button class="sort" data-sort="sent" type="button">סנטימנט</button></th>
            <th>פעולות</th>
          </tr>
        </thead>
        <tbody>${body || `<tr><td colspan="6">לא נמצאו ביקורות שתואמות את החיפוש.</td></tr>`}</tbody>
      </table>
    </div>`;

  const filterEl = host.querySelector<HTMLSelectElement>("#ledger-filter");
  const searchEl = host.querySelector<HTMLInputElement>("#ledger-search");
  if (filterEl) {
    filterEl.value = state.filter;
    filterEl.addEventListener("change", () => {
      state.filter = filterEl.value as FilterKey;
      state.page = 1;
      renderLedger();
    });
  }
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      state.query = searchEl.value;
      state.page = 1;
      const caret = searchEl.selectionStart;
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
    state.page = Math.min(pages, state.page + 1);
    renderLedger();
  });
  host.querySelectorAll<HTMLButtonElement>(".sort").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sort as SortKey;
      if (state.sort === key) state.dir = state.dir === 1 ? -1 : 1;
      else {
        state.sort = key;
        state.dir = key === "date" || key === "price" ? -1 : 1;
      }
      state.page = 1;
      renderLedger();
    });
  });
  host.querySelectorAll<HTMLButtonElement>(".row-calc-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.viewIdx);
      const targetRow = view[idx];
      if (targetRow) loadRowIntoCalculator(targetRow);
    });
  });
}

/* ===== Methodology ===== */

function renderMethod(): void {
  if (!dataset) return;
  const host = document.querySelector("#method-root");
  if (!host) return;

  const counts = dataset.counts;
  const nominalTrend = fitTrend(buildChartPoints(false));
  const realTrend = fitTrend(buildChartPoints(true));
  const cpi = analysis?.cpi;

  const nomLine = nominalTrend
    ? `במחירים נומינליים המוגז עולה בכ־${shekelFixed(nominalTrend.slope_ils_per_year, 2)} בשנה (r² = ${nominalTrend.r_squared.toFixed(2)}, p = ${nominalTrend.p_value.toFixed(4)}, n = ${nominalTrend.n}).`
    : "";
  const realLine = realTrend
    ? `בשקלי ${cpi?.base_year ?? 2025} צמודי מדד, המוגז יורד בכ־${shekelFixed(Math.abs(realTrend.slope_ils_per_year), 2)} בשנה (r² = ${realTrend.r_squared.toFixed(2)}, p < 0.001).`
    : "";

  host.innerHTML = `<h2>מתודולוגיה ומקורות</h2>
    <p>הנתונים נאספו מארכיון <a href="https://www.haaretz.co.il/food/restaurants-reviews" target="_blank" rel="noopener">ביקורות המסעדות של ״הארץ״</a>: ${counts.reviews.toLocaleString("he-IL")} רשומות בין השנים ${counts.year_min} ל־${counts.year_max}, מתוכן ${counts.priced} מחירים מאומתים לבקבוק מוגז גדול אחד.</p>
    <p>מחיר נספר במדד רק כאשר הביקורת מציינת סכום מפורש בשקלים לבקבוק מוגז גדול בודד. שורות שבהן הוזמנו שני בקבוקים יחד, בקבוקים שנשכחו מהחשבון, מים הכלולים בארוחת טעימות או שורת 0 שקל עם כוכבית אינם מוכנסים לרגרסיה ומוצגים בנפרד בהיכל התקריות.</p>
    <p>קו המגמה מחושב ברגרסיית ריבועים פחותים רגילה (OLS) על תאריך הביקורת העשרוני, לצד אמידת תייל־סן (Theil-Sen) העמידה לתצפיות קיצון. ${esc(nomLine)}</p>
    <p>ניכוי האינפלציה מתבצע באמצעות סדרת הלשכה המרכזית לסטטיסטיקה ${cpi?.series_id ?? 120010} (״${esc(cpi?.series_name ?? "מדד המחירים לצרכן - כללי")}״) מ־<a href="${esc(cpi?.api ?? "https://api.cbs.gov.il/index/data/price?id=120010&format=json")}" target="_blank" rel="noopener">ממשק המחירים הפתוח של הלמ״ס</a>, כשהבסיס מכויל לשקלי ${esc(String(cpi?.base_year ?? 2025))}. ${esc(realLine)}</p>`;
}

/* ===== Scroll Chrome & Fallbacks ===== */

function setupScrollChrome(): void {
  const header = document.querySelector("header");
  const progressEl = document.querySelector<HTMLElement>("#scroll-progress");
  const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>("header nav a"));
  const sections = navLinks
    .map((a) => {
      const id = a.getAttribute("href");
      return id?.startsWith("#") ? document.querySelector<HTMLElement>(id) : null;
    })
    .filter((s): s is HTMLElement => Boolean(s));

  const supportsScrollTimeline = CSS.supports("animation-timeline", "scroll()");
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const onScroll = () => {
    header?.classList.toggle("is-scrolled", window.scrollY > 12);
    if (!supportsScrollTimeline && !prefersReduced && progressEl) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const secObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = `#${entry.target.id}`;
        navLinks.forEach((a) => a.classList.toggle("is-current", a.getAttribute("href") === id));
      });
    },
    { rootMargin: "-35% 0px -55% 0px" },
  );
  sections.forEach((s) => secObserver.observe(s));
}

function mount(): void {
  renderLede();
  renderTrend();
  renderYears();
  setupCalculator();
  renderToneAndIncidents();
  renderCities();
  renderLedger();
  renderMethod();
  setupScrollytelling();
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
  const intro = document.querySelector("#lede-note");
  if (intro) {
    intro.textContent = "לא ניתן היה לטעון את קובץ הנתונים. נסו לרענן את העמוד.";
  }
}

setupScrollChrome();
setupCopyAndShare();
load().catch(showError);
