// Solarrechner-Bericht als PDF (Port des bewährten Berichts aus dem Plattform-Code, Halora-Farben und -Logo, ohne externe Bibliothek).
// Daten: ReportData aus dem Rechner (Feld calcReport), ungeprüft → cleanReport lässt nur bekannte Bausteine durch.
// Luftbild: swisstopo WMS (wms.geo.admin.ch); ohne Bild wird ein Platzhalter gezeichnet.
import { firma } from '../site';

const LOGO = { w: 480, h: 127, rgb: "eNrt3c9OG+caB+C5gOpIhzAzn48qdd/76fVwAWdbnSpqG7A92Mb8qdQbyK6rLrPoLm0CHttgbAKk6cr9xgaS0yZVMAOVqufRaKQgC6QsfvrpnXc+z+cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8mmW8kb+9J4n8E4O8U07h/ncnv/zkAD16Y383jjeSnx5+8/Gr9xdbaj4+TP35SnQZ4mM58ncnjzn+GrWzYzAatfLydH2/nJ0U2amfxh6NWWrby8r9vP/zHjg1A3eH8bOPzGMXjGMVFPu2F891wuRte9cNsJ5zthIvd6jrrh/iZUZGeFPmzrz99b+sGoMZwPmqm02446eTn/eo+bOdlvFr5sFXdb67485jPMa5f7VYfO+5k/S8SEQ1Qt6tQjcE76+Vvvgujdj5oVck8/PC1zO14j0keO3bs20ffi2iAesM5WYRzetbLT7th0PyrWP7zVU2ni/z1QWNYpNPNz26qOAB30q+y9LC5Nu1VI4vyluF81aVb+ajI3xyEGPKLdQ5LHQA1TDaO2o1ZbM69MGitEs43LXpYVBPpQSu1zgFwdyfttdh+L/ZvPdZ4b0RPulVEHzazm/AHYLXyPGyvv+qHsnXXcL6J6Nf7YVSkRtAAq1mMIOYvvlobFtm0V1s+x2tUVI8LB61UhQZYKaAXk+cn6WwnLB/w1ZXPsUJf7C4eFM6TDS0aYIXhxkYybmev98OwvnBe5vOsF8bb2S/fPFKhAVYozzE/T7bzGofPN7t28deedsOoXY04nqrQAB9vsfP882Y66eSTTijbtebz4j7bCYOt9fhX/nTeHQAftOy0MT9j0R1v54Na+/Myoi/3GoPllt1T+Qxwu/581M4mnbzeh4M31+VeGLarfO735TPA7fK5Oh20U63DlffSn8NgK5ubPwPcfr5RblWv+x3fw3wjXhd7jeVbhObPALftzy9beezPp917eD5YVKd5vPg2lc8At7JxdaBotQh3vnsP+3WdcNrNy61q//n63H4APtIiopv55W6oefjcqo5IGm9no75XvAFub7H29nIrTLphXOsjwnLxfvfy/A3LGwCr9OckKf8XEzWLdbfGfI5pf1zkR+2G8gywouURSVvrs506y/Obg8Zy8xmAu7To5xtJuTi0uazjfP7TXjjt5c83r7/lCoCVpxzz+WGRTrvZrHenr1BZboPMqlHJ+k05B+COEX20mU138umqER2b8/F2/ut+GLTXr3+nfAa4q+Up+oet9KwXzvpVRH/848Jy0ZwnnWqnrmymzzc/E84AtWb04sTRJ49Oe1mswSedKnVjK/5QUJetq2tUVNt0k042rsYaYhngviL68Mm/q5e+O/nlfpj1rr76Kgb1slQv78vQPu2Gy70w7eXjdlZ9Iew70xIA7iOi59U4Oh1tV08MYwi/OQi/HTRiFJ/vhou9+M/Gb9+F837M5+ykyIbNR2+TORHOAPcmSd5J6cZgK5wU+XQnTLr5pJvFXh0L86STl820bK0963+uNgM8cEy/uyD3Q//TZ1//6/mX6U+PG0+/TP/vW7m9wQ3w4EW6308+eLp+jOW+PQ2Avzmolytzi9qcWJ8DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4x/sdu2yScw==", alpha: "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" };
let logoCache;
const pdfLogo = () => (logoCache ??= { w: LOGO.w, h: LOGO.h, rgb: Buffer.from(LOGO.rgb, "base64"), alpha: Buffer.from(LOGO.alpha, "base64") });

// Helvetica-Breiten (AFM, 1/1000 em) für ASCII 32–126
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const width = (s, size, bold) => {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    w += c >= 32 && c <= 126 ? HW[c - 32] : 556;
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
    noImg: "Luftbild nicht verfügbar"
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
    noImg: "Photo aérienne non disponible"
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
  out.push({ type: "contact" });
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
const TOP = PH - 92, BOTTOM = 62;
const NAVY = "0.067 0.067 0.067", ORANGE = "0.91 0.639 0.09", GREY = "0.42 0.42 0.44", LIGHT = "0.88 0.88 0.89", TINT = "0.992 0.965 0.898", WARN = "1 0.957 0.898";
const num = (x) => (Math.round(x * 100) / 100).toString();

class Doc {
  constructor(rep) {
    this.rep = rep;
    this.pages = [];
    this.images = [];
    this.gs = new Map();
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
    case "cover": {
      let h = 0;
      h += P(M, y - h, b.eyebrow.toUpperCase(), 8.5, CW, { bold: true, color: ORANGE }) + 4;
      h += P(M, y - h, b.title, 21, CW, { bold: true, lh: 1.15 }) + 6;
      h += P(M, y - h, b.meta.join("  ·  "), 9, CW, { color: GREY });
      return h + 4;
    }
    case "heading": {
      let h = 4;
      h += P(M, y - h, b.text, 14, CW, { bold: true, lh: 1.2 });
      if (b.sub) h += 2 + P(M, y - h - 2, b.sub, 9, CW, { color: GREY });
      return h + 2;
    }
    case "text":
      return P(M, y, b.text, b.small ? 8.5 : 10, CW, { color: b.small ? GREY : NAVY, lh: 1.4 });
    case "highlight": {
      const pad = 14, leftW = b.aside.length ? CW * 0.52 : CW - 2 * pad, asideX = M + pad + leftW + 14, asideW = CW - leftW - 2 * pad - 14;
      const left = (dr) => {
        let h = pad;
        h += doc.para(M + pad, y - h, b.label, 9.5, leftW, { color: GREY, draw: dr }) + 2;
        const vs = tw(b.value, 24, true) <= leftW ? 24 : 16;
        h += doc.para(M + pad, y - h, b.value, vs, leftW, { bold: true, lh: 1.15, draw: dr }) + 2;
        h += doc.para(M + pad, y - h, b.sub, 9, leftW, { color: GREY, draw: dr });
        return h + pad;
      };
      const right = (dr) => {
        let h = pad;
        for (const a of b.aside) {
          h += doc.para(asideX, y - h, a.label, 8.5, asideW, { color: GREY, draw: dr });
          h += doc.para(asideX, y - h, a.value, 12, asideW, { bold: true, draw: dr }) + 6;
        }
        return h + pad - 6;
      };
      const h = Math.max(left(false), b.aside.length ? right(false) : 0);
      if (draw) {
        doc.rect(M, y - h, CW, h, TINT);
        doc.rect(M, y - h, 4, h, ORANGE);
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
          let h = 8;
          h += doc.para(x + 8, y - total - h, a.label, 8.5, cw - 16, { color: GREY, draw: dr });
          h += doc.para(x + 8, y - total - h, a.value, 13, cw - 16, { bold: true, draw: dr });
          h += doc.para(x + 8, y - total - h, a.sub, 7.5, cw - 16, { color: GREY, draw: dr });
          return h + 8;
        };
        const rh = Math.max(...row.map((a) => cell(a, 0, false)));
        if (draw) row.forEach((a, j) => {
          const x = M + j * (cw + gap);
          doc.rect(x, y - total - rh, cw, rh, "0.965 0.969 0.976");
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
        const rh = Math.max(...cells.map((c, i) => doc.para(0, 0, c, size, colW(i), { bold: bold || i === 0, draw: false }))) + 8;
        if (draw) {
          if (hi) doc.rect(M, y - h - rh, CW, rh, TINT);
          cells.forEach((c, i) => doc.para(colX(i) + 4, y - h - 4, c, size, colW(i), { bold: bold || i === 0 || hi, color, draw: true }));
          doc.line(M, y - h - rh, M + CW, y - h - rh, bold ? NAVY : LIGHT, bold ? 0.9 : 0.6);
        }
        h += rh;
      };
      if (b.head.length) row(b.head, true, 8.5, GREY, false);
      for (const r of b.rows) row(r.cells, false, 9.5, NAVY, r.highlight);
      if (b.note) h += 4 + P(M, y - h - 4, b.note, 8, CW, { color: GREY });
      return h;
    }
    case "chart":
      return chart(doc, b.chart, draw);
    case "roof":
      return roof(doc, b, draw);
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
        doc.rect(M, y - h, CW, h, b.tone === "warn" ? WARN : "0.965 0.969 0.976");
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
    case "contact": {
      const lang = doc.rep.lang;
      const half = (CW - 16) / 2;
      const left = (dr) => {
        if (!doc.rep.cta) return 0;
        let h = 12;
        h += doc.para(M + 12, y - h, t.next.toUpperCase(), 8, half - 24, { bold: true, color: ORANGE, draw: dr }) + 2;
        h += doc.para(M + 12, y - h, doc.rep.cta.label, 12, half - 24, { bold: true, draw: dr }) + 2;
        h += doc.para(M + 12, y - h, doc.rep.cta.text, 8.5, half - 24, { color: GREY, draw: dr });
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
        if (doc.rep.cta) doc.rect(M, y - h, half, h, TINT);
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
    doc.rect(M, bottom, W, H, "0.86 0.87 0.89");
    doc.text(M + W / 2 - tw(t.noImg, 8) / 2, bottom + H - 16, t.noImg, 8, false, GREY);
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
    ops.unshift(`${NAVY} rg 0 ${PH - 62} ${PW} 62 re f`, `${ORANGE} rg 0 ${PH - 65} ${PW} 3 re f`);
    // Logo (110 pt breit, vertikal im Kopf zentriert)
    const lh = 110 * logo.h / logo.w;
    ops.push(`q 110 0 0 ${lh.toFixed(2)} ${M} ${(PH - 31 - lh / 2).toFixed(2)} cm /Logo Do Q`);
    const right = [rep.title, (rep.address ? rep.address + " · " : "") + dateStr];
    doc.text(PW - M - tw(right[0], 9.5, true), PH - 30, right[0], 9.5, true, "1 1 1");
    const r2 = right[1].length > 70 ? right[1].slice(0, 69) + "…" : right[1];
    doc.text(PW - M - tw(r2, 8), PH - 43, r2, 8, false, "0.75 0.75 0.75");
    doc.line(M, 44, PW - M, 44, LIGHT, 0.6);
    doc.text(M, 32, `${firma.name} · ${firma.strasse} · ${firma.plz} ${firma.ort} · ${firma.telefon ? firma.telefon + " · " : ""}${firma.mail} · halora.ch`, 7.5, false, GREY);
    doc.text(M, 22, t.footer, 7, false, GREY);
    const pg = t.page(i + 1, doc.pages.length);
    doc.text(PW - M - tw(pg, 7.5), 32, pg, 7.5, false, GREY);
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
  const kids = doc.pages.map((ops) => {
    const content = Buffer.from(ops.join("\n"), "latin1");
    const cid = add({ head: `<< /Length ${content.length} >>`, data: content });
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${res} /Contents ${cid} 0 R >>`);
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
    } else flat.push(b.type === "heading" ? { ...b, keep: true } : b);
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
