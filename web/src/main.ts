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
  const intercept = medianOf(points.map((p) => p.y - slope * p.x));
  return { slope, intercept };
}

function predict(trend: Trend, x: number): { y: number; low: number; high: number } | null {
  if (trend.residual_se == null || trend.t_crit_95 == null || trend.ssx <= 0) return null;
  const y = trend.intercept + trend.slope_ils_per_year * x;
  const se = trend.residual_se * Math.sqrt(1 + 1 / trend.n + (x - trend.x_mean) ** 2 / trend.ssx);
  const pad = trend.t_crit_95 * se;
  return { y, low: y - pad, high: y + pad };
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

function stageCaptionFor(step: StepKey, series: SeriesKey): string {
  const base = analysis?.cpi.base_year ?? 2025;
  if (series === "real") {
    return `מחיר ריאלי בשקלי ${base} (צמוד מדד הלמ״ס): ירידה של ₪0.30 בשנה`;
  }
  if (series === "tone") {
    return "כל 348 הבקבוקים בצביעה לפי סנטימנט הביקורת של שגיא כהן";
  }
  if (step === "all") {
    return "כל 348 הבקבוקים המאומתים (2012 עד 2026) והקונצנזוס על ₪28";
  }
  if (step === "outliers") {
    return "השיאים החריגים במדד: מעל 2.5 סטיות תקן מקו המגמה";
  }
  return "מחיר בתפריט (נומינלי) עם קו רגרסיה, קו תייל־סן ותחזית ל־2027";
}

function dotColor(point: ChartPoint, step: StepKey, series: SeriesKey, isOutlier: boolean): string {
  if (series === "tone" || step === "tone") {
    if (point.row.sent === "positive") return "#38b6f5";
    if (point.row.sent === "mixed") return "#e69d45";
    if (point.row.sent === "panned") return "#f47267";
    return "#7e9bb5";
  }
  if (step === "outliers") {
    return isOutlier ? "#f47267" : "rgba(184, 205, 224, 0.3)";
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
    title: "המחיר בתפריט זוחל למעלה, אבל בקושי",
    subHtml:
      "קו המגמה הנומינלי עולה בכ־0.17 שקל בשנה בלבד (תייל־סן: 0.12 שקל). לפי הקצב הזה, תחזית 2027 היא <strong>27.2 שקל</strong>.",
  },
  real: {
    title: "הטוויסט: האינפלציה בלעה יותר מפי שניים מהעלייה",
    subHtml:
      "מ־2014 המדד עלה ב־<strong>19.6%</strong> והמוגז רק ב־<strong>8.9%</strong> (לו היה צמוד למדד: <strong>30.8 שקל</strong>). בשקלי 2025 הוא הוזל ב־0.30 שקל לשנה.",
  },
  outliers: {
    title: "שערוריות המחיר שבלטו מעל הקו",
    subHtml:
      "ארבעה חשבונות חרגו מעל 2.5 סטיות תקן: ״לה רג׳אנס״ (₪45), ״קציר״ (₪44), ״דון קמילו״ (₪40) ומנגד ״טרנסילבניה״ (₪15).",
  },
  tone: {
    title: "מים יקרים יותר, קטילה כואבת יותר",
    subHtml:
      "במסעדות שנקטלו המים יקרים יותר (חציון 27 שקל לעומת 26 בחיוביות), וכמעט כל שיאי המחיר מלווים בביקורת צולפת.",
  },
};

function drawChart(): string {
  const useReal = state.series === "real";
  const points = buildChartPoints(useReal);
  lastPoints = points;
  const trend = fitTrend(points);
  const robust = theilSen(points);

  const compact = window.innerWidth <= 720;
  const width = compact ? 580 : 860;
  const height = compact ? 370 : 470;
  const padL = compact ? 48 : 58;
  const padR = compact ? 18 : 26;
  const padT = compact ? 44 : 44;
  const padB = compact ? 38 : 46;
  const fontSize = compact ? 15 : 14;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let xMin = points.length ? Math.floor(Math.min(...xs)) - 0.35 : 2011.6;
  const xMax = 2027.55;
  let yMax = points.length ? Math.max(...ys) : 48;
  if (trend && !useReal) {
    const end = predict(trend, 2027);
    if (end) yMax = Math.max(yMax, end.high, end.y);
  }
  yMax = Math.max(50, Math.ceil((yMax * 1.12) / 5) * 5);
  const yMin = 0;

  const xScale = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * (width - padL - padR);
  const yScale = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * (height - padT - padB);

  const grid: string[] = [];
  const yStep = compact ? 15 : 10;
  for (let y = 0; y <= yMax; y += yStep) {
    const py = yScale(y);
    grid.push(
      `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${width - padR}" y2="${py.toFixed(1)}" stroke="rgba(184,205,224,0.18)" stroke-width="1"/>`,
      `<text x="${padL - 8}" y="${(py + 5).toFixed(1)}" text-anchor="end" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">₪${y}</text>`,
    );
  }

  const yearsToDraw = compact ? [2012, 2016, 2020, 2024] : [2012, 2014, 2016, 2018, 2020, 2022, 2024, 2026];
  for (const year of yearsToDraw) {
    const px = xScale(year);
    grid.push(
      `<text x="${px.toFixed(1)}" y="${height - 12}" text-anchor="middle" fill="#b8cde0" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">${year}</text>`,
    );
  }
  const px2027 = xScale(2027);
  grid.push(
    `<text x="${px2027.toFixed(1)}" y="${height - 12}" text-anchor="middle" fill="#38b6f5" font-size="${fontSize}" font-weight="700" font-family="Heebo, Arial, sans-serif">2027</text>`,
  );

  // Reference consensus line on step "all"
  let consensus = "";
  if (state.step === "all" && state.series === "nominal") {
    const y28 = yScale(28);
    const boxW = compact ? 248 : 256;
    const boxY = compact ? 8 : Number((y28 - 34).toFixed(1));
    const textY = compact ? 27 : Number((y28 - 16).toFixed(1));
    consensus =
      `<line x1="${padL}" y1="${y28.toFixed(1)}" x2="${width - padR}" y2="${y28.toFixed(1)}" stroke="#38b6f5" stroke-width="1.85" stroke-dasharray="5 5"/>` +
      `<rect x="${width - padR - boxW}" y="${boxY}" width="${boxW}" height="28" fill="#081726" fill-opacity="0.94" stroke="#38b6f5" stroke-width="1"/>` +
      `<text x="${width - padR - 12}" y="${textY}" text-anchor="start" direction="rtl" fill="#f3f8fc" font-size="${fontSize}" font-weight="700" font-family="Heebo, Arial, sans-serif">מחיר הקונצנזוס: \u200E₪28 (80)</text>`;
  }

  // Trend line + prediction band
  let band = "";
  let line = "";
  let robustLine = "";
  let annotation = "";
  const showTrend = trend && state.step !== "all";
  if (showTrend && trend) {
    const samples: number[] = [];
    for (let x = trend.x_min; x <= 2027.001; x += 0.25) samples.push(Math.min(x, 2027));
    if (samples[samples.length - 1] !== 2027) samples.push(2027);
    const preds = samples
      .map((x) => ({ x, pred: predict(trend, x) }))
      .filter((r): r is { x: number; pred: NonNullable<ReturnType<typeof predict>> } => r.pred != null);
    if (preds.length) {
      if (state.step === "nominal" || state.step === "real") {
        const upper = preds.map((r) => `${xScale(r.x).toFixed(1)},${yScale(r.pred.high).toFixed(1)}`);
        const lower = preds
          .slice()
          .reverse()
          .map((r) => `${xScale(r.x).toFixed(1)},${yScale(r.pred.low).toFixed(1)}`);
        band = `<polygon points="${upper.join(" ")} ${lower.join(" ")}" fill="rgba(56,182,245,0.14)" stroke="none"/>`;
      }
      const fitted = preds.filter((r) => r.x <= trend.x_max + 0.01);
      const future = preds.filter((r) => r.x >= trend.x_max - 0.01);
      const pathOf = (rows: typeof preds) =>
        rows
          .map((r, i) => `${i === 0 ? "M" : "L"}${xScale(r.x).toFixed(1)},${yScale(r.pred.y).toFixed(1)}`)
          .join(" ");
      line =
        `<path d="${pathOf(fitted)}" fill="none" stroke="#38b6f5" stroke-width="2.8"/>` +
        `<path d="${pathOf(future)}" fill="none" stroke="#38b6f5" stroke-width="2.8" stroke-dasharray="6 6"/>`;

      const end2027 = predict(trend, 2027);
      if (end2027 && (state.step === "nominal" || state.step === "real")) {
        const ex = xScale(2027);
        const ey = yScale(end2027.y);
        const callout = compact
          ? useReal
            ? `מגמה ריאלית: ${shekelSigned(trend.slope_ils_per_year, 2)} בשנה`
            : `תחזית 2027: ${shekelFixed(end2027.y, 1)}`
          : useReal
            ? `מגמה ריאלית: ${shekelSigned(trend.slope_ils_per_year, 2)} בשנה (אינפלציה 19.6%)`
            : `תחזית 2027: ${shekelFixed(end2027.y, 1)} (מגמה ${shekelSigned(trend.slope_ils_per_year, 2)} בשנה)`;
        const boxW = compact ? (useReal ? 256 : 196) : useReal ? 344 : 306;
        const boxX = width - padR - boxW;
        const boxY = 8;
        annotation =
          `<line x1="${ex.toFixed(1)}" y1="${(boxY + 28).toFixed(1)}" x2="${ex.toFixed(1)}" y2="${(ey - 6).toFixed(1)}" stroke="#38b6f5" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.75"/>` +
          `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5.5" fill="#38b6f5" stroke="#081726" stroke-width="2"/>` +
          `<rect x="${boxX}" y="${boxY}" width="${boxW}" height="28" fill="#081726" fill-opacity="0.94" stroke="#38b6f5" stroke-width="1"/>` +
          `<text x="${width - padR - 12}" y="${boxY + 19}" text-anchor="start" direction="rtl" fill="#f3f8fc" font-size="${fontSize}" font-weight="700" font-family="Heebo, Arial, sans-serif">${esc(callout)}</text>`;
      }
    }
    if (robust && (state.step === "nominal" || state.step === "real")) {
      const x1 = trend.x_min;
      const y1 = robust.intercept + robust.slope * x1;
      const y2 = robust.intercept + robust.slope * 2027;
      robustLine = `<path d="M${xScale(x1).toFixed(1)},${yScale(y1).toFixed(1)} L${xScale(2027).toFixed(1)},${yScale(y2).toFixed(1)}" fill="none" stroke="#f3f8fc" stroke-width="1.6" stroke-dasharray="2 5" opacity="0.72"/>`;
    }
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
      const baseR = compact ? 4.8 : 4.2;
      const r = isSelected ? 7.8 : isOutlier && state.step === "outliers" ? 6.8 : baseR;
      const stroke = isSelected
        ? ` stroke="#f3f8fc" stroke-width="2.5"`
        : isOutlier
          ? ` stroke="#f3f8fc" stroke-width="1.5"`
          : "";
      const opacity = state.step === "outliers" && !isOutlier && !isSelected ? "0.42" : "0.92";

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
  if (state.series === "tone" || state.step === "tone") {
    const gap = compact ? 86 : 96;
    const items = [
      { label: "חיובית", color: "#38b6f5", x: width - padR - 4 },
      { label: "מעורבת", color: "#e69d45", x: width - padR - gap },
      { label: "קטילה", color: "#f47267", x: width - padR - gap * 2 },
    ];
    legend = items
      .map(
        (it) =>
          `<circle cx="${it.x}" cy="18" r="5.5" fill="${it.color}"/>` +
          `<text x="${it.x - 11}" y="23" text-anchor="start" direction="rtl" fill="#f3f8fc" font-size="${fontSize}" font-family="Heebo, Arial, sans-serif">${it.label}</text>`,
      )
      .join("");
  }

  const svgLabel = useReal
    ? "גרף מחיר בקבוק מוגז גדול בשקלי 2025 צמודי מדד מ־2012 עד 2026"
    : "גרף מחיר בקבוק מוגז גדול בתפריט מ־2012 עד 2026 עם תחזית ל־2027";

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(svgLabel)}">
    ${grid.join("")}
    ${consensus}
    ${band}
    ${line}
    ${robustLine}
    ${dots}
    ${outlierLabels.join("")}
    ${annotation}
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
  const useReal = state.series === "real";
  const points = buildChartPoints(useReal);
  const base = analysis?.cpi.base_year ?? 2025;
  const values = points.map((p) => p.y);
  const mean = values.length ? shekel(values.reduce((s, v) => s + v, 0) / values.length) : "ללא";
  const med = values.length ? shekel(medianOf(values)) : "ללא";
  const dear = points.length ? [...points].sort((a, b) => b.y - a.y)[0] : null;
  const trend = fitTrend(points);
  const robust = theilSen(points);
  const band2027 = trend ? predict(trend, 2027) : null;

  const fig = (val: string, label: string, sub?: string) =>
    `<p><span class="tone-num num">${esc(val)}</span><span class="k">${esc(label)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</p>`;

  const slopeText = trend
    ? `${shekelSigned(trend.slope_ils_per_year, 2)} בשנה`
    : "ללא";
  const slopeSub =
    trend && robust
      ? useReal
        ? `מדד המחירים עלה ב־19.6% מ־2014, והמים עלו רק ב־8.9% (תייל־סן: ${shekelSigned(robust.slope, 2)}, p < 0.001).`
        : `זחילה איטית בתפריט (תייל־סן: ${shekelSigned(robust.slope, 2)} בשנה, r² = ${trend.r_squared.toFixed(2)}).`
      : "";

  const forecastVal = band2027 ? shekelFixed(band2027.y, 1) : "ללא";
  const forecastSub = band2027
    ? useReal
      ? `לו המים היו צמודים לאינפלציה מ־2014, מחירם ב־2026 היה עומד על \u200E₪30.8.`
      : `רווח חיזוי 95%: ${shekelFixed(band2027.low, 1)} עד ${shekelFixed(band2027.high, 1)}. תכננו תקציב בהתאם.`
    : "";

  return `<div class="figures">
    ${fig(dataset.counts.priced.toLocaleString("he-IL"), "בקבוקים מאומתים", `מתוך ${dataset.counts.reviews.toLocaleString("he-IL")} ביקורות בארכיון.`)}
    ${fig(med, useReal ? `חציון בשקלי ${base}` : "חציון מחיר הבקבוק", `ממוצע: ${mean}. השיא: ${dear ? `${shekel(dear.y)} (${placeName(dear.row)})` : "ללא"}.`)}
    ${fig(slopeText, useReal ? `שיפוע ריאלי (שקלי ${base})` : "שיפוע שנתי בתפריט", slopeSub)}
    ${fig(forecastVal, "תחזית ל־2027", forecastSub)}
  </div>`;
}

function renderCaveat(): void {
  if (!dataset) return;
  const host = document.querySelector("#caveat");
  if (!host) return;
  const priced = pricedRows();
  const unnamed = dataset.records.filter(noUnit).length;
  const compedN = dataset.records.filter(comped).length;
  host.textContent = `גילוי נאות סטטיסטי: המדד נשען על ${priced.length} מחירים מאומתים בשנים 2012 ו־2014 עד 2026 (בשנת 2013 נפתחו ארבע ביקורות אך אף אחת מהן לא נקבה במחיר הבקבוק). ${unnamed} ביקורות נוספות מזכירות מוגז גדול בלי מחיר ליחידה, מהן ${compedN} שהודפסו כ־0 שקל עם כוכבית ונספרות כהזמנה על חשבון הבית. את תחזית 2027 כדאי לקחת כספורט אינטלקטואלי, לא כהמלצת השקעה.`;
}

let manualLockScrollY: number | null = null;

function renderTrend(): void {
  if (!dataset) return;
  const controls = document.querySelector("#trend-controls");
  const chart = document.querySelector("#trend-chart");
  const stats = document.querySelector("#statgrid");
  const caption = document.querySelector("#stage-caption");
  if (!controls || !chart || !stats || !caption) return;

  const base = analysis?.cpi.base_year ?? 2025;
  caption.textContent = stageCaptionFor(state.step, state.series);

  controls.innerHTML = `<div class="seg" role="radiogroup" aria-label="תצוגת הגרף">
    <label><input type="radio" name="series" value="nominal" ${state.series === "nominal" ? "checked" : ""}/> מחיר בתפריט</label>
    <label><input type="radio" name="series" value="real" ${state.series === "real" ? "checked" : ""}/> שקלי ${esc(String(base))}</label>
    <label><input type="radio" name="series" value="tone" ${state.series === "tone" ? "checked" : ""}/> לפי סנטימנט</label>
  </div>`;

  controls.querySelectorAll<HTMLInputElement>('input[name="series"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      manualLockScrollY = window.scrollY;
      state.series = input.value as SeriesKey;
      if (state.series === "real") state.step = "real";
      else if (state.series === "tone") state.step = "tone";
      else if (state.step === "real" || state.step === "tone") state.step = "nominal";
      syncStepHighlights();
      renderTrend();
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

function meanCi95(values: number[]): { mean: number; low: number; high: number } | null {
  const n = values.length;
  if (n < 2) return null;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  const pad = tCrit95(n - 1) * se;
  return { mean, low: mean - pad, high: mean + pad };
}

function renderYears(): void {
  if (!dataset) return;
  const host = document.querySelector("#years-table");
  const note = document.querySelector("#years-note");
  if (!host || !note) return;

  const useReal = state.series === "real";
  const base = analysis?.cpi.base_year ?? 2025;
  const byYear = new Map<number, { n: number; prices: number[] }>();
  for (const row of dataset.records) {
    if (!row.date) continue;
    const year = Number(row.date.slice(0, 4));
    const bucket = byYear.get(year) ?? { n: 0, prices: [] };
    bucket.n += 1;
    if (row.price != null) {
      const val = useReal ? realShekels(row.price, row.date) : row.price;
      if (val != null) bucket.prices.push(val);
    }
    byYear.set(year, bucket);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  const unitNote = useReal ? `מוצג בשקלי ${base} (צמוד מדד הלמ״ס). ` : "";
  note.textContent = `${unitNote}החציונים, הממוצעים ורווחי הסמך (95% CI לפי התפלגות t עם n−1 דרגות חופש) מחושבים רק מביקורות עם מחיר מאומת לבקבוק אחד. ב־2013 לא צוין מחיר בארבע הביקורות שנבדקו.`;

  const rows = years
    .map((year) => {
      const b = byYear.get(year);
      const prices = b?.prices ?? [];
      const med = prices.length ? shekel(medianOf(prices)) : "אין";
      const mean = prices.length ? shekel(prices.reduce((s, v) => s + v, 0) / prices.length) : "אין";
      const ci = meanCi95(prices);
      const ciText = ci ? `${shekelFixed(ci.low, 1)} עד ${shekelFixed(ci.high, 1)}` : "אין";
      return `<tr>
        <td class="num">${year}</td>
        <td class="num">${b?.n ?? 0}</td>
        <td class="num">${prices.length}</td>
        <td class="num">${esc(med)}</td>
        <td class="num">${esc(mean)}</td>
        <td class="num">${esc(ciText)}</td>
      </tr>`;
    })
    .join("");

  host.innerHTML = `<table class="year-table">
    <caption class="sr-only">ביקורות, מחירי מוגז גדול ורווחי סמך 95% לפי שנה</caption>
    <thead><tr><th>שנה</th><th>ביקורות</th><th>עם מחיר מאומת</th><th>חציון</th><th>ממוצע</th><th>רווח סמך 95% (CI)</th></tr></thead>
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
