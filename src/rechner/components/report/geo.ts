// Geometrie für das Luftbild im Bericht: WGS84 → LV95, Ausschnitt, WMS-URL (swisstopo SWISSIMAGE).
import { lv95ToWgs84, type RoofFace } from '../../lib/roof';
import type { RoofImageInput } from './types';

/**
 * WGS84 → LV95. Startwert mit der Näherungsformel von swisstopo, danach Newton-Schritte gegen
 * lv95ToWgs84(), damit Hin- und Rückrechnung exakt zusammenpassen (Module stammen aus lv95ToWgs84).
 */
export function wgs84ToLv95(lat: number, lng: number): [number, number] {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lng * 3600 - 26782.5) / 10000;
  let e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3;
  let n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3;
  for (let i = 0; i < 3; i++) {
    const [la, ln] = lv95ToWgs84(e, n);
    const d = 1;
    const [laE, lnE] = lv95ToWgs84(e + d, n), [laN, lnN] = lv95ToWgs84(e, n + d);
    const a = (laE - la) / d, b = (laN - la) / d, c = (lnE - ln) / d, dd = (lnN - ln) / d;
    const det = a * dd - b * c;
    if (!det) break;
    const r1 = lat - la, r2 = lng - ln;
    e += (dd * r1 - b * r2) / det;
    n += (-c * r1 + a * r2) / det;
  }
  return [e, n];
}

/** Bildausschnitt um die gewählten (sonst eigenen) Flächen, mit Rand und festem Seitenverhältnis. */
export function roofBbox(input: RoofImageInput, aspect: number, pad = 0.35, minSpan = 36): [number, number, number, number] {
  if (input.bbox) return input.bbox;
  const pick = input.faces.filter((f) => f.selected);
  const use = pick.length ? pick : input.faces.filter((f) => f.own);
  const pts = (use.length ? use : input.faces).flatMap((f) => f.rings.flat());
  if (!pts.length) return [0, 0, 1, 1];
  let minE = Infinity, minN = Infinity, maxE = -Infinity, maxN = -Infinity;
  for (const [e, n] of pts) { minE = Math.min(minE, e); maxE = Math.max(maxE, e); minN = Math.min(minN, n); maxN = Math.max(maxN, n); }
  let w = Math.max(minSpan, (maxE - minE) * (1 + 2 * pad)), h = Math.max(minSpan / aspect, (maxN - minN) * (1 + 2 * pad));
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const cE = (minE + maxE) / 2, cN = (minN + maxN) / 2;
  return [cE - w / 2, cN - h / 2, cE + w / 2, cN + h / 2];
}

/** swisstopo WMS GetMap (SWISSIMAGE) für einen LV95-Ausschnitt. */
export function wmsUrl(bbox: [number, number, number, number], width: number, height: number) {
  const b = bbox.map((v) => v.toFixed(2)).join(',');
  return 'https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swissimage&STYLES='
    + `&CRS=EPSG:2056&BBOX=${b}&WIDTH=${Math.round(width)}&HEIGHT=${Math.round(height)}&FORMAT=image/jpeg`;
}

/** Aus der Dachanalyse (RoofFace + summarizeRoof().moduleRects in WGS84) die Bericht-Eingabe bauen. */
/** Geplante Module für eine kleinere Anlage: ertragreichste Fläche zuerst, auf einer Fläche als kompakter Block um deren Mitte. */
export function planModules(rects: [number, number][][], groups: number[] | undefined, n: number): [number, number][][] {
  n = Math.max(0, Math.round(n));
  if (n >= rects.length) return rects;
  const sizes = groups && groups.reduce((a, b) => a + b, 0) === rects.length ? groups : [rects.length];
  const out: [number, number][][] = [];
  let i = 0;
  for (const size of sizes) {
    const left = n - out.length;
    if (left <= 0) break;
    const g = rects.slice(i, i + size); i += size;
    if (g.length <= left) { out.push(...g); continue; }
    const c = (r: [number, number][]) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    const cs = g.map(c), mx = cs.reduce((s, p) => s + p[0], 0) / cs.length, my = cs.reduce((s, p) => s + p[1], 0) / cs.length;
    // Abstand zur Mitte, Breitengrad gestaucht wie auf der Karte (≈ cos 47°)
    const d = (p: number[]) => ((p[0] - mx) ** 2) + ((p[1] - my) * 0.68) ** 2;
    out.push(...g.map((r, k) => ({ r, k })).sort((a, b) => d(cs[a.k]) - d(cs[b.k])).slice(0, left).map((x) => x.r));
  }
  return out;
}

export function roofImageFromAnalysis(faces: RoofFace[], selected: Set<string>, moduleRects: [number, number][][], shift: [number, number] = [0, 0], maxModules?: number, moduleGroups?: number[]): RoofImageInput {
  // shift: Lageabgleich Luftbild ↔ Dachpolygon (roofImage.ts), damit Flächen und Module auf dem sichtbaren Dach liegen
  const mv = (r: [number, number][]) => r.map(([e, n]) => [e + shift[0], n + shift[1]] as [number, number]);
  return {
    faces: faces.filter((f) => f.ownBuilding || selected.has(f.id)).map((f) => ({ rings: f.ownBuilding ? f.rings.map(mv) : f.rings, selected: selected.has(f.id), own: f.ownBuilding })),
    // maxModules: Anlage «auf Verbrauch ausgelegt» zeigt nur die geplanten Module (beste Dachflächen zuerst)
    modules: (maxModules != null ? planModules(moduleRects, moduleGroups, maxModules) : moduleRects).map((r) => mv(r.map(([lat, lng]) => wgs84ToLv95(lat, lng)))),
  };
}
