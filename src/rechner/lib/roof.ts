// Dachanalyse für jede Adresse der Schweiz.
// Datenquellen (Bund, frei verfügbar): sonnendach.ch (BFE) für Dachflächen, Gebäude- und Wohnungsregister (BFS/GWR)
// für Gebäudemittelpunkt, Grundfläche und Anzahl Wohnungen.
// Vorgehen: Startfläche am Gebäudemittelpunkt → angrenzende Flächen desselben Gebäudes → pro Fläche Modulfeld
// (Flachdach: innerhalb der Attika mit Randabstand, Ost-West-Aufständerung; Schrägdach: dachparallel).

import { ANNAHMEN } from '../../lib/annahmen';
import { faceStat, LAYOUT } from './roofLayout';
import { dach3d, type Face3D } from '../../lib/dach/bund3d';

const API = 'https://api3.geo.admin.ch/rest/services';

/**
 * Annahmen. Ertrag wie das Bundesamt für Energie (sonnendach.ch): stromertrag = Einstrahlung × 20 % Modulwirkungsgrad × 80 % Performance Ratio
 * (in den geo.admin-Daten gilt stromertrag = gstrahlung × 0,16, geprüft 29.12.2026). Spezifischer Ertrag je kWp = Einstrahlung (kWh/m²) × 0,80.
 * Darum hier 0,20 (Wirkungsgrad, mit dem der Bund rechnet) und kein Zuschlag: sonst wäre der Ertrag doppelt zu hoch (bis 12/2026: 0,17 und +3 % = rund 21 % zu viel).
 */
export const ROOF = {
  sonnendachEfficiency: ANNAHMEN.ertrag.bundWirkungsgrad, // 0,20; specific = stromertrag / (Fläche × 0,20) = Einstrahlung × PR 0,80
  modulePower: 0.2427, // kWp pro m² Modulfläche (Aiko Neostar 485 W auf 1,762 × 1,134 m)
  flat: { edge: 1.0, cover: 0.85 }, // Flachdach: 1 m Abstand zur Attika, 85 % Belegung (Ost-West mit Wartungsgängen)
  pitched: { edge: 0.3, cover: 0.92 }, // Schrägdach: 30 cm Randabstand, 92 % Belegung (Kamine, Fenster)
  flatBelow: 10, // Grad – darunter gilt eine Fläche als Flachdach
  bonus: 1, // kein Zuschlag mehr (Performance Ratio 80 % des Bundes gilt unverändert)
  searchRadius: 45,
  adjacency: 1.2,
  minModuleArea: 4, // m² – kleinere Restflächen werden nicht belegt
};

export interface Building {
  egid: string;
  x: number; y: number; // Gebäudemittelpunkt LV95
  footprint: number | null; // m²
  units: number | null; // Wohnungen
  category: number | null; // GWR-Gebäudekategorie (1020 reines Wohnen, 1030/1040 teilweise, 1060/1080 ohne Wohnnutzung)
  year: number | null;
}

export interface RoofFace {
  id: string;
  klasse: number;
  flaeche: number;
  stromertrag: number;
  ausrichtung: number;
  neigung: number;
  flat: boolean;
  egid: string | null;
  building: number;
  rings: [number, number][][];
  latlngs: [number, number][][];
  moduleLatlngs: [number, number][][]; // Modulfeld für die Karte
  moduleArea: number; // m² belegbare Fläche
  kwp: number;
  modules?: number; // Anzahl Module (eigene Flächen, ohne Luftbild-Hindernisse)
  kwh: number; // Jahresertrag des Modulfelds
  specific: number; // kWh pro kWp
  ownBuilding: boolean;
  mstrahlung?: number; // mittlere Einstrahlung kWh/m² (sonnendach)
  sbYear?: number | null; // Jahr der Dachdaten (sb_datum_erstellung)
  stale?: boolean; // Dachdaten älter als das Gebäude → keine Ausrichtung aufs Luftbild
  /** Höhe der Fläche (nur aus dem 3D-Modell) */
  z?: number;
  /** Fläche stammt aus dem 3D-Gebäudemodell swissBUILDINGS3D (exakter, aktueller Umriss) */
  exakt?: boolean;
  pvgis?: boolean; // Ertrag aus PVGIS (EU-Kommission, JRC) statt umgerechnet
  geschaetzt?: boolean; // Ertrag nicht direkt von sonnendach, sondern mit dem Ausrichtungsmodell umgerechnet (Prüfung 30.12.2026)
  /** Gebäudehöhe über dem tiefsten Punkt, m (nur 3D-Modell) */
  hoehe?: number;
  /** Standardmässig nicht belegt: Terrasse/tiefere Ebene, Kleinfläche, schmaler Streifen (Nutzer kann sie antippen). */
  exclude?: 'terrace' | 'lower' | 'small' | 'narrow' | 'canopy' | null;
}

export interface RoofResult {
  faces: RoofFace[];
  outdated?: { built: number; data: number } | null; // Dachdaten älter als das Gebäude
  exakt?: boolean; // Dachflächen aus dem 3D-Gebäudemodell
  schutz?: { name: string; kategorie: 'A' | 'B' } | null; // im KGS-Inventar des Bundes
  bestand?: { kw: number; seit: string } | null; // bestehende PV-Anlage laut Bundesregister (Elektrizitätsproduktionsanlagen)
  center: [number, number];
  building: Building | null;
}

/** LV95 → WGS84 (Näherungsformel swisstopo, Genauigkeit < 1 m) */
export function lv95ToWgs84(e: number, n: number): [number, number] {
  const y = (e - 2600000) / 1e6, x = (n - 1200000) / 1e6;
  const lng = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3;
  return [(lat * 100) / 36, (lng * 100) / 36];
}

// ---------- Geometrie ----------
type Ring = [number, number][];

function ringsOf(g: any): Ring[] {
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates.map((r: any) => r.map((c: number[]) => [c[0], c[1]]));
  if (g.type === 'MultiPolygon') return g.coordinates.flatMap((p: any) => p.map((r: any) => r.map((c: number[]) => [c[0], c[1]])));
  return [];
}

const signedArea = (r: Ring) => {
  let s = 0;
  for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return s / 2;
};

function pointInRing(px: number, py: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distPointSeg(px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]) {
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToRings(px: number, py: number, rings: Ring[]) {
  if (rings.some((r) => pointInRing(px, py, r))) return 0;
  let d = Infinity;
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) d = Math.min(d, distPointSeg(px, py, r[i], r[i + 1]));
  return d;
}

/** Polygon um d Meter nach innen versetzen (Kanten parallel verschieben, Ecken schneiden). */
export function insetRing(ring: Ring, d: number): Ring | null {
  let r = ring.slice();
  if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push(r[0]);
  // sehr kurze Kanten (< 0.3 m) entfernen, sie erzeugen Spitzen
  r = r.filter((p, i) => i === 0 || Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) > 0.3);
  if (r.length < 4) return null;
  const ccw = signedArea(r) > 0;
  const pts = r.slice(0, -1);
  const n = pts.length;
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
    // Innen = links bei Gegenuhrzeigersinn
    const nx = (ccw ? -dy : dy) / len, ny = (ccw ? dx : -dx) / len;
    return { p: [p[0] + nx * d, p[1] + ny * d] as [number, number], dx, dy };
  });
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = lines[(i - 1 + n) % n], b = lines[i];
    const den = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(den) < 1e-9) { out.push(b.p); continue; }
    const t = ((b.p[0] - a.p[0]) * b.dy - (b.p[1] - a.p[1]) * b.dx) / den;
    out.push([a.p[0] + a.dx * t, a.p[1] + a.dy * t]);
  }
  out.push(out[0]);
  const area = signedArea(out);
  // Richtung gekippt oder Fläche grösser als vorher → Polygon zu klein für den Randabstand
  if (Math.sign(area) !== Math.sign(signedArea(r)) || Math.abs(area) >= Math.abs(signedArea(r))) return null;
  return out;
}

function adjacent(a: RoofFace, b: RoofFace, tol: number) {
  for (const ra of a.rings) for (const p of ra) if (distToRings(p[0], p[1], b.rings) <= tol) return true;
  for (const rb of b.rings) for (const p of rb) if (distToRings(p[0], p[1], a.rings) <= tol) return true;
  return false;
}

// ---------- Daten laden ----------

/** Gebäudedaten aus dem eidg. Gebäude- und Wohnungsregister (GWR). */
export async function loadBuilding(egid: string): Promise<Building | null> {
  if (!egid || !/^\d+$/.test(egid)) return null;
  try {
    const d = await fetch(`${API}/ech/MapServer/ch.bfs.gebaeude_wohnungs_register/${egid}_0?returnGeometry=false`).then((r) => r.json());
    const a = d?.feature?.attributes;
    if (!a?.gkode || !a?.gkodn) return null;
    return { egid, x: a.gkode, y: a.gkodn, footprint: a.garea ?? null, units: a.ganzwhg ?? null, category: a.gkat ?? null, year: a.gbauj ?? null };
  } catch { return null; }
}

function computeFace(p: any, rings: Ring[]) {
  const flat = p.neigung < ROOF.flatBelow;
  const cfg = flat ? ROOF.flat : ROOF.pitched;
  const moduleRings = rings.map((r) => insetRing(r, cfg.edge)).filter((r): r is Ring => !!r);
  const innerArea = moduleRings.reduce((s, r) => s + Math.abs(signedArea(r)), 0);
  // Polygonfläche (Grundriss) → bei Schrägdächern auf die geneigte Fläche umrechnen
  const slope = flat ? 1 : 1 / Math.cos((p.neigung * Math.PI) / 180);
  const outline = rings.reduce((s, r) => s + Math.abs(signedArea(r)), 0) || 1;
  // Verhältnis Innenfläche/Umriss auf die sonnendach-Fläche übertragen (sonnendach misst die echte Dachfläche)
  let moduleArea = (innerArea / outline) * p.flaeche * cfg.cover;
  if (!isFinite(moduleArea) || moduleArea < ROOF.minModuleArea) moduleArea = 0;
  void slope;
  const specific = p.flaeche > 0 ? p.stromertrag / (p.flaeche * ROOF.sonnendachEfficiency) : 0;
  const kwp = moduleArea * ROOF.modulePower;
  return { flat, moduleRings, moduleArea, kwp, kwh: kwp * specific * ROOF.bonus, specific: specific * ROOF.bonus };
}

/** Bestehende Solaranlage am Gebäude laut Bundesregister (BFE, Elektrizitätsproduktionsanlagen, Pronovo-Daten). */
async function loadBestand(x: number, y: number, sx: number, sy: number, egid?: string): Promise<{ kw: number; seit: string } | null> {
  const e = 60;
  const url = `${API}/api/MapServer/identify?geometryType=esriGeometryPoint&geometry=${x},${y}`
    + `&imageDisplay=120,120,96&mapExtent=${x - e},${y - e},${x + e},${y + e}&tolerance=20`
    + `&layers=all:ch.bfe.elektrizitaetsproduktionsanlagen&sr=2056&returnGeometry=true&lang=de`;
  const res = await fetch(url).then((r) => r.json());
  let kw = 0, seit = '';
  for (const it of res.results || []) {
    const a = it.attributes || it.properties || {};
    if (a.sub_category_en !== 'Photovoltaic') continue;
    const g = it.geometry || {};
    const gx = g.x ?? g.coordinates?.[0], gy = g.y ?? g.coordinates?.[1];
    const mine = (egid && String(a.egid) === String(egid)) || (gx != null && Math.hypot(gx - x, gy - y) < 3) || (gx != null && Math.hypot(gx - sx, gy - sy) < 3);
    if (!mine) continue;
    kw += parseFloat(String(a.total_power).replace(',', '.')) || 0;
    seit = String(a.beginning_of_operation || '').slice(-4) || seit;
  }
  return kw > 0 ? { kw: Math.round(kw * 10) / 10, seit } : null;
}

// Kulturgüterschutz-Inventar des Bundes (KGS, BABS): A = national, B = regional bedeutend. Prüfung 30.12.2026: am Bundesplatz 3
// (Bundeshaus) fehlte ein Hinweis. Kantonale Denkmalverzeichnisse sind nicht drin, darum steht der allgemeine Hinweis weiter im Bericht.
async function loadSchutz(x: number, y: number, sx: number, sy: number): Promise<{ name: string; kategorie: 'A' | 'B' } | null> {
  const e = 50;
  const url = `${API}/all/MapServer/identify?geometryType=esriGeometryPoint&geometry=${x},${y}`
    + `&imageDisplay=100,100,96&mapExtent=${x - e},${y - e},${x + e},${y + e}&tolerance=15&layers=all:ch.babs.kulturgueter&sr=2056&returnGeometry=false`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.json());
  for (const it of res.results || []) {
    const a = it.attributes || {};
    const d = Math.min(Math.hypot(a.x - x, a.y - y), Math.hypot(a.x - sx, a.y - sy));
    if (!(d <= 8)) continue; // nur das Objekt an dieser Adresse, nicht das Nachbarhaus
    const k = String(a.kgs_kategorie || '').charAt(0);
    if (k === 'A' || k === 'B') return { name: String(a.beschreibung || ''), kategorie: k };
  }
  return null;
}

/** Lädt alle Dachflächen im Umkreis und markiert die Flächen des Gebäudes an der Adresse. */
export async function analyseRoof(x: number, y: number, egid?: string, lang: 'de' | 'fr' = 'de'): Promise<RoofResult> {
  const building = egid ? await loadBuilding(egid) : null;
  // Gebäudemittelpunkt ist zuverlässiger als der Adresspunkt (der liegt oft beim Eingang)
  const sx = building?.x ?? x, sy = building?.y ?? y;
  const r = ROOF.searchRadius, e = r + 15;
  const url = `${API}/api/MapServer/identify?geometryType=esriGeometryPoint&geometry=${sx},${sy}&geometryFormat=geojson`
    + `&imageDisplay=100,100,96&mapExtent=${sx - e},${sy - e},${sx + e},${sy + e}&tolerance=${Math.round((r / (2 * e)) * 100)}`
    + `&layers=all:ch.bfe.solarenergie-eignung-daecher&sr=2056&returnGeometry=true&limit=300&lang=${lang}`;
  const bestandP = loadBestand(x, y, sx, sy, egid).catch(() => null);
  const schutzP = loadSchutz(x, y, sx, sy).catch(() => null);
  const res = await fetch(url).then((resp) => resp.json());
  const faces: RoofFace[] = (res.results || []).map((it: any) => {
    const p = it.properties, rings = ringsOf(it.geometry);
    const c = computeFace(p, rings);
    return {
      id: String(it.featureId ?? it.id),
      klasse: p.klasse, flaeche: p.flaeche, stromertrag: p.stromertrag,
      ausrichtung: p.ausrichtung, neigung: p.neigung, flat: c.flat,
      egid: p.gwr_egid != null ? String(p.gwr_egid) : null,
      building: p.building_id,
      rings,
      latlngs: rings.map((ring) => ring.map(([ee, nn]) => lv95ToWgs84(ee, nn))),
      moduleLatlngs: c.moduleRings.map((ring) => ring.map(([ee, nn]) => lv95ToWgs84(ee, nn))),
      moduleArea: c.moduleArea, kwp: c.kwp, kwh: c.kwh, specific: c.specific,
      ownBuilding: false,
      mstrahlung: p.mstrahlung ?? undefined,
      sbYear: parseInt(p.sb_datum_erstellung) || null,
      exclude: null,
    };
  });

  // Startflächen: unter dem Gebäudemittelpunkt (oder nächste, max. 15 m) + Flächen mit passender EGID
  const seeds = new Set<RoofFace>();
  const near = faces.map((f) => ({ f, d: distToRings(sx, sy, f.rings) })).sort((a, b) => a.d - b.d);
  if (near[0] && near[0].d <= 15) seeds.add(near[0].f);
  if (egid) faces.filter((f) => f.egid === egid).forEach((f) => seeds.add(f));
  // Zusammenhängende Flächen ergänzen – Nachbarhäuser (andere EGID) und Entferntes ausschliessen
  const own = new Set(seeds);
  const maxDist = building?.footprint ? Math.max(20, Math.sqrt(building.footprint) * 1.2) : 30;
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of faces) {
      if (own.has(f)) continue;
      if (egid && f.egid && f.egid !== egid) continue;
      if (distToRings(sx, sy, f.rings) > maxDist) continue;
      if ([...own].some((o) => o.building === f.building || adjacent(o, f, ROOF.adjacency))) { own.add(f); grew = true; }
    }
  }
  // (>=: Baujahr = Datenjahr heisst oft Daten vor Fertigstellung)
  // Veraltete Dachdaten: Gebäude laut Register jünger als die Dachdaten und keine eigene Fläche mit der EGID der Adresse
  const ownList = [...own];
  const dataYear = building?.year && ownList.length && !ownList.some((f) => egid && f.egid === egid)
    ? Math.max(...ownList.map((f) => f.sbYear || 0)) : 0;
  const outdated = dataYear > 0 && building!.year! >= dataYear ? { built: building!.year!, data: dataYear } : null;
  own.forEach((f) => { f.ownBuilding = true; if (outdated) f.stale = true; });
  // Exakte, aktuelle Dachflächen aus dem 3D-Gebäudemodell des Bundes (swissBUILDINGS3D); sonnendach liefert dann nur den Ertrag.
  // Behebt veraltete Bundesflächen (Neubau nach den sonnendach-Daten) und ungenaue Umrisse in der ganzen Schweiz (Prüfung 29.12.2026).
  let exact: Face3D[] | null = null;
  try { const [la, lo] = lv95ToWgs84(sx, sy); exact = await dach3d(la, lo, egid, sx, sy); } catch { exact = null; }
  if (typeof location !== 'undefined' && location.search.includes('roofdebug')) (globalThis as any).__faces3d = exact; // QA
  let list = faces;
  if (exact?.length) {
    const ownSd = faces.filter((f) => f.ownBuilding);
    list = [...faces.filter((f) => !f.ownBuilding), ...exact.map((x, i) => faceFrom3d(x, i, ownSd, egid ?? null))];
    // Prüfung 30.12.2026 (B): umgerechneten Ertrag durch PVGIS ersetzen; fällt PVGIS aus, bleibt «Ertrag geschätzt»
    const [la, lo] = lv95ToWgs84(sx, sy);
    await Promise.all(list.filter((f) => f.ownBuilding && f.geschaetzt).map(async (f) => {
      const y = await pvgisErtrag(la, lo, f.neigung, f.ausrichtung);
      if (y) { f.specific = y; f.geschaetzt = false; f.pvgis = true; }
    }));
  }
  // Eigene Flächen: Leistung aus der echten Modulbelegung (Aiko-Modulmass, Randabstände) statt aus der Fläche
  for (const f of list) {
    if (!f.ownBuilding) continue;
    const st = faceStat(f, {}, list);
    f.modules = st.modules; f.kwp = st.kwp; f.kwh = st.kwh; f.moduleArea = st.modules * LAYOUT.module.long * LAYOUT.module.short;
  }
  classifyFaces(list);
  return { faces: list, center: lv95ToWgs84(sx, sy), building, outdated: exact?.length ? null : outdated, exakt: !!exact?.length, bestand: await bestandP, schutz: await schutzP };
}

const winkel = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** Ertrag in kWh pro kWp (Mittelland), falls keine passende sonnendach-Fläche existiert. */
function ertragModell(neigung: number, ausrichtung: number) {
  const a = (neigung * Math.PI) / 180, c = Math.cos((ausrichtung * Math.PI) / 180);
  const kwhKwp = 950 + 280 * Math.sin(a) * c - 250 * Math.sin(a) ** 2;
  return kwhKwp;
}

/** kWh/kWp aus PVGIS über /api/pvgis (Zwischenspeicher auf dem Server); null bei Ausfall oder nach 5 s. */
async function pvgisErtrag(lat: number, lon: number, neigung: number, ausrichtung: number): Promise<number | null> {
  if (typeof location === 'undefined') return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const q = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), neigung: String(Math.round(neigung)), ausrichtung: String(Math.round(((ausrichtung + 540) % 360) - 180)) });
    const r = await fetch('/api/pvgis/?' + q, { signal: ctl.signal });
    clearTimeout(t);
    const d = r.ok ? await r.json() : null;
    return d?.ok && Number.isFinite(d.kwhProKwp) ? d.kwhProKwp : null;
  } catch { return null; }
}

/** RoofFace aus einer 3D-Fläche; Ertrag und Eignung von der passenden sonnendach-Fläche. */
function faceFrom3d(x: Face3D, i: number, sd: RoofFace[], egid: string | null): RoofFace {
  const flat = x.neigung < ROOF.flatBelow;
  // Stichproben-Punkte der 3D-Fläche → überlappende sonnendach-Flächen mit ähnlicher Ausrichtung
  const pts: [number, number][] = [];
  const r0 = x.rings[0];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of r0) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const st = Math.max(0.5, Math.sqrt(((x1 - x0) * (y1 - y0)) / 60));
  for (let px = x0 + st / 2; px < x1; px += st) for (let py = y0 + st / 2; py < y1; py += st)
    if (x.rings.reduce((n, r) => n + (pointInRing(px, py, r) ? 1 : 0), 0) % 2 === 1) pts.push([px, py]);
  const aehnlich = (f: RoofFace) => (flat && f.neigung < ROOF.flatBelow) || (winkel(f.ausrichtung, x.ausrichtung) < 30 && Math.abs(f.neigung - x.neigung) < 15);
  let best: RoofFace | null = null, bestN = 0;
  for (const f of sd) {
    if (!aehnlich(f)) continue;
    const n = pts.filter(([px, py]) => f.rings.some((r) => pointInRing(px, py, r))).length;
    if (n > bestN) { bestN = n; best = f; }
  }
  if (!best) best = sd.filter(aehnlich).sort((a, b) => winkel(a.ausrichtung, x.ausrichtung) - winkel(b.ausrichtung, x.ausrichtung))[0] ?? null;
  if (typeof location !== 'undefined' && location.search.includes('roofdebug')) ((globalThis as any).__vgl ??= []).push({ f: Math.round(x.flaeche), n3: Math.round(x.neigung), a3: Math.round(x.ausrichtung), nS: best?.neigung, aS: best?.ausrichtung }); // QA
  // Ertrag: von der überlappenden sonnendach-Fläche (gleicher Standort, Verschattung, Klima). Weicht die neue Fläche in
  // Neigung (> 5°) oder Ausrichtung (> 15°) ab, z. B. bei einem Neubau, wird der Wert im Verhältnis des Ausrichtungsmodells umgerechnet.
  const gleich = best && Math.abs(best.neigung - x.neigung) <= 5 && (flat || winkel(best.ausrichtung, x.ausrichtung) <= 15);
  const proM2 = best && best.flaeche > 0
    ? (best.stromertrag / best.flaeche) * (gleich ? 1 : ertragModell(x.neigung, x.ausrichtung) / ertragModell(best.neigung, best.ausrichtung))
    : ertragModell(x.neigung, x.ausrichtung) * ROOF.sonnendachEfficiency;
  const p = {
    flaeche: x.flaeche, stromertrag: proM2 * x.flaeche,
    neigung: Math.round(x.neigung), ausrichtung: Math.round(x.ausrichtung),
  };
  const c = computeFace(p, x.rings);
  const klasse = best?.klasse ?? (proM2 > 220 ? 4 : proM2 > 180 ? 3 : proM2 > 140 ? 2 : 1);
  return {
    id: `3d-${i}`,
    klasse, flaeche: x.flaeche, stromertrag: p.stromertrag,
    ausrichtung: p.ausrichtung, neigung: p.neigung, flat: c.flat,
    egid,
    // Flachdach-Ebenen nach Höhe trennen (je 0,5 m), Schrägdach ein Gebäudeteil
    building: flat ? 100000 + Math.round(x.z * 2) : 1,
    rings: x.rings,
    latlngs: x.rings.map((ring) => ring.map(([ee, nn]) => lv95ToWgs84(ee, nn))),
    moduleLatlngs: c.moduleRings.map((ring) => ring.map(([ee, nn]) => lv95ToWgs84(ee, nn))),
    moduleArea: c.moduleArea, kwp: c.kwp, kwh: c.kwh, specific: c.specific,
    ownBuilding: true,
    geschaetzt: !gleich,
    mstrahlung: best?.mstrahlung,
    sbYear: best?.sbYear ?? null,
    z: x.z, exakt: true, hoehe: x.top != null && x.ground != null ? x.top - x.ground : undefined,
    exclude: null,
  };
}

// ---------- Terrassen, tiefere Ebenen, Restflächen (Flachdach) ----------

export const TERRACE = {
  smallArea: 15, // m² – Kleinflächen neben einer grösseren Fläche (Vordach, Treppenhaus, Lift)
  minWidth: 2.5, // m – nach Attika-Abstand muss mindestens eine Ost-West-Doppelreihe Platz haben
  shadeRatio: 0.9, // mittlere Einstrahlung unter 90 % der Hauptfläche → tiefer gelegen / verschattet
  canopyArea: 20, // m² – Vordächer, Eingangs-/Velo-Unterstände, Balkondächer: kleine Flächen am Gebäuderand
  canopyDepth: 3, // m – schmaler als das gilt als Vordach
  canopyTilt: 15, // Grad – deutlich flacher oder steiler als das Hauptdach
};

/** Passt ein Quadrat der Seitenlänge `side` in die Fläche (Raster 0,25 m, nach der längsten Kante ausgerichtet)? */
export function fitsSquare(rings: Ring[], side: number) {
  let best = 0, ang = 0;
  for (const r of rings) for (let i = 1; i < r.length; i++) {
    const dx = r[i][0] - r[i - 1][0], dy = r[i][1] - r[i - 1][1], len = Math.hypot(dx, dy);
    if (len > best) { best = len; ang = Math.atan2(dy, dx); }
  }
  if (!rings.length || !rings[0].length) return false;
  const c = Math.cos(ang), s = Math.sin(ang), [ox, oy] = rings[0][0], cell = 0.25;
  const uv = rings.map((r) => r.map(([x, y]) => [(x - ox) * c + (y - oy) * s, -(x - ox) * s + (y - oy) * c] as [number, number]));
  let umin = Infinity, vmin = Infinity, umax = -Infinity, vmax = -Infinity;
  for (const r of uv) for (const [u, v] of r) { umin = Math.min(umin, u); vmin = Math.min(vmin, v); umax = Math.max(umax, u); vmax = Math.max(vmax, v); }
  const w = Math.ceil((umax - umin) / cell), h = Math.ceil((vmax - vmin) / cell), k = Math.ceil(side / cell);
  if (w < k || h < k || w * h > 1_000_000) return w >= k && h >= k; // sehr grosse Flächen: nicht schmal
  // Höhe der zusammenhängenden Dachzellen je Spalte (Histogramm-Methode für das grösste Quadrat)
  const run = new Int32Array(w);
  for (let j = 0; j < h; j++) {
    let streak = 0;
    for (let i = 0; i < w; i++) {
      const u = umin + (i + 0.5) * cell, v = vmin + (j + 0.5) * cell;
      const inside = uv.reduce((n, r) => n + (pointInRing(u, v, r) ? 1 : 0), 0) % 2 === 1;
      run[i] = inside ? run[i] + 1 : 0;
      streak = run[i] >= k ? streak + 1 : 0;
      if (streak >= k) return true;
    }
  }
  return false;
}

/**
 * Markiert Flachdachflächen des Gebäudes, die standardmässig frei bleiben (Attika/Terrasse/tiefere Ebene):
 * - Kleinflächen (< 15 m²) neben einer grösseren Fläche,
 * - schmale Streifen (nach 1 m Attika-Abstand < 2,5 m breit),
 * - andere Gebäudeteile als die Hauptfläche mit deutlich geringerer Eignung bzw. Einstrahlung (tiefer gelegen).
 * Die grösste Flachdachfläche (Hauptdach) wird nie ausgeschlossen. Höhenangaben je Fläche bietet der Bund nicht an.
 */
export function classifyFaces(faces: RoofFace[]) {
  const own = faces.filter((f) => f.ownBuilding && f.kwp > 0);
  if (own.length < 2) return faces;
  const biggest = (l: RoofFace[]) => l.reduce((a, b) => (b.flaeche > a.flaeche ? b : a));
  const main = biggest(own);
  // Vordächer (Eingang, Velo/Carport am Haus, Glas-/Kunststoffdächer, Balkondächer): klein, am Hauptdach anliegend und
  // schmal, deutlich anders geneigt oder ein anderer Gebäudeteil/eine andere Gebäudenummer
  for (const f of own) {
    if (f === main || f.flaeche >= TERRACE.canopyArea) continue;
    if (!own.some((o) => o !== f && o.flaeche > f.flaeche && adjacent(o, f, ROOF.adjacency))) continue;
    const otherPart = f.building !== main.building || (!!f.egid && !!main.egid && f.egid !== main.egid);
    const tiltDiff = Math.abs(f.neigung - main.neigung) >= TERRACE.canopyTilt;
    const shallow = !fitsSquare(f.rings, TERRACE.canopyDepth);
    if (f.flat && main.flat && !otherPart && !shallow) continue; // gleichartige Flachdach-Restfläche → unten (Attika)
    if (otherPart || tiltDiff || shallow) f.exclude = 'canopy';
  }
  const flat = own.filter((f) => f.flat);
  if (!flat.length) return faces;
  const mainFlat = biggest(flat);
  for (const f of flat) {
    if (f === main || f.exclude) continue;
    const bigger = own.some((o) => o !== f && o.flaeche > f.flaeche && adjacent(o, f, ROOF.adjacency));
    if (f.flaeche < TERRACE.smallArea && bigger) f.exclude = 'small';
    else if (!fitsSquare(f.rings, TERRACE.minWidth + 2 * ROOF.flat.edge)) f.exclude = 'narrow';
    else if (f !== mainFlat && f.building !== mainFlat.building && f.flaeche < mainFlat.flaeche
      && (f.klasse < mainFlat.klasse || (f.mstrahlung && mainFlat.mstrahlung && f.mstrahlung < TERRACE.shadeRatio * mainFlat.mstrahlung))) f.exclude = 'lower';
  }
  return faces;
}

/** Vorauswahl: gut geeignete Flächen des Gebäudes; gibt es keine, dann die mittel geeigneten. Terrassen & Co. bleiben frei. */
export function defaultSelection(faces: RoofFace[]) {
  // mindestens 4 Module, sonst lohnt sich die Fläche nicht (Gerüst, Leitungen)
  const own = faces.filter((f) => f.ownBuilding && f.kwp > 0 && !f.exclude && (f.modules ?? 4) >= 4);
  let pick = own.filter((f) => f.klasse >= 3);
  if (!pick.length) pick = own.filter((f) => f.klasse >= 2);
  return new Set(pick.map((f) => f.id));
}

export function summarize(faces: RoofFace[], selected: Set<string>) {
  const sel = faces.filter((f) => selected.has(f.id));
  const kwp = sel.reduce((s, f) => s + f.kwp, 0);
  const kwh = sel.reduce((s, f) => s + f.kwh, 0);
  return {
    count: sel.length,
    flatCount: sel.filter((f) => f.flat).length,
    pitchedCount: sel.filter((f) => !f.flat).length,
    area: sel.reduce((s, f) => s + f.flaeche, 0),
    moduleArea: sel.reduce((s, f) => s + f.moduleArea, 0),
    kwp, kwh,
    yieldPerKwp: kwp ? kwh / kwp : 0,
  };
}

export const KLASSE_COLORS = ['#9aa3ad', '#7fb0e8', '#f6e27a', '#f6b23a', '#ef7d00', '#b4380c'];

export function orientationLabel(a: number, lang: 'de' | 'fr') {
  const de = ['Süd', 'Südwest', 'West', 'Nordwest', 'Nord', 'Nordost', 'Ost', 'Südost'];
  const fr = ['sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est', 'est', 'sud-est'];
  return (lang === 'de' ? de : fr)[((Math.round(a / 45) % 8) + 8) % 8];
}

export const isFlat = (f: RoofFace) => f.flat;

/** Gebäudetyp aus dem GWR ableiten. */
export function buildingType(b: Building | null, ownArea: number): 'efh' | 'mfh' | 'gewerbe' {
  if (b?.category === 1060 || b?.category === 1080) return 'gewerbe';
  if (b?.units != null) return b.units >= 3 ? 'mfh' : 'efh';
  return ownArea > 600 ? 'gewerbe' : ownArea > 220 ? 'mfh' : 'efh';
}
