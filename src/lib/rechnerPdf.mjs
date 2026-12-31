// Solarrechner-Bericht als PDF (Port des bewährten Berichts aus dem Plattform-Code, Halora-Farben und -Logo, ohne externe Bibliothek).
// Daten: ReportData aus dem Rechner (Feld calcReport), ungeprüft → cleanReport lässt nur bekannte Bausteine durch.
// Luftbild: swisstopo WMS (wms.geo.admin.ch); ohne Bild wird ein Platzhalter gezeichnet.
import { firma } from '../site';
import { FOTOS, COVERS, TEAM } from './berichtFotos.mjs';

// Schlüssel des Titelbilds: gewählte Leistungen in fester Reihenfolge, mit + verbunden
const COVER_ORDER = ["solaranlage", "waermepumpe", "ladestation"];
const coverKeyOf = (keys = []) => COVER_ORDER.filter((k) => keys.includes(k)).join("+") || "solaranlage";

// Original-Logo (weiss, aus der Vektor-Vorlage Halora-Logo.html gerendert), RGB + Alpha je zlib-komprimiert
const LOGO = { w: 480, h: 132, rgb: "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", alpha: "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" };
const LOGO_DARK_RGB = "eNrt3b1u21YYBmDdQWFHIimgY26p16Mr6JCxSyOK+olly+3UVffRLW70byuJ49gpOqiHpOykGdJKopMOz4MDgTEiG9Dw4sXHc6ijIwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgIptNrXNsDZu1TbjYg1r+U9qNZ8MwLeJ5VYRxa3al3NbUAN85cL88M/L9vEsi+dZNE+jRacxTeurLNk8q336/31oAF+hNpcXi+eN1y+iWRqtuvG8E79+Ef/5S/N2lKx68SLLf77sRous8dm7AHiUcC5q8+/Pnq66jctBfHfevB4mV4NkESI6i2edfIWLZTfEdfL+LHlzksw70av0WEoDPGI4F2OKl+36sh+FnnzVT6bpNpDL13LNyqC+j+t3p6FRJ6FIh1QX0QCP1JwnabTsxdenRTJnHzP5CytE9CKL8zwfRBedhogGqDycX7UbxXg5+bQtz/9zSt+OmqtefDNsHLljCFBJOBd1d/G8se7HIWBn2c7h/LDen4Vsb2x+e5rvzbPvDuDAfN7UQqJO0+jtcJ/m/I8WncV3o2RSTjmG8hng0MlGyNWb00PDuVxXg2TVi1b9JyH2WwbRAPs25/B63WsWuVpBOIc1TfMKPe9F4TcPVWiAA8rzNItCeZ52qsnnUMXXL0IVj172vjuylwPgkOFGJ3p3Vs1wY7s7OssPGy7b9fDLx/IZYEflcDiP5U70OjTerJp8LtfdeTLPoiMb7QB2Vw6H151G6M/LblxVfy73Ql8P83Pf8hlg7+HGsp1c9pPyvHZl+ZzFb0/u+7Nd0AA7KifD015yO0rmlQ43ivlzfovQhwywd3+epvWrQZXDjY/9WT4D7JfPxWR40a1+/jwv5s8z82eAA/J51X8yz6L1oOL7g+/Ptv25JZ8Bdjes+nD3x3weJTP7nwH2rtAP5wfPqjw/WGwIiSZp8SfkM8DuyiMqF53Gqpc/lr+SCr0dbmSxcAY4aMTxw/aI9+2omiOEy2687sezfnzk+UgAh4w4NvmD9Cdpc5FF+Ua7g8vzh/NkmtaVZ4AKIrp8EEfxldyffRXsbk8W7eTbnhfdaPJTM499+QxweESX3z+YRn/92twvokM4rwdJWJOf6yYbAFVOOVq1zbg2z4pBdGeHiJ4Vef7mJHl7Ev+R+mYrgKojulYrT6zM0/p6UB4AjL8c1LP7G4IfzpurbjxruycI8IhFOrxO2/XLfv5NgnfnzXBRPt2uDOptaBfJHDrz3Xm+1TmE80X7OH/7WDgDPFqLvi/A8yy67OVRHHI41Ombs+RulD/s7uY0uc7vA8aLbjTvRK+yJ9v3uiEI8Mg+nVFMes11vx6yetZphDQOF2Et0niZ1i9+/P4hmT0HCeDrdenhv++RG7dqLbUZ4Juk9CbvxiGrx8UGj7DyiyK6dWYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/of+BoDvK0s="; // gleiche Form, Wortmarke und Ring #111 (für hellen Kopf)
let logoCache;
const pdfLogo = () => (logoCache ??= { w: LOGO.w, h: LOGO.h, rgb: Buffer.from(LOGO_DARK_RGB, "base64"), alpha: Buffer.from(LOGO.alpha, "base64") });

// Helvetica-Breiten (AFM, 1/1000 em) für ASCII 32–126
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HX = { "’": 222, "‘": 222, "“": 333, "”": 333, "•": 350, "…": 1000, "—": 1000, "°": 400, "²": 333, "³": 333, "·": 278, "−": 584, "×": 584 };
const width = (s, size, bold) => {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    w += c >= 32 && c <= 126 ? HW[c - 32] : HX[ch] ?? 556;
  }
  return w * size / 1000 * (bold ? 1.06 : 1);
};
// WinAnsiEncoding: Latin-1 direkt, typografische Zeichen über die Windows-1252-Zusatzplätze
const W1252 = { "€": 128, "‚": 130, "„": 132, "…": 133, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "™": 153, "œ": 156, "Œ": 140 };
function pdfStr(s) {
  let out = "";
  // Zeichen ausserhalb von WinAnsi ersetzen (Minus, tiefgestellte Ziffern, Pfeile, Vergleichszeichen)
  const sub = s.replace(/[\u202f\u00a0\u2009\u2007]/g, " ").replace(/\u2212/g, "\u2013").replace(/[\u2080-\u2089]/g, (c) => String(c.charCodeAt(0) - 0x2080)).replace(/\u2192/g, "->").replace(/\u2264/g, "<=").replace(/\u2265/g, ">=").replace(/\u2248/g, "~");
  for (const ch of sub) {
    let c = ch.codePointAt(0);
    if (W1252[ch]) c = W1252[ch];
    else if (c > 255) c = 63;
    if (c === 40 || c === 41 || c === 92) out += "\\" + ch;
    else if (c < 32 || c > 126) out += "\\" + c.toString(8).padStart(3, "0");
    else out += ch;
  }
  return `(${out})`;
}
function wrap(text, size, maxW, bold) {
  const lines = [];
  for (const para of String(text).split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + " " + word : word;
      if (width(next, size, bold) <= maxW || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
      while (width(line, size, bold) > maxW && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && width(line.slice(0, cut), size, bold) > maxW) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

const tw = width;

const T = {
  de: {
    page: (i, n) => `Seite ${i} von ${n}`,
    assumptions: "So wurde gerechnet",
    assumptionsSub: "Alle Annahmen mit Wert, Quelle und Stichtag",
    colLabel: "Annahme", colValue: "Wert", colSource: "Quelle · Stand",
    notices: "Wichtige Hinweise",
    contact: "Ihr Kontakt",
    contactText: "Wir besprechen das Ergebnis gerne mit Ihnen, am Telefon oder bei Ihnen vor Ort.",
    location: "",
    next: "Nächster Schritt",
    footer: "Erste unverbindliche Einschätzung · kein verbindliches Angebot",
    roofLegend: ["Gewählte Dachfläche", "Mögliche Modulbelegung", "Weitere Dachfläche des Gebäudes"],
    imgCredit: "Luftbild © swisstopo (SWISSIMAGE) · Dachdaten BFE (sonnendach.ch)",
    noImg: "Luftbild nicht verfügbar",
    pageTitle: "Ihre persönliche Einschätzung",
    askUs: "Ihr Kontakt für Rückfragen",
    facts: "Eckdaten",
    nonBinding: "Erste unverbindliche Einschätzung",
    tel: "Tel.",
    visitEyebrow: "Kostenlos und unverbindlich",
    visitShort: "Kostenlose Besichtigung vor Ort",
    visitShortText: "Erst vor Ort sehen wir Dach, Zähler und Heizung. Danach erhalten Sie eine Offerte zum Fixpreis.",
    visitTitle: "Laden Sie uns zu sich ein.",
    visitText: "Bei einem Termin vor Ort prüfen wir Ihr Dach, den Zähler und die Heizung und beantworten Ihre Fragen. Danach erhalten Sie eine Offerte zum Fixpreis. Die Fördergesuche übernehmen wir.",
    visitBtn: "Termin vereinbaren",
    visitCall: "oder anrufen:",
    stepsTitle: "So geht es weiter",
    steps: [["Termin vereinbaren", "Online oder per Telefon. Wir melden uns innert zwei Arbeitstagen."], ["Besichtigung vor Ort", "Kostenlos. Wir schauen uns alles an und klären Ihre Fragen direkt bei Ihnen."], ["Offerte zum Fixpreis", "Mit Förderung und klarem Ablauf. Die Gesuche übernehmen wir für Sie."]]
  },
  fr: {
    page: (i, n) => `Page ${i} sur ${n}`,
    assumptions: "Comment nous avons calculé",
    assumptionsSub: "Toutes les hypothèses avec valeur, source et date de référence",
    colLabel: "Hypothèse", colValue: "Valeur", colSource: "Source · état",
    notices: "Remarques importantes",
    contact: "Votre contact",
    contactText: "Nous discutons volontiers du résultat avec vous – par téléphone ou chez vous.",
    location: "Site compétent : ",
    next: "Prochaine étape",
    footer: "Première estimation sans engagement · pas une offre ferme",
    roofLegend: ["Pan de toit choisi", "Disposition possible des modules", "Autre pan du bâtiment"],
    imgCredit: "Photo aérienne © swisstopo (SWISSIMAGE) · données de toiture OFEN (toitsolaire.ch)",
    noImg: "Photo aérienne non disponible",
    pageTitle: "Votre estimation personnelle",
    askUs: "Votre contact pour vos questions",
    facts: "Données clés",
    nonBinding: "Première estimation sans engagement",
    tel: "Tél.",
    visitEyebrow: "Gratuit et sans engagement",
    visitShort: "Visite gratuite sur place",
    visitShortText: "Sur place, nous voyons le toit, le compteur et le chauffage. Ensuite, vous recevez une offre à prix fixe.",
    visitTitle: "Invitez-nous chez vous.",
    visitText: "Lors d'une visite, nous contrôlons votre toit, le compteur et le chauffage et répondons à vos questions. Ensuite, vous recevez une offre à prix fixe. Nous nous occupons des demandes de subventions.",
    visitBtn: "Fixer un rendez-vous",
    visitCall: "ou appelez :",
    stepsTitle: "La suite",
    steps: [["Fixer un rendez-vous", "En ligne ou par téléphone. Nous répondons en un jour ouvrable."], ["Visite sur place", "Gratuite. Nous examinons tout et répondons à vos questions chez vous."], ["Offre à prix fixe", "Avec subventions et déroulement clair. Nous faisons les demandes pour vous."]]
  }
};

// ---------- Eingaben säubern ----------
const S = (v, max = 400) => (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const N = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const arr = (v, max) => Array.isArray(v) ? v.slice(0, max) : [];
const pt = (p) => Array.isArray(p) && N(p[0]) !== null && N(p[1]) !== null ? [p[0], p[1]] : null;
const ring = (r) => arr(r, 400).map(pt).filter(Boolean);
const rings = (rs) => arr(rs, 30).map(ring).filter((r) => r.length >= 3);

function cleanBlock(b) {
  if (!b || typeof b !== "object") return null;
  switch (b.type) {
    case "cover":
      return { type: "cover", eyebrow: S(b.eyebrow, 120), title: S(b.title, 200), meta: arr(b.meta, 6).map((m) => S(m, 120)).filter(Boolean) };
    case "heading":
      return { type: "heading", text: S(b.text, 160), sub: S(b.sub, 400) };
    case "text":
      return { type: "text", text: S(b.text, 1500), small: !!b.small };
    case "highlight":
      return { type: "highlight", label: S(b.label, 120), value: S(b.value, 60), sub: S(b.sub, 200), aside: arr(b.aside, 4).map((a) => ({ label: S(a?.label, 80), value: S(a?.value, 60), sub: S(a?.sub, 120) })) };
    case "kpis":
      return { type: "kpis", columns: [2, 3, 4].includes(b.columns) ? b.columns : 3, items: arr(b.items, 18).map((a) => ({ label: S(a?.label, 80), value: S(a?.value, 60), sub: S(a?.sub, 140) })) };
    case "table":
      return { type: "table", caption: S(b.caption, 160), head: arr(b.head, 6).map((h) => S(h, 60)), rows: arr(b.rows, 30).map((r) => ({ cells: arr(r?.cells, 6).map((c) => S(c, 120)), highlight: !!r?.highlight })), note: S(b.note, 400) };
    case "chart": {
      const c = b.chart ?? {};
      const nums = (a) => arr(a, 60).map(N).filter((x) => x !== null);
      const main = nums(c.main);
      if (main.length < 2) return null;
      const low = nums(c.low), high = nums(c.high);
      return { type: "chart", chart: { title: S(c.title, 120), unit: S(c.unit, 60), main, low: low.length === main.length ? low : null, high: high.length === main.length ? high : null, xTicks: c.xTicks ? nums(c.xTicks) : null, marker: c.marker && N(c.marker.x) !== null ? { x: c.marker.x, label: S(c.marker.label, 80) } : null, legend: c.legend ? { main: S(c.legend.main, 80), band: S(c.legend.band, 80) } : null } };
    }
    case "roof": {
      const r = b.roof ?? {};
      const faces = arr(r.faces, 40).map((f) => ({ rings: rings(f?.rings), selected: !!f?.selected, own: !!f?.own })).filter((f) => f.rings.length);
      const modules = arr(r.modules, 600).map(ring).filter((m) => m.length >= 3);
      const bbox = Array.isArray(r.bbox) && r.bbox.length === 4 && r.bbox.every((x) => N(x) !== null) ? r.bbox : null;
      if (!faces.length && !modules.length) return null;
      return { type: "roof", caption: S(b.caption, 300), legend: Array.isArray(b.legend) ? b.legend.slice(0, 3).map((l) => S(l, 60)) : null, roof: { faces, modules, bbox } };
    }
    case "photo":
      return FOTOS[b.key] ? { type: "photo", key: b.key, title: S(b.title, 80), sub: S(b.sub, 160), caption: S(b.caption, 200) } : null;
    case "list":
      return { type: "list", items: arr(b.items, 20).map((i) => S(i, 300)).filter(Boolean) };
    case "notice":
      return { type: "notice", title: S(b.title, 120), tone: b.tone === "warn" ? "warn" : "", items: arr(b.items, 12).map((i) => S(i, 400)).filter(Boolean) };
    default:
      return null;
  }
}

function cleanReport(r) {
  if (!r || typeof r !== "object" || !Array.isArray(r.blocks)) return null;
  const lang = r.lang === "fr" ? "fr" : "de";
  const blocks = r.blocks.slice(0, 60).map(cleanBlock).filter(Boolean);
  if (!blocks.length) return null;
  return {
    lang,
    tool: S(r.tool, 40),
    title: S(r.title, 120) || "Halora Energie",
    address: S(r.address, 160),
    date: r.date && !Number.isNaN(Date.parse(r.date)) ? new Date(r.date) : new Date(),
    blocks,
    notices: arr(r.notices, 12).map((n) => S(n, 400)).filter(Boolean),
    assumptions: arr(r.assumptions, 60).map((a) => ({ label: S(a?.label, 120), value: S(a?.value, 300), source: S(a?.source, 300), date: S(a?.date, 40) })).filter((a) => a.label),
    cta: r.cta && typeof r.cta === "object" ? { label: S(r.cta.label, 120), text: S(r.cta.text, 300) } : null
  };
}

// Reihenfolge wie im Browser-Bericht: Hinweise nach dem Dach bzw. der Kernaussage, Annahmen und Kontakt am Schluss
function arrange(rep) {
  const t = T[rep.lang];
  const out = rep.blocks.slice();
  if (rep.notices.length) {
    const n = { type: "notice", title: t.notices, items: rep.notices, tone: "warn" };
    const a = out.findIndex((b) => b.type === "roof");
    const s = a >= 0 ? a : out.findIndex((b) => b.type === "highlight");
    s >= 0 ? out.splice(s + 1, 0, n) : out.push(n);
  }
  if (rep.assumptions.length) {
    out.push({ type: "heading", text: t.assumptions, sub: t.assumptionsSub });
    out.push({ type: "assume", items: rep.assumptions });
  }
  out.push({ type: "steps" });
  out.push({ type: "visit" });
  return out;
}

// ---------- Luftbild (swisstopo WMS, JPEG direkt einbetten) ----------
function bboxOf(roof, aspect, pad = 0.35, min = 36) {
  if (roof.bbox) return roof.bbox;
  const sel = roof.faces.filter((f) => f.selected);
  const own = roof.faces.filter((f) => f.own);
  const pts = (sel.length ? sel : own.length ? own : roof.faces).flatMap((f) => f.rings.flat());
  if (!pts.length) roof.modules.forEach((m) => pts.push(...m));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  let w = Math.max(min, (x1 - x0) * (1 + 2 * pad)), h = Math.max(min / aspect, (y1 - y0) * (1 + 2 * pad));
  w / h < aspect ? w = h * aspect : h = w / aspect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}
function jpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 255 || buf[1] !== 216) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 255) return null;
    const m = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), c: buf[i + 9] };
    i += 2 + len;
  }
  return null;
}
async function fetchAerial(bbox, w, h) {
  // Nur Schweizer LV95-Koordinaten (EPSG:2056) zulassen
  if (!(bbox[0] > 2.4e6 && bbox[2] < 2.9e6 && bbox[1] > 1.05e6 && bbox[3] < 1.35e6)) return null;
  const url = `https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swissimage&STYLES=&CRS=EPSG:2056&BBOX=${bbox.map((a) => a.toFixed(2)).join(",")}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/jpeg`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1e4) });
    if (!res.ok || !String(res.headers.get("content-type")).includes("jpeg")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const info = jpegInfo(buf);
    return info && (info.c === 3 || info.c === 1) ? { data: buf, ...info } : null;
  } catch {
    return null;
  }
}

// ---------- Seitenaufbau ----------
const PW = 595.28, PH = 841.89, M = 46, CW = PW - 2 * M;
const TOP = PH - 100, BOTTOM = 52;
const NAVY = "0.067 0.067 0.067", ORANGE = "0.91 0.639 0.09", GREY = "0.42 0.42 0.44", LIGHT = "0.88 0.88 0.89", TINT = "0.992 0.965 0.898", WARN = "1 0.957 0.898";
const num = (x) => (Math.round(x * 100) / 100).toString();
const PILL = "0.945 0.945 0.95", PILL_GOLD = "0.996 0.945 0.84", BORDER = "0.9 0.9 0.91";
// abgerundetes Rechteck als Pfad (x, y = unten links)
const rrPath = (x, y, w, h, r) => {
  const k = r * 0.5523, x1 = x + w, y1 = y + h;
  return `${num(x + r)} ${num(y)} m ${num(x1 - r)} ${num(y)} l ${num(x1 - r + k)} ${num(y)} ${num(x1)} ${num(y + r - k)} ${num(x1)} ${num(y + r)} c ${num(x1)} ${num(y1 - r)} l ${num(x1)} ${num(y1 - r + k)} ${num(x1 - r + k)} ${num(y1)} ${num(x1 - r)} ${num(y1)} c ${num(x + r)} ${num(y1)} l ${num(x + r - k)} ${num(y1)} ${num(x)} ${num(y1 - r + k)} ${num(x)} ${num(y1 - r)} c ${num(x)} ${num(y + r)} l ${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c h`;
};

class Doc {
  constructor(rep) {
    this.rep = rep;
    this.pages = [];
    this.images = [];
    this.gs = new Map();
    this.links = [];
    this.newPage();
  }
  newPage() {
    this.ops = [];
    this.pages.push(this.ops);
    this.y = TOP;
  }
  alpha(a) {
    const k = a.toFixed(2);
    if (!this.gs.has(k)) this.gs.set(k, `GS${this.gs.size + 1}`);
    return this.gs.get(k);
  }
  text(x, y, s, size, bold = false, color = NAVY) {
    this.ops.push(`BT ${color} rg /${bold ? "F2" : "F1"} ${size} Tf ${num(x)} ${num(y)} Td ${pdfStr(s)} Tj ET`);
  }
  // Absatz umbrechen und schreiben; gibt die verbrauchte Höhe zurück
  para(x, y, s, size, maxW, { bold = false, color = NAVY, lh = 1.3, draw = true } = {}) {
    if (!s) return 0;
    const lines = wrap(s, size, maxW, bold);
    if (draw) lines.forEach((l, i) => this.text(x, y - size - i * size * lh, l, size, bold, color));
    return lines.length * size * lh;
  }
  rect(x, y, w, h, fill) {
    this.ops.push(`${fill} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
  }
  line(x0, y0, x1, y1, color, w = 0.6, dash = "") {
    this.ops.push(`${color} RG ${w} w ${dash ? `[${dash}] 0 d ` : ""}${num(x0)} ${num(y0)} m ${num(x1)} ${num(y1)} l S${dash ? " [] 0 d" : ""}`);
  }
  // Karte wie in der Offerte: weiss, feiner Rand, weicher Schatten (yTop = Oberkante)
  card(x, yTop, w, h, fill = "1 1 1") {
    const y = yTop - h;
    this.ops.push(`q /${this.alpha(0.05)} gs 0 0 0 rg ${rrPath(x - 0.5, y - 2.2, w + 1, h + 1.2, 4)} f Q`);
    this.ops.push(`q /${this.alpha(0.04)} gs 0 0 0 rg ${rrPath(x - 1.2, y - 3.6, w + 2.4, h + 2.4, 5)} f Q`);
    this.ops.push(`${fill} rg ${BORDER} RG 0.6 w ${rrPath(x, y, w, h, 3)} B`);
  }
  // Wert in kleiner hinterlegter Fläche (Pill); gibt die Höhe zurück
  pill(x, yTop, s, size, tone = PILL, draw = true) {
    const h = size + 10;
    if (draw) {
      const w = tw(s, size) + 14;
      this.ops.push(`${tone} rg ${rrPath(x, yTop - h, w, h, 3)} f`);
      this.text(x + 7, yTop - h + 5.6 + size * 0.06, s, size, false, NAVY);
    }
    return h;
  }
  link(x, y, w, h, uri) {
    this.links.push({ page: this.pages.length - 1, rect: [x, y, x + w, y + h], uri });
  }
  // Platz sichern; bei Bedarf neue Seite
  need(h) {
    if (this.y - h < BOTTOM && this.y < TOP - 1) this.newPage();
  }
}

// Höhe eines Bausteins (draw=false) bzw. zeichnen
function block(doc, b, draw) {
  const t = T[doc.rep.lang];
  const y = doc.y;
  const P = (x, yy, s, size, w, o = {}) => doc.para(x, yy, s, size, w, { ...o, draw });
  switch (b.type) {
    case "cover":
      return cover(doc, b, draw);
    case "heading": {
      let h = 4;
      h += P(M, y - h, b.text, 15, CW, { lh: 1.2 });
      if (b.sub) h += 2 + P(M, y - h - 2, b.sub, 9, CW, { color: GREY });
      return h + 2;
    }
    case "text":
      return P(M, y, b.text, b.small ? 8.5 : 10, CW, { color: b.small ? GREY : NAVY, lh: 1.4 });
    case "highlight": {
      // Karte wie «Gesamtinvestition» in der Offerte: Titel, Wert als Pill, Erklärung grau
      const pad = 16, leftW = b.aside.length ? CW * 0.5 : CW - 2 * pad, asideX = M + pad + leftW + 18, asideW = CW - leftW - 2 * pad - 18;
      const left = (dr) => {
        let h = pad;
        h += doc.para(M + pad, y - h, b.label, 11, leftW, { draw: dr }) + 8;
        const vs = tw(b.value, 15) + 14 <= leftW ? 15 : 11;
        h += doc.pill(M + pad, y - h, b.value, vs, PILL_GOLD, dr) + 8;
        h += doc.para(M + pad, y - h, b.sub, 8, leftW, { color: GREY, draw: dr });
        return h + pad;
      };
      const right = (dr) => {
        let h = pad + 2;
        b.aside.forEach((a, i) => {
          if (i && dr) doc.line(asideX, y - h + 5, asideX + asideW, y - h + 5, BORDER, 0.6);
          const lh = doc.para(asideX, y - h, a.label, 8, asideW * 0.55, { color: GREY, draw: dr });
          if (dr) doc.text(asideX + asideW - tw(a.value, 9.5), y - h - 9, a.value, 9.5, false, NAVY);
          h += Math.max(lh, 12) + 10;
        });
        return h + pad - 10;
      };
      const h = Math.max(left(false), b.aside.length ? right(false) : 0);
      if (draw) {
        doc.card(M, y, CW, h);
        left(true);
        if (b.aside.length) right(true);
      }
      return h;
    }
    case "kpis": {
      const cols = b.columns, gap = 10, cw = (CW - gap * (cols - 1)) / cols;
      let total = 0;
      for (let i = 0; i < b.items.length; i += cols) {
        const row = b.items.slice(i, i + cols);
        const cell = (a, x, dr) => {
          let h = 12;
          h += doc.para(x + 12, y - total - h, a.label, 9.5, cw - 24, { draw: dr }) + 7;
          const vs = tw(a.value, 10.5) + 14 <= cw - 24 ? 10.5 : 9;
          h += doc.pill(x + 12, y - total - h, a.value, vs, PILL, dr) + 6;
          h += doc.para(x + 12, y - total - h, a.sub, 7.5, cw - 24, { color: GREY, draw: dr });
          return h + 12;
        };
        const rh = Math.max(...row.map((a) => cell(a, 0, false)));
        if (draw) row.forEach((a, j) => {
          const x = M + j * (cw + gap);
          doc.card(x, y - total, cw, rh);
          cell(a, x, true);
        });
        total += rh + gap;
      }
      return total - gap;
    }
    case "table": {
      const n = Math.max(b.head.length, ...b.rows.map((r) => r.cells.length), 1);
      const firstW = n > 1 ? CW * 0.34 : CW, cw = n > 1 ? (CW - firstW) / (n - 1) : 0;
      const colX = (i) => i === 0 ? M : M + firstW + (i - 1) * cw;
      const colW = (i) => (i === 0 ? firstW : cw) - 8;
      let h = 0;
      if (b.caption) h += P(M, y, b.caption, 9.5, CW, { bold: true }) + 4;
      const row = (cells, bold, size, color, hi) => {
        const rh = Math.max(...cells.map((c, i) => doc.para(0, 0, c, size, colW(i), { bold: bold || hi, draw: false }))) + (bold ? 10 : 9);
        if (draw) {
          // Kopfzeile schwarz mit weisser Schrift wie die Kostentabellen der Offerte
          if (bold) doc.rect(M, y - h - rh, CW, rh, NAVY);
          else if (hi) doc.rect(M, y - h - rh, CW, rh, TINT);
          cells.forEach((c, i) => doc.para(colX(i) + 6, y - h - 4, c, size, colW(i), { bold: bold || hi, color: bold ? "1 1 1" : color, draw: true }));
          if (!bold) doc.line(M, y - h - rh, M + CW, y - h - rh, BORDER, 0.6);
        }
        h += rh;
      };
      if (b.head.length) row(b.head, true, 8, GREY, false);
      for (const r of b.rows) row(r.cells, false, 9.5, NAVY, r.highlight);
      if (b.note) h += 4 + P(M, y - h - 4, b.note, 8, CW, { color: GREY });
      return h;
    }
    case "chart":
      return chart(doc, b.chart, draw);
    case "roof":
      return roof(doc, b, draw);
    case "photo":
      return photo(doc, b, draw);
    case "list": {
      let h = 0;
      for (const it of b.items) {
        if (draw) doc.text(M + 2, y - h - 10, "•", 10, true, ORANGE);
        h += P(M + 14, y - h, it, 10, CW - 14, { lh: 1.35 }) + 3;
      }
      return h;
    }
    case "notice": {
      const pad = 12;
      const inner = (dr) => {
        let h = pad;
        h += doc.para(M + pad, y - h, b.title, 10.5, CW - 2 * pad, { bold: true, draw: dr }) + 4;
        for (const it of b.items) {
          if (dr) doc.text(M + pad, y - h - 9, "•", 9, true, ORANGE);
          h += doc.para(M + pad + 12, y - h, it, 9, CW - 2 * pad - 12, { lh: 1.35, draw: dr }) + 2;
        }
        return h + pad - 2;
      };
      const h = inner(false);
      if (draw) {
        if (b.tone === "warn") doc.rect(M, y - h, CW, h, WARN);
        else doc.card(M, y, CW, h);
        inner(true);
      }
      return h;
    }
    case "assume-row": {
      const w = [CW * 0.3, CW * 0.36, CW * 0.34];
      const x = [M, M + w[0], M + w[0] + w[1]];
      const cells = b.head ? [t.colLabel, t.colValue, t.colSource] : [b.item.label, b.item.value, [b.item.source, b.item.date].filter(Boolean).join(" · ")];
      const size = b.head ? 8 : 8.5;
      const rh = Math.max(...cells.map((c, i) => doc.para(0, 0, c, size, w[i] - 8, { bold: b.head, draw: false }))) + 6;
      if (draw) {
        cells.forEach((c, i) => doc.para(x[i], y - 3, c, size, w[i] - 8, { bold: b.head, color: b.head || i === 2 ? GREY : NAVY }));
        doc.line(M, y - rh, M + CW, y - rh, b.head ? NAVY : LIGHT, b.head ? 0.8 : 0.5);
      }
      return rh;
    }
    case "visit-short":
      return visitShort(doc, draw);
    case "steps":
      return steps(doc, draw);
    case "visit":
      return visit(doc, draw);
    case "contact": {
      const lang = doc.rep.lang;
      const half = (CW - 16) / 2;
      const left = (dr) => {
        if (!doc.rep.cta) return 0;
        let h = 12;
        h += doc.para(M + 12, y - h, t.next.toUpperCase(), 8, half - 24, { bold: true, color: ORANGE, draw: dr }) + 2;
        h += doc.para(M + 12, y - h, doc.rep.cta.label, 13, half - 24, { color: "1 1 1", draw: dr }) + 3;
        h += doc.para(M + 12, y - h, doc.rep.cta.text, 8.5, half - 24, { color: "0.78 0.78 0.8", draw: dr });
        return h + 12;
      };
      const rx = M + half + 16;
      const right = (dr) => {
        let h = 12;
        h += doc.para(rx, y - h, t.contact.toUpperCase(), 8, half, { bold: true, color: ORANGE, draw: dr }) + 2;
        h += doc.para(rx, y - h, t.contactText, 8.5, half, { color: GREY, draw: dr }) + 4;
        h += doc.para(rx, y - h, firma.name, 9.5, half, { bold: true, draw: dr });
        h += doc.para(rx, y - h, `${firma.strasse}, ${firma.plz} ${firma.ort}`, 9.5, half, { draw: dr });
        h += doc.para(rx, y - h, `${firma.telefon ? firma.telefon + " · " : ""}${firma.mail}`, 9.5, half, { bold: true, draw: dr });
        return h + 12;
      };
      const h = Math.max(left(false), right(false));
      if (draw) {
        if (doc.rep.cta) doc.ops.push(`${NAVY} rg ${rrPath(M, y - h, half, h, 5)} f`);
        left(true);
        right(true);
      }
      return h;
    }
  }
  return 0;
}

function chart(doc, c, draw) {
  const titleH = 16, W = CW, H = 190, pad = { l: 46, r: 8, t: 10, b: 20 };
  const legendH = c.legend ? 16 : 0;
  const total = titleH + H + legendH;
  if (!draw) return total;
  const y0 = doc.y, lang = doc.rep.lang;
  doc.text(M, y0 - 11, c.title, 10.5, true);
  if (c.unit) doc.text(M + tw(c.title, 10.5, true) + 4, y0 - 11, `(${c.unit})`, 9, false, GREY);
  const top = y0 - titleH, bottom = top - H;
  const all = [...c.main, ...c.low ?? [], ...c.high ?? [], 0];
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const n = Math.max(2, c.main.length);
  const X = (i) => M + pad.l + i / (n - 1) * (W - pad.l - pad.r);
  const Y = (v) => bottom + pad.b + (v - lo) / span * (H - pad.t - pad.b);
  const nice = (e) => {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, e)))), r = e / p;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
  };
  const step = nice(span / 4);
  const fmt = (v) => Math.abs(v) >= 1e3 ? (v / 1e3).toLocaleString(lang === "de" ? "de-CH" : "fr-CH", { maximumFractionDigits: 0 }) + "k" : String(Math.round(v));
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
    const zero = Math.abs(v) < 1e-9;
    doc.line(M + pad.l, Y(v), M + W - pad.r, Y(v), zero ? NAVY : LIGHT, zero ? 1 : 0.5);
    const s = fmt(v);
    doc.text(M + pad.l - 6 - tw(s, 7.5), Y(v) - 2.5, s, 7.5, false, GREY);
  }
  const ticks = c.xTicks?.length ? c.xTicks : [0, 5, 10, 15, 20, 25].filter((x) => x < n);
  for (const x of ticks) {
    const s = String(x);
    doc.text(X(x) - tw(s, 7.5) / 2, bottom + 6, s, 7.5, false, GREY);
  }
  const path = (vals) => vals.map((v, i) => `${num(X(i))} ${num(Y(v))} ${i ? "l" : "m"}`).join(" ");
  if (c.low && c.high) {
    const gs = doc.alpha(0.16);
    const back = c.low.map((v, i) => [c.low.length - 1 - i, c.low[c.low.length - 1 - i]]).map(([i, v]) => `${num(X(i))} ${num(Y(v))} l`).join(" ");
    doc.ops.push(`q /${gs} gs ${ORANGE} rg ${path(c.high)} ${back} h f Q`);
    doc.ops.push(`q ${ORANGE} RG 0.8 w [3 3] 0 d ${path(c.low)} S ${path(c.high)} S Q`);
  }
  doc.ops.push(`q ${NAVY} RG 2 w 1 j ${path(c.main)} S Q`);
  if (c.marker && c.marker.x >= 0 && c.marker.x <= n - 1) {
    const mx = X(c.marker.x);
    doc.line(mx, top - pad.t, mx, bottom + pad.b, NAVY, 0.9, "4 4");
    const k = 0.5523 * 4, cy = Y(0);
    doc.ops.push(`q 1 1 1 rg ${ORANGE} RG 2 w ${num(mx + 4)} ${num(cy)} m ${num(mx + 4)} ${num(cy + k)} ${num(mx + k)} ${num(cy + 4)} ${num(mx)} ${num(cy + 4)} c ${num(mx - k)} ${num(cy + 4)} ${num(mx - 4)} ${num(cy + k)} ${num(mx - 4)} ${num(cy)} c ${num(mx - 4)} ${num(cy - k)} ${num(mx - k)} ${num(cy - 4)} ${num(mx)} ${num(cy - 4)} c ${num(mx + k)} ${num(cy - 4)} ${num(mx + 4)} ${num(cy - k)} ${num(mx + 4)} ${num(cy)} c B Q`);
    if (c.marker.label) doc.text(Math.min(mx + 6, M + W - tw(c.marker.label, 8, true) - 4), top - pad.t - 10, c.marker.label, 8, true);
  }
  if (c.legend) {
    const ly = bottom - 10;
    doc.line(M + pad.l, ly + 3, M + pad.l + 16, ly + 3, NAVY, 2);
    doc.text(M + pad.l + 22, ly, c.legend.main, 8, false, GREY);
    if (c.legend.band) {
      const bx = M + pad.l + 34 + tw(c.legend.main, 8);
      doc.ops.push(`q /${doc.alpha(0.16)} gs ${ORANGE} rg ${num(bx)} ${num(ly - 1)} 16 8 re f Q`);
      doc.text(bx + 22, ly, c.legend.band, 8, false, GREY);
    }
  }
  return total;
}

// Foto über die ganze Breite, abgerundete Ecken, Bildunterschrift klein darunter
const ctaUrl = (rep) => {
  const u = rep.cta?.url || "/offerte/";
  return u.startsWith("http") ? u : "https://www.halora.ch" + u;
};
const telUri = (t) => "tel:+41" + String(t).replace(/\D/g, "").replace(/^0/, "");
// goldener Knopf mit Link; gibt die Breite zurück
function button(doc, x, yTop, label, uri, size = 10) {
  const w = tw(label, size, true) + 30, h = size + 16;
  doc.ops.push(`${ORANGE} rg ${rrPath(x, yTop - h, w, h, 4)} f`);
  doc.text(x + 15, yTop - h + 8 + size * 0.1, label, size, true, NAVY);
  doc.link(x, yTop - h, w, h, uri);
  return w;
}

// Seite 1: Band mit Aufruf zum Termin vor Ort
function visitShort(doc, draw) {
  const t = T[doc.rep.lang], y = doc.y, pad = 16;
  const bw = tw(t.visitBtn, 10, true) + 30, textW = CW - 2 * pad - bw - 24;
  const inner = (dr) => {
    let h = pad;
    h += doc.para(M + pad, y - h, t.visitShort, 13, textW, { color: "1 1 1", draw: dr }) + 4;
    h += doc.para(M + pad, y - h, t.visitShortText, 8.5, textW, { color: "0.78 0.78 0.8", draw: dr });
    return Math.max(h + pad, 64);
  };
  const h = inner(false);
  if (!draw) return h;
  doc.ops.push(`${NAVY} rg ${rrPath(M, y - h, CW, h, 5)} f`);
  inner(true);
  const bx = M + CW - pad - bw, by = y - h / 2 + 13;
  button(doc, bx, by, t.visitBtn, ctaUrl(doc.rep));
  if (firma.telefon) {
    const s = `${t.visitCall} ${firma.telefon}`;
    doc.text(bx + (bw - tw(s, 7.5)) / 2, by - 26 - 11, s, 7.5, false, "0.78 0.78 0.8");
    doc.link(bx, by - 40, bw, 12, telUri(firma.telefon));
  }
  return h;
}

// Schluss: drei Schritte wie «So geht es weiter» in der Offerte
function steps(doc, draw) {
  const t = T[doc.rep.lang], y = doc.y, gap = 10, cw = (CW - 2 * gap) / 3;
  let h = 0;
  h += doc.para(M, y, t.stepsTitle, 15, CW, { draw }) + 10;
  const cell = (i, dr) => {
    const x = M + i * (cw + gap);
    let ch = 14;
    if (dr) doc.text(x + 14, y - h - ch - 11, String(i + 1).padStart(2, "0"), 11, true, ORANGE);
    ch += 20;
    ch += doc.para(x + 14, y - h - ch, t.steps[i][0], 10.5, cw - 28, { draw: dr }) + 4;
    ch += doc.para(x + 14, y - h - ch, t.steps[i][1], 8, cw - 28, { color: GREY, draw: dr });
    return ch + 14;
  };
  const ch = Math.max(...[0, 1, 2].map((i) => cell(i, false)));
  if (draw) [0, 1, 2].forEach((i) => { doc.card(M + i * (cw + gap), y - h, cw, ch); cell(i, true); });
  return h + ch;
}

// Schluss: dunkle Box wie «Haben Sie Fragen zur Offerte?» mit Gesichtern und Knopf
function visit(doc, draw) {
  const t = T[doc.rep.lang], y = doc.y, pad = 20, rightW = 170, leftW = CW - 2 * pad - rightW - 20;
  const left = (dr) => {
    let h = pad;
    h += doc.para(M + pad, y - h, t.visitEyebrow.toUpperCase(), 7.5, leftW, { bold: true, color: ORANGE, draw: dr }) + 4;
    h += doc.para(M + pad, y - h, t.visitTitle, 18, leftW, { color: "1 1 1", lh: 1.15, draw: dr }) + 6;
    h += doc.para(M + pad, y - h, t.visitText, 8.5, leftW, { color: "0.78 0.78 0.8", lh: 1.4, draw: dr }) + 8;
    h += doc.para(M + pad, y - h, `${firma.name} · ${firma.strasse}, ${firma.plz} ${firma.ort} · ${firma.mail}`, 7.5, leftW, { color: "0.62 0.62 0.65", draw: dr });
    return h + pad;
  };
  const h = Math.max(left(false), 150);
  if (!draw) return h;
  doc.ops.push(`${NAVY} rg ${rrPath(M, y - h, CW, h, 6)} f`);
  left(true);
  const rx = M + CW - pad - rightW;
  // Gesichter
  const faces = (doc.teamImgs ?? []).slice(0, 2), d = 46;
  faces.forEach((im, i) => {
    const cx = rx + i * (d - 8) + d / 2, cy = y - pad - d / 2, r = d / 2, k = r * 0.5523;
    const circ = `${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c ${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c ${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c ${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c h`;
    doc.ops.push(`q ${circ} W n ${d} 0 0 ${d} ${num(cx - r)} ${num(cy - r)} cm /${im.name} Do Q`);
    doc.ops.push(`${NAVY} RG 2.5 w ${circ} S`);
  });
  const by = y - pad - d - 14;
  button(doc, rx, by, t.visitBtn, ctaUrl(doc.rep), 10.5);
  if (firma.telefon) {
    doc.text(rx, by - 27 - 12, t.visitCall, 8, false, "0.78 0.78 0.8");
    doc.text(rx, by - 27 - 26, firma.telefon, 13, true, "1 1 1");
    doc.link(rx, by - 27 - 30, tw(firma.telefon, 13, true), 16, telUri(firma.telefon));
  }
  return h;
}

// Titelseite wie Seite 1 der Offerte: grosses Foto mit Adresskarte, darunter Kontakt und Eckdaten
function cover(doc, b, draw) {
  const t = T[doc.rep.lang];
  const y = doc.y, W = CW, H = Math.round(W * 0.6);
  const parts = String(doc.rep.address || "").split(/,\s*/);
  const street = parts[0] || b.title, place = parts.slice(1).join(", ");
  // Adresskarte im Foto
  const cw = 196, cpad = 14;
  const cardLines = (dr, x, yy) => {
    let h = cpad;
    h += doc.para(x + cpad, yy - h, street, 12.5, cw - 2 * cpad, { lh: 1.15, draw: dr }) + 4;
    if (place) h += doc.para(x + cpad, yy - h, place, 8.5, cw - 2 * cpad, { color: GREY, draw: dr });
    h += doc.para(x + cpad, yy - h - 2, t.nonBinding, 7.5, cw - 2 * cpad, { color: GREY, draw: dr }) + 2;
    return h + cpad;
  };
  // Kontakt links, Eckdaten rechts
  const gap = 22, lw = CW * 0.44, rx = M + lw + gap, rw = CW - lw - gap, below = y - H - 18;
  const contact = (dr) => {
    let h = 16;
    h += doc.para(M + 16, below - h, t.askUs, 11, lw - 32, { draw: dr }) + 8;
    const lines = [firma.name, firma.strasse, `${firma.plz} ${firma.ort}`, firma.telefon ? `${t.tel} ${firma.telefon}` : "", firma.mail].filter(Boolean);
    for (const l of lines) h += doc.para(M + 16, below - h, l, 8.5, lw - 32, { color: GREY, lh: 1.25, draw: dr }) + 3.5;
    return h + 12;
  };
  const facts = b.facts ?? [];
  const eck = (dr) => {
    let h = 16;
    h += doc.para(rx, below - h, t.facts, 11, rw, { draw: dr }) + 8;
    facts.forEach((f, i) => {
      const lh = doc.para(rx, below - h, f.label, 8.5, rw * 0.56, { color: GREY, draw: dr });
      const vs = f.main ? 10 : 8.5;
      if (dr) doc.text(rx + rw - tw(f.value, vs, !!f.main), below - h - vs + (f.main ? 1 : 0), f.value, vs, !!f.main, NAVY);
      h += Math.max(lh, 11) + 7;
      if (dr && i < facts.length - 1) doc.line(rx, below - h + 3.5, rx + rw, below - h + 3.5, BORDER, 0.6);
    });
    if (b.factsNote) h += doc.para(rx, below - h - 2, b.factsNote, 7.5, rw, { color: GREY, draw: dr }) + 2;
    if (!facts.length) for (const m of b.meta) h += doc.para(rx, below - h, m, 8.5, rw, { color: GREY, draw: dr }) + 4;
    return h;
  };
  const lowH = Math.max(contact(false), eck(false));
  const total = H + 18 + lowH;
  if (!draw) return total;
  const bottom = y - H;
  const imgs = b.images ?? [];
  if (imgs.length) {
    // ein Titelbild für die ganze Auswahl, füllt das Feld ohne Verzerrung (zentriert zugeschnitten)
    const im = imgs[0], r = im.w / im.h, iw = Math.max(W, H * r), ih = iw / r;
    doc.ops.push(`q ${rrPath(M, bottom, W, H, 6)} W n ${num(iw)} 0 0 ${num(ih)} ${num(M + (W - iw) / 2)} ${num(bottom + (H - ih) / 2)} cm /${im.name} Do Q`);
  }
  else doc.ops.push(`0.93 0.93 0.94 rg ${rrPath(M, bottom, W, H, 6)} f`);
  const ch = cardLines(false, 0, 0), cx = M + W - cw - 16, cy = bottom + 16 + ch;
  doc.ops.push(`1 1 1 rg ${rrPath(cx, cy - ch, cw, ch, 3)} f`);
  cardLines(true, cx, cy);
  doc.card(M, below, lw, contact(false));
  contact(true);
  eck(true);
  return total;
}

function photo(doc, b, draw) {
  const W = CW, H = W / 2.4, R = 8;
  const capH = b.caption ? 6 + doc.para(M, 0, b.caption, 8.5, CW, { draw: false }) : 0;
  if (!draw) return H + capH;
  const top = doc.y, bottom = top - H, x0 = M, x1 = M + W, k = R * 0.5523;
  const path = `${num(x0 + R)} ${num(bottom)} m ${num(x1 - R)} ${num(bottom)} l ${num(x1 - R + k)} ${num(bottom)} ${num(x1)} ${num(bottom + R - k)} ${num(x1)} ${num(bottom + R)} c ${num(x1)} ${num(top - R)} l ${num(x1)} ${num(top - R + k)} ${num(x1 - R + k)} ${num(top)} ${num(x1 - R)} ${num(top)} c ${num(x0 + R)} ${num(top)} l ${num(x0 + R - k)} ${num(top)} ${num(x0)} ${num(top - R + k)} ${num(x0)} ${num(top - R)} c ${num(x0)} ${num(bottom + R)} l ${num(x0)} ${num(bottom + R - k)} ${num(x0 + R - k)} ${num(bottom)} ${num(x0 + R)} ${num(bottom)} c h`;
  doc.ops.push(`q ${path} W n ${num(W)} 0 0 ${num(H)} ${num(M)} ${num(bottom)} cm /${b.image.name} Do Q`);
  if (b.title) {
    // Abschnittstitel im Bild: Titel weiss, Unterzeile hell, goldene Linie
    // der dunkle Verlauf unten ist ins Foto eingerechnet (berichtFotos.mjs), hier nur Linie und Text
    const pad = 18;
    doc.rect(M + pad, bottom + pad + (b.sub ? 17 : 0) + 26, 28, 2.2, ORANGE);
    doc.text(M + pad, bottom + pad + (b.sub ? 17 : 0) + 4, b.title, 20, true, "1 1 1");
    if (b.sub) doc.text(M + pad, bottom + pad, b.sub, 9.5, false, "0.9 0.9 0.9");
  }
  if (b.caption) doc.para(M, bottom - 6, b.caption, 8.5, CW, { color: GREY });
  return H + capH;
}

function roof(doc, b, draw) {
  const t = T[doc.rep.lang];
  const capH = b.caption ? doc.para(M, 0, b.caption, 8.5, CW, { draw: false }) + 4 : 0;
  const W = CW, H = W / 1.8;
  const legendH = 30;
  const total = capH + H + legendH;
  if (!draw) return total;
  const y0 = doc.y;
  if (b.caption) doc.para(M, y0, b.caption, 8.5, CW, { color: GREY });
  const top = y0 - capH, bottom = top - H;
  const r = b.roof;
  const [l, d, o, c] = r.bbox ?? bboxOf(r, 1.8);
  const p = o - l, u = c - d;
  const X = (x) => M + (x - l) / p * W, Y = (y) => bottom + (y - d) / u * H;
  const poly = (rs) => rs.map((rg) => rg.map(([x, y], i) => `${num(X(x))} ${num(Y(y))} ${i ? "l" : "m"}`).join(" ") + " h").join(" ");
  if (b.image) {
    doc.ops.push(`q ${num(W)} 0 0 ${num(H)} ${num(M)} ${num(bottom)} cm /${b.image.name} Do Q`);
  } else {
    // ohne Luftbild: ruhige helle Fläche, das Dach mit den Modulen bleibt gut lesbar
    doc.rect(M, bottom, W, H, "0.93 0.93 0.94");
  }
  doc.ops.push(`q ${num(M)} ${num(bottom)} ${num(W)} ${num(H)} re W n`);
  const unit = W / 600;
  for (const f of r.faces.filter((f) => !f.selected)) {
    doc.ops.push(`q /${doc.alpha(0.12)} gs 1 1 1 rg ${poly(f.rings)} f Q`);
    doc.ops.push(`q 1 1 1 RG ${num(unit * 1.2)} w [${num(unit * 5)} ${num(unit * 3)}] 0 d ${poly(f.rings)} S Q`);
  }
  for (const f of r.faces.filter((f) => f.selected)) {
    doc.ops.push(`q /${doc.alpha(0.22)} gs ${ORANGE} rg ${poly(f.rings)} f Q`);
    doc.ops.push(`q ${ORANGE} RG ${num(unit * 2.2)} w 1 j ${poly(f.rings)} S Q`);
  }
  if (r.modules.length) {
    doc.ops.push(`q /${doc.alpha(0.86)} gs 0.043 0.11 0.2 rg ${poly(r.modules)} f Q`);
    doc.ops.push(`q ${ORANGE} RG ${num(unit * 0.5)} w ${poly(r.modules)} S Q`);
  }
  doc.ops.push("Q");
  // Nordpfeil und Massstab
  const nx = M + W - 22, ny = top - 34;
  doc.ops.push(`q 1 1 1 rg ${num(nx)} ${num(ny + 18)} m ${num(nx + 6)} ${num(ny)} l ${num(nx)} ${num(ny + 4)} l ${num(nx - 6)} ${num(ny)} l h f Q`);
  doc.text(nx - 3.5, ny - 11, "N", 9, true, "1 1 1");
  const sm = p > 120 ? 50 : p > 60 ? 20 : 10, sw = sm / p * W;
  doc.ops.push(`q 1 1 1 rg ${num(M + 10)} ${num(bottom + 10)} ${num(sw)} 3 re f Q`);
  doc.text(M + 10 + sw + 5, bottom + 9, `${sm} m`, 8, true, "1 1 1");
  // Legende
  const lg = b.legend ?? t.roofLegend;
  let lx = M;
  const ly = bottom - 14;
  const item = (fill, stroke, label) => {
    doc.ops.push(`q ${fill} rg ${stroke} RG 1 w ${num(lx)} ${num(ly - 1)} 10 8 re B Q`);
    doc.text(lx + 14, ly, label, 8, false, GREY);
    lx += 24 + tw(label, 8);
  };
  item("0.98 0.89 0.7", ORANGE, lg[0]);
  item("0.067 0.067 0.067", ORANGE, lg[1]);
  if (r.faces.some((f) => !f.selected) && lg[2]) item("0.9 0.9 0.9", GREY, lg[2]);
  doc.text(M, ly - 13, t.imgCredit, 7, false, GREY);
  return total;
}

function assemble(doc) {
  const rep = doc.rep, t = T[rep.lang];
  const logo = pdfLogo();
  const dateStr = rep.date.toLocaleDateString(rep.lang === "de" ? "de-CH" : "fr-CH", { day: "2-digit", month: "2-digit", year: "numeric" });
  doc.pages.forEach((ops, i) => {
    doc.ops = ops;
    // Kopf wie in der Offerte: kleine graue Kategorie, grosser Seitentitel, Logo rechts
    const cat = doc.category || rep.title;
    doc.text(M, PH - 44, cat, 8.5, false, GREY);
    const big = i === 0 ? t.pageTitle : rep.title;
    doc.text(M, PH - 68, big.length > 44 ? big.slice(0, 43) + "…" : big, 18, false, NAVY);
    const lw = 118, lh = lw * logo.h / logo.w;
    ops.push(`q ${lw} 0 0 ${lh.toFixed(2)} ${PW - M - lw} ${(PH - 72).toFixed(2)} cm /Logo Do Q`);
    // Fuss: Datum · Nummer, Firma, Seite
    const left = doc.leadId ? `${dateStr}   ${doc.leadId}` : dateStr;
    doc.text(M, 26, left, 7.5, false, GREY);
    const mid = `${firma.name} · ${firma.telefon ? firma.telefon + " · " : ""}halora.ch`;
    doc.text((PW - tw(mid, 7.5)) / 2, 26, mid, 7.5, false, GREY);
    const pg = t.page(i + 1, doc.pages.length);
    doc.text(PW - M - tw(pg, 7.5), 26, pg, 7.5, false, GREY);
  });
  const objs = [];
  const add = (s) => (objs.push(s), objs.length);
  const cat = add(null), pagesId = add(null);
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const imgIds = doc.images.map((im) => add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.c === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>`, data: im.data }));
  const gsDict = [...doc.gs].map(([a, n]) => `/${n} << /Type /ExtGState /ca ${a} /CA ${a} >>`).join(" ");
  const smask = add({ head: `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${logo.alpha.length} >>`, data: logo.alpha });
  const logoId = add({ head: `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask ${smask} 0 R /Length ${logo.rgb.length} >>`, data: logo.rgb });
  const xo = [...doc.images.map((im, i) => `/${im.name} ${imgIds[i]} 0 R`), `/Logo ${logoId} 0 R`].join(" ");
  const res = `<< /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${gsDict ? ` /ExtGState << ${gsDict} >>` : ""}${xo ? ` /XObject << ${xo} >>` : ""} >>`;
  const kids = doc.pages.map((ops, pi) => {
    const content = Buffer.from(ops.join("\n"), "latin1");
    const cid = add({ head: `<< /Length ${content.length} >>`, data: content });
    const annots = doc.links.filter((l) => l.page === pi).map((l) => add(`<< /Type /Annot /Subtype /Link /Rect [${l.rect.map(num).join(" ")}] /Border [0 0 0] /A << /S /URI /URI ${pdfStr(l.uri)} >> >>`));
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${res} /Contents ${cid} 0 R${annots.length ? ` /Annots [${annots.map((a) => `${a} 0 R`).join(" ")}]` : ""} >>`);
  });
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfStr(rep.title + (rep.address ? " – " + rep.address : ""))} /Author (Halora Energie) /Producer (halora.ch) >>`);
  const chunks = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let len = chunks[0].length;
  const offs = [];
  const push = (b) => (chunks.push(b), len += b.length);
  objs.forEach((o, i) => {
    offs.push(len);
    if (typeof o === "string") push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, "latin1"));
    else {
      push(Buffer.from(`${i + 1} 0 obj\n${o.head}\nstream\n`, "latin1"));
      push(o.data);
      push(Buffer.from("\nendstream\nendobj\n", "latin1"));
    }
  });
  const xref = len;
  push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`, "latin1"));
  return Buffer.concat(chunks);
}

/** Rechner-Bericht als PDF. Gibt {filename, content} oder null zurück (ungültige Daten). */
async function reportPdf(raw, leadId) {
  const rep = cleanReport(raw);
  if (!rep) return null;
  const blocks = arrange(rep);
  const doc = new Doc(rep);
  // Luftbilder vorab laden
  for (const b of blocks.filter((x) => x.type === "roof")) {
    const bb = b.roof.bbox ?? bboxOf(b.roof, 1.8);
    const img = await fetchAerial(bb, 1620, 900);
    if (img) {
      img.name = `Im${doc.images.length + 1}`;
      doc.images.push(img);
      b.image = img;
    }
  }
  doc.leadId = leadId;
  // Titelseite: Foto passend zur Auswahl, Hauptkennzahl als Eckdaten; das gleiche Foto später nur als Titel
  const ci = blocks.findIndex((x) => x.type === "cover");
  let coverKey = null;
  if (ci >= 0) {
    const cv = blocks[ci];
    const sel = String(cv.eyebrow || "").split("·").slice(1).join("·").trim();
    if (sel) doc.category = sel;
    // Titelbild je nach Bereich: ein Bild pro Auswahl (bei Kombinationen alle Leistungen am selben Haus)
    const keys = [];
    if (blocks.some((x) => x.type === "roof") || /Solar/i.test(sel)) keys.push("solaranlage");
    for (const x of blocks) if (x.type === "photo" && FOTOS[x.key] && !keys.includes(x.key)) keys.push(x.key);
    if (/Wärmepumpe|pompe à chaleur/i.test(sel) && !keys.includes("waermepumpe")) keys.push("waermepumpe");
    if (/Ladestation|borne/i.test(sel) && !keys.includes("ladestation")) keys.push("ladestation");
    if (!keys.length) keys.push("solaranlage");
    coverKey = keys.length === 1 ? keys[0] : null;
    cv.photoKeys = keys;
    const hl = blocks[ci + 1]?.type === "highlight" ? blocks[ci + 1] : null;
    if (hl) {
      cv.facts = [{ label: hl.label, value: hl.value, main: true }, ...hl.aside];
      cv.factsNote = hl.sub;
      blocks.splice(ci + 1, 1);
    }
    // wie die drei Kennzahl-Karten auf Seite 1 der Offerte: erste Kennzahlenreihe gleich unter die Titelseite
    const ki = blocks.findIndex((x, i) => i > ci && x.type === "kpis");
    if (ki > ci + 1) {
      const k = blocks[ki];
      const first = { ...k, items: k.items.slice(0, k.columns) };
      if (k.items.length > k.columns) blocks[ki] = { ...k, items: k.items.slice(k.columns) };
      else blocks.splice(blocks[ki - 1]?.type === "heading" ? ki - 1 : ki, blocks[ki - 1]?.type === "heading" ? 2 : 1);
      blocks.splice(ci + 1, 0, first);
    }
    // Aufruf zum Termin vor Ort gleich auf Seite 1
    const after = blocks[ci + 1]?.type === "kpis" ? ci + 2 : ci + 1;
    blocks.splice(after, 0, { type: "visit-short" });
  }
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "photo" && b.key === coverKey && b.title) blocks[i] = { type: "heading", text: b.title, sub: b.sub || "" };
  }
  // Fotos (eingebettet, kein Abruf nötig); jedes Foto nur einmal ins PDF
  const fotoImg = {};
  const fotoOf = (key) => {
    if (!fotoImg[key]) {
      const f = FOTOS[key];
      fotoImg[key] = { name: `Im${doc.images.length + 1}`, w: f.w, h: f.h, c: 3, data: Buffer.from(f.data, "base64") };
      doc.images.push(fotoImg[key]);
    }
    return fotoImg[key];
  };
  for (const b of blocks.filter((x) => x.type === "cover")) {
    const ck = coverKeyOf(b.photoKeys);
    const f = COVERS[ck];
    const im = { name: `Im${doc.images.length + 1}`, w: f.w, h: f.h, c: 3, data: Buffer.from(f.data, "base64") };
    doc.images.push(im);
    b.images = [im];
  }
  doc.teamImgs = Object.values(TEAM).map((f) => {
    const im = { name: `Im${doc.images.length + 1}`, w: f.w, h: f.h, c: 3, data: Buffer.from(f.data, "base64") };
    doc.images.push(im);
    return im;
  });
  for (const b of blocks.filter((x) => x.type === "photo")) b.image = fotoOf(b.key);
  // Annahmen als einzelne Zeilen, damit sie über Seiten umbrechen können
  const flat = [];
  for (const b of blocks) {
    if (b.type === "assume") {
      flat.push({ type: "assume-row", head: true, keep: true });
      b.items.forEach((item) => flat.push({ type: "assume-row", item, tight: true }));
    } else if (b.type === "kpis" && b.items.length > b.columns) {
      // Kennzahlen zeilenweise, damit sie über Seiten umbrechen können
      for (let i = 0; i < b.items.length; i += b.columns) flat.push({ ...b, items: b.items.slice(i, i + b.columns), tight: i > 0, gapTop: i > 0 ? 10 : 0 });
    } else if (b.type === "table" && b.rows.length > 12) {
      // lange Tabellen teilen
      for (let i = 0; i < b.rows.length; i += 12) flat.push({ ...b, caption: i ? "" : b.caption, note: i + 12 >= b.rows.length ? b.note : "", rows: b.rows.slice(i, i + 12) });
    } else flat.push(b.type === "heading" || b.type === "steps" || (b.type === "photo" && b.title) ? { ...b, keep: true } : b);
  }
  const GAP = 14;
  flat.forEach((b, i) => {
    const gap = doc.y < TOP - 1 ? b.tight ? b.gapTop ?? 0 : GAP : 0;
    let h = gap + block(doc, b, false);
    if (b.keep && flat[i + 1]) h += GAP + block(doc, flat[i + 1], false);
    if (doc.y - h < BOTTOM && doc.y < TOP - 1) doc.newPage();
    else doc.y -= gap;
    const hh = block(doc, b, true);
    doc.y -= hh;
  });
  const slug = (rep.title || "Bericht").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    filename: `Halora_${slug}_${leadId}.pdf`,
    content: assemble(doc)
  };
}

export { reportPdf, cleanReport };
