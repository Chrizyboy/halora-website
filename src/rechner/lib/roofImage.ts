// Hindernisse auf dem Dach aus dem Luftbild (swisstopo SWISSIMAGE, Zoom 20 ≈ 10 cm/px) – nur im Browser.
// Pro Dachfläche wird die typische Dachhaut robust geschätzt (Median/MAD von Helligkeit, Farbe und Textur);
// Zellen (0,25 m), die deutlich abweichen, gelten als Hindernis: Kamine, Dachfenster, Lüftungen, Aufbauten,
// Gauben, Solaranlagen, Begrünung/Möbel, Schlagschatten hoher Objekte. Den Sicherheitsabstand setzt roofLayout.
// Schlägt etwas fehl (Kacheln, CORS, Zeit), liefert analyseRoofImage() null – die Belegung läuft dann wie bisher.

import { useEffect, useState } from 'preact/hooks';
import { lv95ToWgs84, type RoofFace } from './roof';
import type { Blocked } from './roofLayout';

type Ring = [number, number][];

export const IMAGE = {
  zoom: 20, // höchste Stufe der WMTS-Kacheln (21 gibt es nicht)
  maxTiles: 49,
  cell: 0.25, // m – gleiches Raster wie die Belegung
  edgeIgnore: 0.5, // m am Flächenrand nicht bewerten (Dachrand, Rinne, Wand im Bild) – dort gilt der Randabstand
  shiftRange: 4, // m – Luftbild ist kein True-Orthofoto: Dächer kippen je nach Höhe vom Bildmittelpunkt weg (ohne bekannte Höhe)
  edgeHeight: 40, edgeWin: 1.4, edgeUnique: 0.85, // m / Faktoren – Kantenprüfung bei hohen Gebäuden
  shiftRangeKnown: 5, // m – Obergrenze bei bekannter Höhe unter 40 m (Prüfung 30.12.2026: Zug, Lugano lagen 4 m daneben)
  shiftRangeMax: 20, // m – Obergrenze, nur ab edgeHeight (40 m); darunter höchstens shiftRange, sonst werden Altstadtzeilen zweideutig
  shiftCoarse: 0.4, shiftStep: 0.1, // m – grobe Suche, dann Feinsuche
  shiftGain: 1.03, // Verschiebung nur übernehmen, wenn die Bewertung mindestens 3 % besser wird
  shiftPenalty: 0.02, // kleine Strafe je Meter Verschiebung
  ambiguity: 1.03, // andere Lage höchstens 3 % schlechter → zweideutig, nicht verschieben
  sampleInset: 0.3, // m – Abstand der Stichproben vom Flächenrand
  samples: 2500, // höchstens so viele Stichproben innerhalb der Flächen
  ringOffsets: [0.5, 0.9, 1.3], // m – Stichproben ausserhalb des Gebäudeumrisses
  attach: 1, // m – Nachbarflächen bis zu diesem Abstand gelten als angebaut und werden mitverschoben
  // Hindernis = kompakter, starker Ausreisser gegenüber der typischen Dachhaut der Fläche (robuste Streuung)
  strong: { lum: 40, colour: 28, z: 5 }, // Mindestabweichung (0–255) und Vielfaches der Streuung
  loose: { lum: 24, colour: 18, z: 3.5 }, // nur für die Terrassen-Erkennung (Unruhe der Fläche)
  blob: { min: 0.19, max: 25, fill: 0.25 }, // m² – plausible Grösse, Mindest-Füllgrad der Umgebungsbox
  medium: { lum: 12, colour: 9, z: 4, min: 0.5, max: 4, fill: 0.5 }, // schwacher, aber flächiger Kontrast (Dachfenster auf Ziegeln), auf 0,75 m geglättet: nur kleine, kompakte Rechtecke
  darkAlone: 2.5, // m² – dunkle Flecken (Dachfenster, Lüfter) ohne hellen/farbigen Nachbarn nur bis zu dieser Grösse
  maxShare: 0.2, // mehr als 20 % „Hindernis“ auf einer Fläche → Textur, Schwelle anheben
  close: 2, // Zellen – Lücken bis 1 m zwischen Teilen eines Objekts schliessen
  canopy: { area: 20, lum: 195 }, // m², Helligkeit – Glas/Polycarbonat erscheint im Luftbild sehr hell
  terrace: 0.3, // Flachdach-Nebenfläche mit so viel „Unruhe“ → Terrasse (Belag, Möbel, Pflanzen)
  timeout: 15000,
};

const TILE = (z: number, x: number, y: number) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;

export interface RoofMask {
  x0: number; y0: number; cell: number; w: number; h: number;
  data: Uint8Array; // 1 = Hindernis
  face: Int16Array; // Index in faceIds, -1 = keine eigene Fläche
  faceIds: string[];
  blocked: Blocked;
  stats: Record<string, { share: number; reliable: boolean; median?: number[]; spread?: number[]; looseShare?: number; level?: number }>; // median/spread: Helligkeit, Rot-Grün, Gelb-Blau
  terraces: string[]; // Flachdach-Nebenflächen, die im Bild wie Terrassen aussehen
  canopies: string[]; // kleine, sehr helle Flächen (Glas-/Kunststoff-Vordach)
  shift: [number, number]; // m (LV95 Ost/Nord): wo das Dach im Luftbild tatsächlich erscheint, relativ zum Polygon
  geoShift: [number, number]; // dieselbe Verschiebung in Grad (lat, lng) zum Zeichnen
  shiftGain: number; // Gewinn der gewählten Verschiebung (1 = keine Verbesserung)
  uncertain?: boolean; // Lage auf dem Luftbild zweideutig: nicht verschoben, Hinweis zeigen
  near: Set<string>; // eigene und angebaute Flächen: nur diese werden auf der Karte mitverschoben
}

function pointInRing(px: number, py: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inFace = (x: number, y: number, rings: Ring[]) => rings.reduce((n, r) => n + (pointInRing(x, y, r) ? 1 : 0), 0) % 2 === 1;

/** WGS84 → globale Pixel (Web Mercator, 256-px-Kacheln) */
function merc(lat: number, lng: number, z: number): [number, number] {
  const n = 256 * 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

function loadTile(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('tile ' + url));
    img.src = url;
  });
}

function median(a: Float32Array) {
  if (!a.length) return 0;
  const s = Float32Array.from(a).sort();
  return s[s.length >> 1];
}
function mad(a: Float32Array, m: number) {
  const d = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) d[i] = Math.abs(a[i] - m);
  return median(d) * 1.4826;
}

export async function analyseRoofImage(faces: RoofFace[]): Promise<RoofMask | null> {
  const own = faces.filter((f) => f.ownBuilding && f.kwp > 0);
  const ownAll = faces.filter((f) => f.ownBuilding); // auch Flächen ohne Module: helfen beim Lageabgleich
  if (!own.length || typeof document === 'undefined') return null;
  const hoehe0 = ownAll.reduce((m, f) => Math.max(m, (f as any).hoehe ?? 0), 0) || undefined;
  const pad = 3 + Math.max(IMAGE.shiftRange, maxShiftFor(hoehe0));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of ownAll) for (const r of f.rings) for (const [x, y] of r) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;

  // Kacheln laden (bei sehr grossen Dächern eine Stufe gröber)
  let z = IMAGE.zoom, tx0 = 0, ty0 = 0, tx1 = 0, ty1 = 0;
  for (; z >= 18; z--) {
    const ps = [[minX, minY], [maxX, maxY], [minX, maxY], [maxX, minY]].map(([x, y]) => merc(...lv95ToWgs84(x, y), z));
    tx0 = Math.floor(Math.min(...ps.map((p) => p[0])) / 256); tx1 = Math.floor(Math.max(...ps.map((p) => p[0])) / 256);
    ty0 = Math.floor(Math.min(...ps.map((p) => p[1])) / 256); ty1 = Math.floor(Math.max(...ps.map((p) => p[1])) / 256);
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= IMAGE.maxTiles) break;
  }
  if (z < 18) return null;
  const W = (tx1 - tx0 + 1) * 256, H = (ty1 - ty0 + 1) * 256;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const jobs: Promise<void>[] = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    jobs.push(loadTile(TILE(z, tx, ty)).then((img) => { ctx.drawImage(img, (tx - tx0) * 256, (ty - ty0) * 256); }));
  }
  let timer: any;
  await Promise.race([Promise.all(jobs), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), IMAGE.timeout); })])
    .finally(() => clearTimeout(timer));
  const px = ctx.getImageData(0, 0, W, H).data; // wirft bei CORS-Problemen → Aufrufer fällt zurück

  // Helligkeit, Farbe (Gegenfarben) und Kantenstärke (Sobel) pro Pixel
  const N = W * H, lum = new Float32Array(N), ca = new Float32Array(N), cb = new Float32Array(N), grad = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = px[4 * i], g = px[4 * i + 1], b = px[4 * i + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b; ca[i] = r - g; cb[i] = (r + g) / 2 - b;
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, L = lum;
    const gx = L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1];
    const gy = L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1];
    grad[i] = Math.hypot(gx, gy) / 4;
  }

  // LV95 → Bildpixel: lokal affin (auf < 100 m exakt genug)
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const o = merc(...lv95ToWgs84(cx, cy), z), e = merc(...lv95ToWgs84(cx + 10, cy), z), nn = merc(...lv95ToWgs84(cx, cy + 10), z);
  const ax = (e[0] - o[0]) / 10, ay = (e[1] - o[1]) / 10, bx = (nn[0] - o[0]) / 10, by = (nn[1] - o[1]) / 10;
  const ox = o[0] - tx0 * 256, oy = o[1] - ty0 * 256;
  const pxPerM = Math.hypot(ax, ay);
  const rad = Math.max(1, Math.round((IMAGE.cell * pxPerM) / 2)); // Mittelung über etwa eine Zelle
  const sample = (arr: Float32Array, x: number, y: number) => {
    const u = Math.round(ox + ax * (x - cx) + bx * (y - cy)), v = Math.round(oy + ay * (x - cx) + by * (y - cy));
    let s = 0, n = 0;
    for (let dv = -rad; dv <= rad; dv++) for (let du = -rad; du <= rad; du++) {
      const uu = u + du, vv = v + dv;
      if (uu < 1 || vv < 1 || uu >= W - 1 || vv >= H - 1) continue;
      s += arr[vv * W + uu]; n++;
    }
    return n ? s / n : NaN;
  };

  // Lage abgleichen: das Dach erscheint im Luftbild (kein True-Orthofoto) je nach Höhe verschoben.
  // Gesucht ist die Verschiebung, bei der die Flächen das Bild am besten in einheitliche Bereiche zerlegen:
  // jede Dachfläche für sich einheitlich, der Streifen direkt ausserhalb des Gebäudes davon verschieden.
  const inOwnAll = (x: number, y: number) => ownAll.some((f) => inFace(x, y, f.rings));
  const faceGroups = sampleFaces(ownAll.map((f) => f.rings), minX, minY, maxX, maxY);
  const groups = [...faceGroups, ...ringSamples(ownAll.map((f) => f.rings), inOwnAll)];
  const score = (dx: number, dy: number) => fitScore(groups, faceGroups.length, (x, y) => [sample(lum, x + dx, y + dy), sample(ca, x + dx, y + dy), sample(cb, x + dx, y + dy)]);
  // Veraltete Dachdaten (Neubau): Umriss passt nicht zum Bild → nicht verschieben
  const hoehe = ownAll.reduce((m, f) => Math.max(m, (f as any).hoehe ?? 0), 0) || undefined;
  let reg = ownAll.some((f) => f.stale) ? { shift: [0, 0] as [number, number], gain: 1, uncertain: false } : searchShift(score, maxShiftFor(hoehe));
  // Hochhäuser (Prüfung 30.12.2026, Zürich 82 m): ein volles Dach (Module, Lüftung) ist nicht «einheitlich», die Fassade daneben schon.
  // Darum zusätzlich die Dachkante prüfen: Wo liegt der Umriss auf starken Bildkanten? Widerspricht die Kante der Flächen-Suche
  // deutlich, gilt die Kante, wenn sie eindeutig ist; sonst ist die Lage nicht eindeutig (keine Module).
  const outline: [number, number][] = [];
  for (const f of ownAll) for (const r of f.rings) for (let i = 0; i + 1 < r.length; i++) {
    const [x1, y1] = r[i], [x2, y2] = r[i + 1], len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 0.5));
    for (let k = 0; k < n; k++) outline.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
  }
  const edge = (dx: number, dy: number) => { let sum = 0, c = 0; for (const [x, y] of outline) { const v = sample(grad, x + dx, y + dy); if (Number.isFinite(v)) { sum += v; c++; } } return c ? sum / c : 0; };
  if (hoehe && hoehe >= IMAGE.edgeHeight && !ownAll.some((f) => f.stale)) {
    const R = maxShiftFor(hoehe), st = 0.5, pts: [number, number, number][] = [];
    let eb: [number, number] = [0, 0], ev = -1;
    for (let dy = -R; dy <= R + 1e-9; dy += st) for (let dx = -R; dx <= R + 1e-9; dx += st) {
      if (Math.hypot(dx, dy) > R) continue;
      const v = edge(dx, dy); pts.push([dx, dy, v]);
      if (v > ev) { ev = v; eb = [dx, dy]; }
    }
    for (let dy = -st; dy <= st + 1e-9; dy += 0.1) for (let dx = -st; dx <= st + 1e-9; dx += 0.1) { const v = edge(eb[0] + dx, eb[1] + dy); if (v > ev) { ev = v; eb = [eb[0] + dx, eb[1] + dy]; } }
    const fit = reg.uncertain ? [0, 0] : reg.shift;
    const eFit = edge(fit[0], fit[1]);
    const far = pts.filter(([dx, dy]) => Math.hypot(dx - eb[0], dy - eb[1]) > 3).reduce((m, q) => Math.max(m, q[2]), 0);
    if (Math.hypot(eb[0] - fit[0], eb[1] - fit[1]) > 1.5 && ev >= IMAGE.edgeWin * eFit) {
      const r2 = (v: number) => Math.round(v * 100) / 100;
      reg = far < IMAGE.edgeUnique * ev ? { shift: [r2(eb[0]), r2(eb[1])], gain: reg.gain, uncertain: false } : { shift: [0, 0], gain: reg.gain, uncertain: true };
    }
    if (typeof location !== 'undefined' && location.search.includes('roofdebug')) (window as any).__roofEdgeInfo = { eb, ev, eFit, far }; // QA
  }
  if (typeof location !== 'undefined' && location.search.includes('roofdebug')) { (window as any).__roofScore = score; (window as any).__roofEdge = edge; } // QA
  const shift = reg.shift;

  // Raster über alle eigenen Flächen
  const cell = IMAGE.cell, x0 = minX, y0 = minY;
  const w = Math.ceil((maxX - minX) / cell), h = Math.ceil((maxY - minY) / cell);
  const face = new Int16Array(w * h).fill(-1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
    for (let fi = 0; fi < own.length; fi++) if (inFace(x, y, own[fi].rings)) { face[j * w + i] = fi; break; }
  }
  const ke = Math.round(IMAGE.edgeIgnore / cell);
  const interior = (i: number, j: number, fi: number) => {
    for (let dj = -ke; dj <= ke; dj++) for (let di = -ke; di <= ke; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= w || jj >= h || face[jj * w + ii] !== fi) return false;
    }
    return true;
  };

  // Merkmale je Zelle (nur Flächeninneres) und Hinderniserkennung (rein rechnerisch, siehe detectObstacles)
  const inner = new Uint8Array(w * h);
  const FL = new Float32Array(w * h), FA = new Float32Array(w * h), FB = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i, fi = face[q];
    if (fi < 0 || !interior(i, j, fi)) continue;
    const x = x0 + (i + 0.5) * cell + shift[0], y = y0 + (j + 0.5) * cell + shift[1];
    FL[q] = sample(lum, x, y); FA[q] = sample(ca, x, y); FB[q] = sample(cb, x, y);
    if (Number.isFinite(FL[q])) inner[q] = 1;
  }
  // Hauptdach = grösste Fläche des Gebäudes; Flachdach-Nebenflächen können Terrassen sein
  const main = own.reduce((a, b) => (b.flaeche > a.flaeche ? b : a));
  const det = detectObstacles({ w, h, cell, face, inner, L: FL, A: FA, B: FB }, own.map((f) => ({ side: f.flat && f !== main })));
  const data = det.data;
  const stats: RoofMask['stats'] = {};
  const terraces: string[] = [], canopies: string[] = [];
  own.forEach((f, fi) => {
    const d = det.faces[fi];
    stats[f.id] = { share: d.share, reliable: d.reliable, median: d.median, spread: d.spread, looseShare: d.looseShare, level: d.level };
    if (f.flat && f !== main && d.looseShare > IMAGE.terrace) terraces.push(f.id);
    if (f !== main && f.flaeche < IMAGE.canopy.area && (d.median[0] ?? 0) > IMAGE.canopy.lum) canopies.push(f.id);
  });

  // Lage nicht eindeutig: Hindernisse aus dem Luftbild lägen am falschen Ort, darum keine abziehen (nur Dachdaten des Bundes)
  const blocked: Blocked = (x, y) => {
    if (reg.uncertain) return false;
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell);
    return i >= 0 && j >= 0 && i < w && j < h && data[j * w + i] === 1;
  };
  const g0 = lv95ToWgs84(cx, cy), g1 = lv95ToWgs84(cx + shift[0], cy + shift[1]);
  const geoShift: [number, number] = [g1[0] - g0[0], g1[1] - g0[1]];
  // Mitverschieben: eigene Flächen und angebaute Nachbarflächen (≤ 1 m), freistehende Nachbarn bleiben
  const near = new Set(ownAll.map((f) => f.id));
  for (const f of faces)
    if (!near.has(f.id) && f.rings.some((r) => r.some(([x, y]) => ownAll.some((o) => o.rings.some((or) =>
      or.some((p, i) => i > 0 && segDist(x, y, or[i - 1], p) <= IMAGE.attach))))))
      near.add(f.id);
  return { x0, y0, cell, w, h, data, near, face, faceIds: own.map((f) => f.id), blocked, stats, terraces, canopies, shift, geoShift, shiftGain: reg.gain, uncertain: reg.uncertain };
}

// ---------- Lageabgleich Luftbild ↔ Dachpolygone (rein rechnerisch, testbar) ----------

const segDist = (px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

type Pt = [number, number];

/** Stichproben im Innern jeder Fläche (mit Abstand zum Rand), gruppiert pro Fläche. */
export function sampleFaces(faces: Ring[][], x0: number, y0: number, x1: number, y1: number, cell = IMAGE.cell): Pt[][] {
  const w = Math.ceil((x1 - x0) / cell), h = Math.ceil((y1 - y0) / cell);
  const id = new Int16Array(w * h).fill(-1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
    for (let k = 0; k < faces.length; k++) if (inFace(x, y, faces[k])) { id[j * w + i] = k; break; }
  }
  const r = Math.max(1, Math.round(IMAGE.sampleInset / cell));
  const groups: Pt[][] = faces.map(() => []);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const k = id[j * w + i];
    if (k < 0) continue;
    let core = true;
    for (let b = -r; b <= r && core; b++) for (let a = -r; a <= r; a++)
      if (id[(j + b) * w + i + a] !== k) { core = false; break; }
    if (core) groups[k].push([x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell]);
  }
  const kept = groups.filter((g) => g.length >= 16);
  const total = kept.reduce((s, g) => s + g.length, 0);
  const step = Math.max(1, Math.ceil(total / IMAGE.samples));
  return kept.map((g) => g.filter((_, n) => n % step === 0));
}

/** Stichproben knapp ausserhalb des Gebäudeumrisses, eine Gruppe pro Umrisskante (Grate zwischen eigenen Flächen zählen nicht). */
export function ringSamples(faces: Ring[][], insideOwn: (x: number, y: number) => boolean, step = IMAGE.cell): Pt[][] {
  const out: Pt[][] = [];
  for (const rings of faces) for (const ring of rings) for (let n = 1; n < ring.length; n++) {
    const [ax, ay] = ring[n - 1], [bx, by] = ring[n], len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    const nx = (by - ay) / len, ny = -(bx - ax) / len, pts: Pt[] = [];
    for (let t = step / 2; t < len; t += step) {
      const x = ax + ((bx - ax) * t) / len, y = ay + ((by - ay) * t) / len;
      const left = insideOwn(x + nx * 0.3, y + ny * 0.3);
      if (left === insideOwn(x - nx * 0.3, y - ny * 0.3)) continue; // innere Kante zwischen zwei eigenen Flächen
      const dir = left ? -1 : 1;
      for (const d of IMAGE.ringOffsets) {
        const px = x + nx * dir * d, py = y + ny * dir * d;
        if (!insideOwn(px, py)) pts.push([px, py]);
      }
    }
    if (pts.length >= 8) out.push(pts);
  }
  return out;
}

/**
 * Bewertung (kleiner = besser): Anteil der nicht erklärten Farbstreuung über alle Gruppen (Flächen + Aussenstreifen),
 * mal Wurzel der mittleren Streuung innerhalb der Dachflächen. sample(x, y) liefert [Helligkeit, Rot-Grün, Gelb-Blau].
 */
export function fitScore(groups: Pt[][], faceGroups: number, sample: (x: number, y: number) => number[]) {
  let within = 0, faceStd = 0, n = 0, nFace = 0;
  const sum = [0, 0, 0], sq = [0, 0, 0];
  groups.forEach((g, gi) => {
    const s = [0, 0, 0], s2 = [0, 0, 0];
    let m = 0;
    for (const [x, y] of g) {
      const v = sample(x, y);
      if (!(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]))) continue;
      for (let c = 0; c < 3; c++) { s[c] += v[c]; s2[c] += v[c] * v[c]; }
      m++;
    }
    if (m < 4) return;
    let std = 0;
    for (let c = 0; c < 3; c++) {
      const ss = s2[c] - (s[c] * s[c]) / m;
      within += ss; sum[c] += s[c]; sq[c] += s2[c];
      std += Math.sqrt(Math.max(0, ss / m));
    }
    n += m;
    if (gi < faceGroups && m >= 8) { faceStd += (std / 3) * m; nFace += m; }
  });
  if (!n || !nFace) return Infinity;
  let total = 0;
  for (let c = 0; c < 3; c++) total += sq[c] - (sum[c] * sum[c]) / n;
  return total > 0 ? (within / total) * Math.sqrt(faceStd / nFace) : Infinity;
}

/** Suche: grob im Raster 0,4 m über ± 4 m, dann fein 0,1 m um das Beste. Ohne mindestens 3 % Verbesserung bleibt es bei 0. */
// Obergrenze der Verschiebung aus der Gebäudehöhe (Prüfung 29.12.2026): SWISSIMAGE kippt ein Dach um höchstens etwa
// Höhe × tan(Blickwinkel) zur Seite; bei rund 17° am Bildrand sind das 0,3 × Höhe. Ein 5 m hohes Haus kann also nicht 4 m daneben liegen.
export const maxShiftFor = (hoehe?: number) => (hoehe && hoehe > 0 ? Math.max(0.8, Math.min(hoehe >= IMAGE.edgeHeight ? IMAGE.shiftRangeMax : IMAGE.shiftRangeKnown, 0.3 * hoehe + 0.5)) : IMAGE.shiftRange);
export function searchShift(score: (dx: number, dy: number) => number, range: number = IMAGE.shiftRange) {
  const base = score(0, 0);
  let best: [number, number] = [0, 0], bestVal = base;
  const coarse: [number, number, number][] = [];
  // grosse Suchbereiche (Hochhäuser): gröberes Raster, Strafe je Meter im Verhältnis zum Bereich (sonst gewinnt immer «nah»)
  const step0 = Math.max(IMAGE.shiftCoarse, range / 25);
  const pen = IMAGE.shiftPenalty * Math.min(1, IMAGE.shiftRange / range);
  const scan = (r: number, step: number, cx: number, cy: number) => {
    const k = Math.round(r / step);
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
      const dx = cx + i * step, dy = cy + j * step;
      if (Math.hypot(dx, dy) > range + 1e-9 || Math.hypot(dx - cx, dy - cy) > r + 1e-9) continue;
      const v = score(dx, dy) * (1 + pen * Math.hypot(dx, dy));
      coarse.push([dx, dy, v]);
      if (v < bestVal) { bestVal = v; best = [dx, dy]; }
    }
  };
  scan(range, step0, 0, 0);
  const coarseBest = bestVal;
  if (step0 > IMAGE.shiftCoarse) scan(step0, IMAGE.shiftCoarse, best[0], best[1]);
  scan(IMAGE.shiftCoarse, IMAGE.shiftStep, best[0], best[1]);
  const gain = base / score(best[0], best[1]);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  // Zweideutig: eine deutlich andere Lage (über 1,5 m entfernt) passt fast gleich gut, z. B. lauter gleiche Ziegel in einer Altstadtzeile
  const alt = coarse.filter(([dx, dy]) => Math.hypot(dx - best[0], dy - best[1]) > 1.5).reduce((m, c) => Math.min(m, c[2]), Infinity);
  const ambiguous = Number.isFinite(alt) && alt <= coarseBest * IMAGE.ambiguity && Math.hypot(best[0], best[1]) > 1;
  if (!Number.isFinite(gain) || gain < IMAGE.shiftGain) return { shift: [0, 0] as [number, number], gain: Number.isFinite(gain) ? gain : 1, uncertain: false };
  // Bestes Ergebnis am Rand des erlaubten Bereichs: das Optimum liegt wohl ausserhalb, also unzuverlässig
  const amRand = Math.hypot(best[0], best[1]) >= range - step0 / 2;
  if (ambiguous || amRand) return { shift: [0, 0] as [number, number], gain, uncertain: true };
  return { shift: [r2(best[0]), r2(best[1])] as [number, number], gain, uncertain: false };
}

export interface ObstacleGrid {
  w: number; h: number; cell: number;
  face: Int16Array; // Flächenindex je Zelle, -1 = keine
  inner: Uint8Array; // 1 = Flächeninneres mit gültigen Merkmalen
  L: Float32Array; A: Float32Array; B: Float32Array; // Helligkeit, Rot-Grün, Gelb-Blau (0–255)
}
export interface ObstacleFace { share: number; looseShare: number; reliable: boolean; median: number[]; spread: number[]; level: number }

/**
 * Hindernisse in einem Merkmalsraster finden (rein rechnerisch, testbar).
 * Nur kompakte, starke Ausreisser (0,2–25 m²) zählen: Kamine, Dachfenster, Lüftungen, Aufbauten, Gauben, Luken, Panels.
 * Grosse, unregelmässige Bereiche mit ähnlicher Farbe (Kies, Begrünung, Moos, Flicken, Nässe, Licht/Schatten-Verläufe)
 * zählen nicht; dunkle Flecken (Schlagschatten) nur, wenn klein oder direkt neben einem erkannten Objekt.
 * Mehr als 20 % auf einer Fläche → Schwelle schrittweise anheben (ausser bei Flachdach-Nebenflächen/Terrassen).
 */
export function detectObstacles(g: ObstacleGrid, faces: { side: boolean }[]): { data: Uint8Array; faces: ObstacleFace[] } {
  const { w, h, cell, face, inner, L, A, B } = g;
  const data = new Uint8Array(w * h);
  const out: ObstacleFace[] = [];
  const S = IMAGE.strong, Lo = IMAGE.loose, Bl = IMAGE.blob, cellArea = cell * cell;
  for (let fi = 0; fi < faces.length; fi++) {
    const cells: number[] = [];
    for (let q = 0; q < w * h; q++) if (face[q] === fi && inner[q]) cells.push(q);
    if (cells.length < 16) { out.push({ share: 0, looseShare: 0, reliable: false, median: [], spread: [], level: 0 }); continue; }
    const F = [L, A, B].map((arr) => Float32Array.from(cells, (q) => arr[q]));
    const med = F.map(median), dev = F.map((a, k) => mad(a, med[k]));
    const sL = Math.max(5, dev[0]), sC = Math.max(4, Math.hypot(dev[1], dev[2]));
    const dL = (q: number) => L[q] - med[0], dC = (q: number) => Math.hypot(A[q] - med[1], B[q] - med[2]);
    // Geglättete Merkmale (3 × 3 Zellen derselben Fläche): Ziegel-/Kieskorn mittelt sich weg, ein Dachfenster bleibt
    const SL = new Float32Array(w * h), SA = new Float32Array(w * h), SB = new Float32Array(w * h);
    for (const q of cells) {
      const i = q % w, j = (q - i) / w;
      let n = 0, l = 0, a = 0, b = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj, r = jj * w + ii;
        if (ii < 0 || jj < 0 || ii >= w || jj >= h || face[r] !== fi || !inner[r]) continue;
        n++; l += L[r]; a += A[r]; b += B[r];
      }
      SL[q] = l / n; SA[q] = a / n; SB[q] = b / n;
    }
    const G = [SL, SA, SB].map((arr) => Float32Array.from(cells, (q) => arr[q]));
    const gm = G.map(median), gd = G.map((a, k) => mad(a, gm[k]));
    const sL2 = Math.max(3, gd[0]), sC2 = Math.max(2.5, Math.hypot(gd[1], gd[2]));
    // Unruhe der Fläche (Terrassen-Erkennung): lockere Schwelle, ohne Grössenfilter
    let loose = 0;
    for (const q of cells) if ((Math.abs(dL(q)) > Lo.lum && Math.abs(dL(q)) / sL > Lo.z) || (dC(q) > Lo.colour && dC(q) / sC > Lo.z)) loose++;

    let kept: number[] = [], level = 1;
    for (let it = 0; it < 8; it++, level *= 1.3) {
      const thL = Math.max(S.lum, S.z * sL) * level, thC = Math.max(S.colour, S.z * sC) * level;
      const M = IMAGE.medium, tmL = Math.max(M.lum, M.z * sL2) * level, tmC = Math.max(M.colour, M.z * sC2) * level;
      const cand = new Uint8Array(w * h), dark = new Uint8Array(w * h), strong = new Uint8Array(w * h);
      for (const q of cells) {
        const l = dL(q), c = dC(q);
        const sl = SL[q] - gm[0], sc = Math.hypot(SA[q] - gm[1], SB[q] - gm[2]);
        if (Math.abs(l) > thL || c > thC) { strong[q] = 1; cand[q] = 1; if (l < 0 && c <= thC) dark[q] = 1; }
        else if (Math.abs(sl) > tmL || sc > tmC) { cand[q] = 1; if (sl < 0 && sc <= tmC) dark[q] = 1; }
      }
      // Zusammenhängende Gruppen bewerten
      const seen = new Uint8Array(w * h);
      const objects: number[][] = [], darks: number[][] = [];
      for (const start of cells) {
        if (!cand[start] || seen[start]) continue;
        const comp = [start];
        seen[start] = 1;
        let core = false, nDark = 0, nStrong = 0, i0 = w, i1 = 0, j0 = h, j1 = 0;
        for (let c = 0; c < comp.length; c++) {
          const q = comp[c], i = q % w, j = (q - i) / w;
          i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
          if (dark[q]) nDark++;
          if (strong[q]) nStrong++;
          if (i + 1 < w && j + 1 < h && cand[q + 1] && cand[q + w] && cand[q + w + 1]) core = true;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj, r = jj * w + ii;
            if (ii >= 0 && jj >= 0 && ii < w && jj < h && cand[r] && !seen[r]) { seen[r] = 1; comp.push(r); }
          }
        }
        const area = comp.length * cellArea, fill = comp.length / ((i1 - i0 + 1) * (j1 - j0 + 1));
        if (!core) continue;
        if (nStrong >= comp.length * 0.3) { if (area < Bl.min || area > Bl.max || fill < Bl.fill) continue; }
        else if (area < M.min || area > M.max || fill < M.fill) continue; // nur schwacher Kontrast: kleines Rechteck
        (nDark > comp.length * 0.7 ? darks : objects).push(comp);
      }
      // dunkle Gruppen: klein (Dachfenster, Lüfter) oder Schatten direkt neben einem Objekt
      const near = new Uint8Array(w * h);
      for (const comp of objects) for (const q of comp) {
        const i = q % w, j = (q - i) / w;
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
          const ii = i + di, jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii < w && jj < h) near[jj * w + ii] = 1;
        }
      }
      kept = objects.flat();
      for (const comp of darks) if (comp.length * cellArea <= IMAGE.darkAlone || comp.some((q) => near[q])) kept.push(...comp);
      if (faces[fi].side || kept.length <= cells.length * IMAGE.maxShare) break;
    }
    const reliable = faces[fi].side || kept.length <= cells.length * IMAGE.maxShare;
    if (reliable) for (const q of kept) data[q] = 1; // sonst nicht eindeutig → Fläche ohne Maske
    out.push({
      share: reliable ? kept.length / cells.length : 0, looseShare: loose / cells.length, reliable,
      median: med.map(Math.round), spread: dev.map(Math.round), level: Math.round(level * 100) / 100,
    });
  }
  // Lücken bis 1 m innerhalb einer Fläche schliessen (Rahmen eines Dachfensters, Teile eines Aufbaus)
  const r = IMAGE.close;
  const pre = (m: Uint8Array) => {
    const P = new Int32Array((w + 1) * (h + 1));
    for (let j = 0; j < h; j++) { let row = 0; for (let i = 0; i < w; i++) { row += m[j * w + i]; P[(j + 1) * (w + 1) + i + 1] = P[j * (w + 1) + i + 1] + row; } }
    return (a0: number, b0: number, a1: number, b1: number) => P[b1 * (w + 1) + a1] - P[b0 * (w + 1) + a1] - P[b1 * (w + 1) + a0] + P[b0 * (w + 1) + a0];
  };
  const s1 = pre(data), dil = new Uint8Array(w * h);
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) dil[j * w + i] = s1(i - r, j - r, i + r + 1, j + r + 1) > 0 ? 1 : 0;
  const s2 = pre(dil), n = (2 * r + 1) ** 2;
  const closed = data.slice();
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) {
    const q = j * w + i;
    if (!data[q] && face[q] >= 0 && out[face[q]]?.reliable && s2(i - r, j - r, i + r + 1, j + r + 1) === n) closed[q] = 1;
  }
  return { data: closed, faces: out };
}

/** Hinderniszellen als WGS84-Rechtecke für die Karte (Zeilenläufe zusammengefasst), optional nur bestimmte Flächen. */
export function maskRects(m: RoofMask, only?: Set<string>): [number, number][][] {
  const out: [number, number][][] = [];
  const ok = (q: number) => m.data[q] === 1 && m.face[q] >= 0 && (!only || only.has(m.faceIds[m.face[q]]));
  for (let j = 0; j < m.h; j++) {
    for (let i = 0; i < m.w; ) {
      if (!ok(j * m.w + i)) { i++; continue; }
      let e = i;
      while (e < m.w && ok(j * m.w + e)) e++;
      const xa = m.x0 + i * m.cell, xb = m.x0 + e * m.cell, ya = m.y0 + j * m.cell, yb = ya + m.cell;
      out.push([[xa, ya], [xb, ya], [xb, yb], [xa, yb], [xa, ya]].map(([x, y]) => {
        const [la, ln] = lv95ToWgs84(x, y);
        return [la + m.geoShift[0], ln + m.geoShift[1]] as [number, number];
      }));
      i = e;
    }
  }
  return out;
}

export type RoofScan = { status: 'idle' | 'loading' | 'ok' | 'failed'; mask: RoofMask | null };

/** Luftbild-Auswertung zur Dachanalyse; null-Flächen = nichts tun. */
export function useRoofScan(faces: RoofFace[] | null | undefined): RoofScan {
  const [scan, setScan] = useState<RoofScan>({ status: 'idle', mask: null });
  useEffect(() => {
    // ?roofnomask: QA-Vergleich ohne Luftbild
    if (!faces || !faces.some((f) => f.ownBuilding) || location.search.includes('roofnomask')) { setScan({ status: 'idle', mask: null }); return; }
    let off = false;
    setScan({ status: 'loading', mask: null });
    analyseRoofImage(faces)
      .then((mask) => {
        if (off) return;
        setScan(mask ? { status: 'ok', mask } : { status: 'failed', mask: null });
        if (location.search.includes('roofdebug')) (window as any).__roofMask = mask; // QA
      })
      .catch(() => { if (!off) setScan({ status: 'failed', mask: null }); });
    return () => { off = true; };
  }, [faces]);
  return scan;
}
