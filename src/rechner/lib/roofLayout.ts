// Modulbelegung für Flach- und Schrägdächer auf Basis der Dachflächen-Geometrie (sonnendach.ch).
// Flachdach: gewählte Teilflächen derselben Ebene (gleicher Gebäudeteil) als ein Dach, Randabstand 1 m zur Attika,
// 0,5 m an Stufen zwischen Ebenen, Ost-West-Reihen mit Wartungsgängen.
// Schrägdach: pro Dachebene (angrenzende Flächen gleicher Neigung und Ausrichtung zusammengefasst) Module parallel
// zur Traufe, im Grundriss um die Dachneigung verkürzt.
// Optional: Hindernismaske aus dem Luftbild (roofImage.ts) – Module halten dann einen Sicherheitsabstand zu
// Kaminen, Dachfenstern, Lüftungen, Aufbauten usw. Ohne Maske: Hindernisse nur pauschal (LAYOUT.obstacleReserve).

import { lv95ToWgs84, type RoofFace } from './roof';

type Ring = [number, number][];
type Rect = [number, number][]; // WGS84-Rechteck für die Karte

/** Hindernis an einem LV95-Punkt? (true = dort kein Modul) */
export type Blocked = (x: number, y: number) => boolean;

export const LAYOUT = {
  // Richtwert (Chris 15.12.): unsere Aiko-Module, Neostar 3S+54 (AIKO-A485-MCE54Db), 1762 × 1134 × 30 mm, 485 W
  module: { long: 1.762, short: 1.134, wp: 485, name: 'Aiko Neostar 485 W' },
  tilt: 10, // Grad, Ost-West-Aufständerung auf Flachdächern
  edge: 1.0, // m Abstand zur Attika / Dachkante (Flachdach)
  innerEdge: 0.5, // m Abstand an Stufen zwischen zwei Dachebenen (Flachdach)
  pitchedEdge: 0.3, // m Randabstand auf Schrägdächern
  minModulesPerFace: 2,
  aufbauHoehe: 0.3, // m – andere Dachfläche gilt als Aufbau (Lukarne), wenn sie an dieser Stelle so viel höher liegt // Prüfung 30.12.2026: keine Einzelmodule auf einer Fläche
  obstacleMargin: 0.2, // m Abstand um erkannte Hindernisse (EnergieSchweiz, «Photovoltaik Potenzial auf Dachflächen in der Schweiz», 5.7.2022, Kap. 2.4, Tab. 2)
  aisleEvery: 4, // Flachdach: nach so vielen Doppelreihen ein Wartungsgang
  aisle: 0.6, // m
  gap: 0.02, // m zwischen Modulen
  cell: 0.25, // m Rasterauflösung
  closeGaps: 1, // Zellen: Fugen bis 2 × 0,25 m zwischen Teilflächen derselben Ebene schliessen
  eastWestFactor: 1, // Prüfung 30.12.2026: kein Abzug ohne Beleg; sonnendach rechnet Flachdächer auf der Dachgeometrie mit PR 0,80
  obstacleReserve: 0.8, // ohne Luftbild: 20 % weniger Module für Hindernisse und Vorschriften
  obstacleReserveMasked: 0.9, // mit Luftbild-Hindernissen: nur noch 10 % für Unerkanntes (Statik, Vorschriften)
  planeTolerance: { azimuth: 12, tilt: 5, touch: 0.6 }, // Schrägdach: Flächen gelten als eine Dachebene
  maxCells: 400_000, // Schutz vor sehr grossen Hallen (Raster wird dann gröber)
};

export const KWP_PER_MODULE = LAYOUT.module.wp / 1000;

function pointInRing(px: number, py: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Punkt in einer Fläche mit Löchern (gerade/ungerade über alle Ringe der Fläche). */
const inPart = (px: number, py: number, rings: Ring[]) => rings.reduce((n, r) => n + (pointInRing(px, py, r) ? 1 : 0), 0) % 2 === 1;

/** Richtung der längsten Kante – daran richten wir die Flachdach-Reihen aus. */
function longestEdgeAngle(rings: Ring[]) {
  let best = 0, ang = 0;
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
    const dx = r[i + 1][0] - r[i][0], dy = r[i + 1][1] - r[i][1], len = Math.hypot(dx, dy);
    if (len > best) { best = len; ang = Math.atan2(dy, dx); }
  }
  return ang;
}

/** 2D-Präfixsumme für schnelle Rechteck-Abfragen auf dem Raster. */
function prefix(mask: Uint8Array, w: number, h: number) {
  const P = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += mask[y * w + x];
      P[(y + 1) * (w + 1) + (x + 1)] = P[y * (w + 1) + (x + 1)] + row;
    }
  }
  return (x0: number, y0: number, x1: number, y1: number) => { // Summe über [x0,x1) × [y0,y1), ausserhalb = 0
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
    if (x1 <= x0 || y1 <= y0) return 0;
    return P[y1 * (w + 1) + x1] - P[y0 * (w + 1) + x1] - P[y1 * (w + 1) + x0] + P[y0 * (w + 1) + x0];
  };
}

/** Morphologisches Schliessen (Dilatation, dann Erosion) mit Quadrat ±r – schliesst schmale Fugen. */
function closeMask(m: Uint8Array, w: number, h: number, r: number) {
  if (r <= 0) return m;
  const s1 = prefix(m, w, h), dil = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dil[j * w + i] = s1(i - r, j - r, i + r + 1, j + r + 1) > 0 ? 1 : 0;
  const s2 = prefix(dil, w, h), out = new Uint8Array(w * h), n = (2 * r + 1) ** 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = s2(i - r, j - r, i + r + 1, j + r + 1) === n ? 1 : 0;
  // nie Zellen wegnehmen, die vorher Dach waren
  for (let k = 0; k < out.length; k++) out[k] |= m[k];
  return out;
}

/** Teilfläche für die Belegung: Ringe einer Dachfläche (mit Löchern), group = Dachebene. */
export interface LayoutPart { rings: Ring[]; group?: number }
interface Unit { len: number; depth: number; split: number } // Masse im Grundriss, split = Module pro Einheit (quer)
interface GridResult { modules: Rect[]; count: number; usableArea: number; blockedArea: number }
interface GridOpts { aisle?: { every: number; width: number }; blocked?: Blocked; margin?: number; innerEdge?: number }

/**
 * Setzt Moduleinheiten in einem um `angle` gedrehten Raster auf die Fläche (Vereinigung aller Teilflächen).
 * Reihen laufen entlang u (Achse der Winkelrichtung), Tiefe entlang v.
 * Randabstand `edge` zum Aussenrand der Vereinigung, `innerEdge` an Grenzen zwischen verschiedenen Gruppen (Ebenen),
 * `margin` um Zellen, die `blocked` als Hindernis meldet.
 */
function gridLayout(parts: LayoutPart[], angle: number, edge: number, units: Unit[], opts: GridOpts = {}): GridResult {
  const empty = { modules: [], count: 0, usableArea: 0, blockedArea: 0 };
  const first = parts.find((p) => p.rings.length && p.rings[0].length);
  if (!first) return empty;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const [ox, oy] = first.rings[0][0];
  const toUV = ([x, y]: [number, number]): [number, number] => [(x - ox) * cos + (y - oy) * sin, -(x - ox) * sin + (y - oy) * cos];
  const toXY = (u: number, v: number): [number, number] => [ox + u * cos - v * sin, oy + u * sin + v * cos];
  const uvParts = parts.map((p) => ({ rings: p.rings.map((r) => r.map(toUV)), group: p.group ?? 0 }));

  let umin = Infinity, vmin = Infinity, umax = -Infinity, vmax = -Infinity;
  for (const p of uvParts) for (const r of p.rings) for (const [u, v] of r) { umin = Math.min(umin, u); vmin = Math.min(vmin, v); umax = Math.max(umax, u); vmax = Math.max(vmax, v); }
  let cell = LAYOUT.cell;
  while (((umax - umin) / cell) * ((vmax - vmin) / cell) > LAYOUT.maxCells) cell *= 1.5;
  const pad = 2; // Rand, damit Schliessen/Erosion am Rasterrand korrekt arbeiten
  umin -= pad * cell; vmin -= pad * cell;
  const w = Math.ceil((umax - umin) / cell) + 1 + pad, h = Math.ceil((vmax - vmin) / cell) + 1 + pad;

  // 1. Fläche rastern, je Ebene eine Maske; schmale Fugen zwischen Teilflächen derselben Ebene schliessen
  const groups = [...new Set(uvParts.map((p) => p.group))];
  const gMasks = groups.map((g) => {
    const m = new Uint8Array(w * h);
    const mine = uvParts.filter((p) => p.group === g);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = umin + (i + 0.5) * cell, v = vmin + (j + 0.5) * cell;
      if (mine.some((p) => inPart(u, v, p.rings))) m[j * w + i] = 1;
    }
    return closeMask(m, w, h, LAYOUT.closeGaps);
  });
  const inside = new Uint8Array(w * h);
  const cellGroup = new Int16Array(w * h).fill(-1);
  for (let gi = 0; gi < groups.length; gi++) {
    const m = gMasks[gi];
    for (let k = 0; k < m.length; k++) if (m[k] && cellGroup[k] < 0) { inside[k] = 1; cellGroup[k] = gi; }
  }
  // Fugen zwischen Ebenen gehören zu keiner Ebene → eine Zelle ist Dach, wenn sie in irgendeiner Ebene liegt
  // 2. Hindernisse aus dem Luftbild (Zellmittelpunkt in LV95 prüfen)
  const blocked = new Uint8Array(w * h);
  let blockedCells = 0;
  if (opts.blocked) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!inside[j * w + i]) continue;
      const [x, y] = toXY(umin + (i + 0.5) * cell, vmin + (j + 0.5) * cell);
      if (opts.blocked(x, y)) { blocked[j * w + i] = 1; blockedCells++; }
    }
  }
  // 3. Nutzbare Zellen: Umgebung ± edge ganz auf dem Dach, ± innerEdge in derselben Ebene, ± margin hindernisfrei
  const k = Math.max(0, Math.round(edge / cell));
  const ki = Math.min(k, Math.max(0, Math.round((opts.innerEdge ?? LAYOUT.innerEdge) / cell)));
  const kb = Math.max(0, Math.ceil((opts.margin ?? LAYOUT.obstacleMargin) / cell));
  const sumIn = prefix(inside, w, h);
  const sumG = groups.length > 1 ? gMasks.map((m, gi) => {
    const own = new Uint8Array(w * h);
    for (let q = 0; q < own.length; q++) own[q] = cellGroup[q] === gi ? 1 : 0;
    return prefix(own, w, h);
  }) : null;
  const sumB = blockedCells ? prefix(blocked, w, h) : null;
  const usable = new Uint8Array(w * h);
  let usableCells = 0;
  const n = (2 * k + 1) ** 2, ni = (2 * ki + 1) ** 2;
  for (let j = k; j < h - k; j++) for (let i = k; i < w - k; i++) {
    const q = j * w + i;
    if (!inside[q] || sumIn(i - k, j - k, i + k + 1, j + k + 1) !== n) continue;
    if (sumG && (cellGroup[q] < 0 || sumG[cellGroup[q]](i - ki, j - ki, i + ki + 1, j + ki + 1) !== ni)) continue;
    if (sumB && sumB(i - kb, j - kb, i + kb + 1, j + kb + 1) > 0) continue;
    usable[q] = 1; usableCells++;
  }

  // 4. Module auf einem streng regelmässigen Gitter: ein gemeinsamer Ursprung und eine feste Teilung pro Fläche
  //    (Ost-West-Doppelreihen mit Wartungsgang alle n Reihen). Das Raster entscheidet nur, WELCHE Gitterplätze frei sind;
  //    die Modulecken werden analytisch berechnet (Ursprung + i · Teilung · u + j · Teilung · v), nie aus Rasterzellen.
  const aisle = opts.aisle;
  const sumUse = prefix(usable, w, h);
  type Slot = { l: number; d: number }; // Gitterplatz in Zellen-Einheiten (nicht gerundet)
  const place = (unit: Unit, alongU: boolean, l0: number, d0: number) => {
    const out: Slot[] = [];
    const L = alongU ? w : h, D = alongU ? h : w;
    const lenC = unit.len / cell, depC = unit.depth / cell, aisleC = aisle ? aisle.width / cell : 0;
    for (let row = 0, d = d0; d + depC <= D; row++) {
      for (let l = l0; l + lenC <= L; l += lenC) {
        const [i0, j0, i1, j1] = alongU
          ? [Math.floor(l), Math.floor(d), Math.ceil(l + lenC), Math.ceil(d + depC)]
          : [Math.floor(d), Math.floor(l), Math.ceil(d + depC), Math.ceil(l + lenC)];
        if (i1 <= w && j1 <= h && sumUse(i0, j0, i1, j1) === (i1 - i0) * (j1 - j0)) out.push({ l, d });
      }
      d += depC + (aisle && (row + 1) % aisle.every === 0 ? aisleC : 0);
    }
    return tidy(out, lenC);
  };
  // Saubere Felder wie in einem Fachplan (Prüfung 29.12.2026): keine einzelnen Module allein in einer Reihe.
  // Ein Modul ohne direkten Nachbarn links oder rechts in derselben Reihe fällt weg (nur wenn die Fläche mehr als ein Modul trägt).
  const tidy = (slots: Slot[], lenC: number) => {
    if (slots.length <= 1) return slots;
    const byRow = new Map<number, Slot[]>();
    for (const s of slots) { const k = Math.round(s.d * 1000); byRow.set(k, [...(byRow.get(k) ?? []), s]); }
    const keep: Slot[] = [];
    for (const row of byRow.values()) {
      row.sort((a, b) => a.l - b.l);
      for (let i = 0; i < row.length; i++) {
        const nb = (i > 0 && Math.abs(row[i].l - row[i - 1].l - lenC) < 1e-6) || (i < row.length - 1 && Math.abs(row[i + 1].l - row[i].l - lenC) < 1e-6);
        if (nb) keep.push(row[i]);
      }
    }
    if (!keep.length) return slots;
    // Felder mit mindestens drei Reihen: einzelne Reihen-Stücke ohne Nachbar oberhalb oder unterhalb fallen ebenfalls weg
    const rows = [...new Set(keep.map((s) => Math.round(s.d * 1000)))].sort((a, b) => a - b);
    if (rows.length < 3) return keep;
    const at = new Set(keep.map((s) => `${Math.round(s.d * 1000)}|${Math.round(s.l * 1000)}`));
    const ri = new Map(rows.map((r, i) => [r, i]));
    const keep2 = keep.filter((s) => {
      const i = ri.get(Math.round(s.d * 1000))!, l = Math.round(s.l * 1000);
      return (i > 0 && at.has(`${rows[i - 1]}|${l}`)) || (i < rows.length - 1 && at.has(`${rows[i + 1]}|${l}`));
    });
    return keep2.length ? keep2 : keep;
  };
  // Varianten: Format, Reihenrichtung und gemeinsamer Gitterursprung (je Fläche ein Ursprung, keine Versätze pro Reihe)
  let best: { unit: Unit; alongU: boolean; slots: Slot[] } = { unit: units[0], alongU: true, slots: [] };
  const offs = [0, 0.25, 0.5, 0.75];
  for (const unit of units) for (const alongU of [true, false]) for (const fl of offs) for (const fd of offs) {
    const slots = place(unit, alongU, (fl * unit.len) / cell, (fd * unit.depth) / cell);
    if (slots.length * unit.split > best.slots.length * best.unit.split) best = { unit, alongU, slots };
  }
  // Modulrechtecke analytisch (Modulmass ohne Fuge, Teilung = Modul + Fuge)
  const rects: [number, number, number, number][] = [];
  const { unit, alongU } = best, g2 = LAYOUT.gap / 2, part = unit.depth / unit.split;
  for (const { l, d } of best.slots) for (let m = 0; m < unit.split; m++) {
    const along0 = l * cell, across0 = d * cell + m * part;
    const [a0, a1] = [along0 + g2, along0 + unit.len - g2], [c0, c1] = [across0 + g2, across0 + part - g2];
    rects.push(alongU ? [umin + a0, vmin + c0, umin + a1, vmin + c1] : [umin + c0, vmin + a0, umin + c1, vmin + a1]);
  }
  return {
    modules: rects.map(([u0, v0, u1, v1]) => [toXY(u0, v0), toXY(u1, v0), toXY(u1, v1), toXY(u0, v1), toXY(u0, v0)].map(([x, y]) => lv95ToWgs84(x, y))),
    count: rects.length,
    usableArea: usableCells * cell * cell,
    blockedArea: blockedCells * cell * cell,
  };
}

const toParts = (input: Ring[] | LayoutPart[]): LayoutPart[] =>
  (input as any[]).map((p) => (Array.isArray(p) ? { rings: [p as Ring], group: 0 } : (p as LayoutPart)));

export interface FlatLayout {
  modules: Rect[];
  count: number; countLow: number;
  kwp: number; kwpLow: number;
  roofArea: number; usableArea: number; blockedArea: number;
}

export interface LayoutOpts { blocked?: Blocked; imageShift?: [number, number] }

/**
 * Flachdach: Ost-West-Doppelreihen (je ein Modul nach Osten und Westen) mit Wartungsgängen.
 * `input`: einfache Ringe (alle eine Ebene) oder Teilflächen mit Ebene (group) – an Ebenengrenzen 0,5 m Abstand.
 */
export function layoutFlat(input: Ring[] | LayoutPart[], roofArea: number, opts: LayoutOpts = {}): FlatLayout {
  const parts = toParts(input);
  // Ost-West: je Doppelreihe ein Modul nach Osten und eines nach Westen, über die lange Seite um 10° geneigt
  // → Grundriss je Modul cos(10°) · 1,762 × 1,134 m (keine Verkürzung der Breite)
  const proj = LAYOUT.module.long * Math.cos((LAYOUT.tilt * Math.PI) / 180);
  const unit = { len: LAYOUT.module.short + LAYOUT.gap, depth: 2 * proj + LAYOUT.gap, split: 2 };
  const ang = longestEdgeAngle(parts.flatMap((p) => p.rings));
  const run = (a: number) => gridLayout(parts, a, LAYOUT.edge, [unit], { aisle: { every: LAYOUT.aisleEvery, width: LAYOUT.aisle }, blocked: opts.blocked });
  let g = run(ang);
  if (opts.blocked) { const g2 = run(ang + Math.PI / 2); if (g2.count > g.count) g = g2; } // mit Hindernissen passt quer manchmal besser
  const reserve = opts.blocked ? LAYOUT.obstacleReserveMasked : LAYOUT.obstacleReserve;
  const countLow = Math.floor(g.count * reserve);
  return {
    modules: g.modules, count: g.count, countLow, kwp: g.count * KWP_PER_MODULE, kwpLow: countLow * KWP_PER_MODULE,
    roofArea, usableArea: g.usableArea, blockedArea: g.blockedArea,
  };
}

/** Schrägdach: Module dachparallel, Reihen parallel zur Traufe; Hoch- oder Querformat je nach mehr Modulen. */
export function layoutPitched(face: Pick<RoofFace, 'rings' | 'ausrichtung' | 'neigung'> & { parts?: LayoutPart[] }, opts: LayoutOpts = {}) {
  // sonnendach: Ausrichtung 0 = Süd, +90 = West, -90 = Ost. Traufe steht quer zur Fallrichtung.
  const angle = (-face.ausrichtung * Math.PI) / 180;
  const foreshort = Math.cos((face.neigung * Math.PI) / 180); // Grundriss-Verkürzung in Fallrichtung
  const { long, short } = LAYOUT.module, gap = LAYOUT.gap;
  const portrait = { len: short + gap, depth: long * foreshort + gap, split: 1 };
  const landscape = { len: long + gap, depth: short * foreshort + gap, split: 1 };
  const parts = face.parts ?? [{ rings: face.rings, group: 0 }];
  return gridLayout(parts, angle, LAYOUT.pitchedEdge, [portrait, landscape], { blocked: opts.blocked });
}

// ---------- Dachebenen ----------

function distPointSeg(px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]) {
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Berühren sich zwei Flächen (ein Eckpunkt liegt höchstens tol vom Rand der anderen entfernt)? */
export function touches(a: Ring[], b: Ring[], tol: number) {
  const near = (p: [number, number], rings: Ring[]) => rings.some((r) => r.some((q, i) => i > 0 && distPointSeg(p[0], p[1], r[i - 1], q) <= tol));
  return a.some((r) => r.some((p) => near(p, b))) || b.some((r) => r.some((p) => near(p, a)));
}

/** Schrägdach: angrenzende Flächen mit gleicher Neigung und Ausrichtung zu einer Dachebene zusammenfassen. */
export function pitchedPlanes<F extends Pick<RoofFace, 'rings' | 'ausrichtung' | 'neigung' | 'flaeche'>>(faces: F[]): F[][] {
  const T = LAYOUT.planeTolerance;
  const parent = faces.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) {
    const a = faces[i], b = faces[j];
    const dAz = Math.abs((((a.ausrichtung - b.ausrichtung) % 360) + 540) % 360 - 180);
    if (dAz > T.azimuth || Math.abs(a.neigung - b.neigung) > T.tilt) continue;
    if (touches(a.rings, b.rings, T.touch)) parent[find(i)] = find(j);
  }
  const out = new Map<number, F[]>();
  faces.forEach((f, i) => { const r = find(i); out.set(r, [...(out.get(r) ?? []), f]); });
  return [...out.values()];
}

// ---------- Gesamtauswertung für die gewählten Dachflächen ----------

export interface RoofSummary {
  count: number; flatCount: number; pitchedCount: number;
  roofArea: number; // m² Dachfläche laut Bund (gewählte Flächen)
  usableArea: number; // m² nutzbar nach Randabständen und Hindernissen
  blockedArea: number; // m² als Hindernis erkannt (Luftbild), 0 ohne Maske
  modules: number; modulesLow: number;
  kwp: number; kwpLow: number; // wahrscheinlich / konservativ
  kwh: number; kwhLow: number;
  yieldPerKwp: number;
  moduleRects: Rect[]; // alle Module für die Karte
  moduleGroups: number[]; // Anzahl Module je Fläche, in der Reihenfolge von moduleRects (ertragreichste zuerst)
  moduleFaces: string[]; // Flächen-ID je Gruppe in moduleGroups
  moduleYields: number[]; // kWh/kWp je Gruppe in moduleGroups
  perFace: Map<string, FaceStat>; // Module, kWp, kWh je gewählter Fläche (dieselben Module wie auf der Karte)
  layout: FlatLayout | null; // seit 29.12.2026 immer null (jede Fläche einzeln belegt)
  masked: boolean; // Hindernisse aus dem Luftbild berücksichtigt
  imageShift: [number, number]; // m – Lage des Dachs im Luftbild relativ zum Polygon (nur zum Zeichnen)
}

export function summarizeRoof(faces: RoofFace[], selected: Set<string>, opts: LayoutOpts = {}): RoofSummary {
  const sel = faces.filter((f) => selected.has(f.id));
  const flat = sel.filter((f) => f.flat), pitched = sel.filter((f) => !f.flat);

  // Jede Dachfläche einzeln belegen (Rechner-Prüfung 29.12.2026): so gehört jedes Modul zu genau einer Fläche,
  // und Kopfzeile, Flächenliste, Karte, kWp, Ertrag und Bericht zählen dieselben Module.
  // Flächen werden nicht mehr zusammengelegt, weil die Bundesdaten keine Höhe kennen: zwei Flächen mit gleicher
  // Neigung und Ausrichtung können auf verschiedenen Höhen liegen (Absatz, Gaube, Anbau).
  const R = opts.blocked ? LAYOUT.obstacleReserveMasked : LAYOUT.obstacleReserve;
  const groups: { id: string; kwh: number; spec: number; low: number; rects: Rect[] }[] = [];
  const perFace = new Map<string, FaceStat>();
  let modules = 0, modulesLow = 0, kwp = 0, kwpLow = 0, kwh = 0, kwhLow = 0, usable = 0, blocked = 0;
  for (const f of sel) {
    let rects: Rect[], n: number, nLow: number, specific: number;
    if (f.flat) {
      const l = layoutFlat([{ rings: f.rings, group: 0 }], f.flaeche, opts);
      rects = l.modules; n = l.count; nLow = l.countLow; specific = f.specific * LAYOUT.eastWestFactor;
      usable += l.usableArea; blocked += l.blockedArea;
    } else {
      const g = layoutPitched(f, opts);
      rects = g.modules; n = g.count; nLow = Math.floor(g.count * R); specific = f.specific;
      const slope = 1 / Math.cos((f.neigung * Math.PI) / 180); // geneigte Fläche statt Grundriss
      usable += g.usableArea * slope; blocked += g.blockedArea * slope;
    }
    // Lukarnen, Gauben und höhere Dachteile aus dem 3D-Modell aussparen
    const vorher = rects.length;
    rects = ohneAufbauten(f, rects, faces);
    if (rects.length < vorher) { const k = rects.length / (vorher || 1); n = rects.length; nLow = Math.min(n, Math.floor(nLow * k)); }
    const fk = n * KWP_PER_MODULE;
    perFace.set(f.id, { modules: n, kwp: fk, kwh: fk * specific });
    modules += n; modulesLow += nLow; kwp += fk; kwpLow += nLow * KWP_PER_MODULE;
    kwh += fk * specific; kwhLow += nLow * KWP_PER_MODULE * specific;
    groups.push({ id: f.id, kwh: fk * specific, spec: specific, low: nLow, rects });
  }
  // nach Jahresertrag der Fläche ordnen: bei einer kleineren Anlage liegen die geplanten Module (die ersten n)
  // zusammen auf der ertragreichsten Fläche
  groups.sort((a, b) => b.kwh - a.kwh);
  // Prüfung 30.12.2026: kein Modul über einem Modul einer anderen Fläche (z. B. Vordach unter dem Hauptdach) und keine
  // Einzelmodule. Die ertragreichere Fläche behält ihre Module, danach werden Zahlen und Ertrag neu gezählt.
  const kept: Rect[] = [];
  let ueberlagert = 0;
  for (const g of groups) {
    const before = g.rects.length;
    g.rects = g.rects.filter((r) => !kept.some((k) => rectsOverlap(r, k)));
    ueberlagert += before - g.rects.length;
    if (g.rects.length < LAYOUT.minModulesPerFace) g.rects = [];
    const lost = before - g.rects.length;
    if (lost) {
      const st = perFace.get(g.id)!;
      const sp = st.kwp ? st.kwh / st.kwp : 0;
      const n = g.rects.length, lowShare = st.modules ? (g.low / st.modules) : 0;
      const nLow = Math.min(n, Math.floor(n * lowShare));
      modules -= lost; kwp -= lost * KWP_PER_MODULE; kwh -= lost * KWP_PER_MODULE * sp;
      modulesLow += nLow - g.low; kwpLow += (nLow - g.low) * KWP_PER_MODULE; kwhLow += (nLow - g.low) * KWP_PER_MODULE * sp;
      perFace.set(g.id, { modules: n, kwp: n * KWP_PER_MODULE, kwh: n * KWP_PER_MODULE * sp });
      g.kwh = n * KWP_PER_MODULE * sp; g.low = nLow;
    }
    kept.push(...g.rects);
  }
  const rects: Rect[] = groups.flatMap((g) => g.rects);
  if (typeof location !== 'undefined' && location.search.includes('roofdebug')) { // QA: verbleibende Überlagerungen zwischen Flächen
    let o = 0; const gi = groups.flatMap((g, k) => g.rects.map(() => k));
    for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) if (gi[a] !== gi[b] && rectsOverlap(rects[a], rects[b])) o++;
    (globalThis as any).__overlap = { entfernt: ueberlagert, rest: o, groups: groups.map((g) => [g.id, g.rects.length]) };
  }

  return {
    count: sel.length, flatCount: flat.length, pitchedCount: pitched.length,
    roofArea: sel.reduce((s, f) => s + f.flaeche, 0),
    usableArea: usable,
    blockedArea: blocked,
    modules, modulesLow,
    kwp, kwpLow,
    kwh, kwhLow,
    yieldPerKwp: kwp ? kwh / kwp : 0,
    moduleRects: rects,
    moduleGroups: groups.map((g) => g.rects.length),
    moduleFaces: groups.map((g) => g.id),
    moduleYields: groups.map((g) => g.spec),
    perFace,
    layout: null,
    masked: !!opts.blocked,
    imageShift: opts.imageShift ?? [0, 0],
  };
}

// ---------- Werte je Dachfläche (für die Liste und die Vorauswahl) ----------

export interface FaceStat { modules: number; kwp: number; kwh: number }

/** Echte Modulbelegung einer einzelnen Fläche mit dem Aiko-Modulmass (gleiche Regeln wie die Gesamtbelegung). */
export function faceStat(f: RoofFace, opts: LayoutOpts = {}, others?: RoofFace[]): FaceStat {
  const l = f.flat ? layoutFlat([{ rings: f.rings, group: 0 }], f.flaeche, opts) : layoutPitched(f, opts);
  const n = others ? ohneAufbauten(f, l.modules, others).length : l.count;
  const kwp = n * KWP_PER_MODULE;
  return { modules: n, kwp, kwh: kwp * f.specific * (f.flat ? LAYOUT.eastWestFactor : 1) };
}

/** Werte für alle eigenen Flächen (Nachbarn nur, wenn gewählt). */
export function faceStats(faces: RoofFace[], selected: Set<string>, opts: LayoutOpts = {}) {
  const out = new Map<string, FaceStat>();
  for (const f of faces) if (f.ownBuilding || selected.has(f.id)) out.set(f.id, faceStat(f, opts, faces));
  return out;
}

/** Zahlen je eigene Fläche, einzige Quelle für Liste UND Hinweis auf der Karte (Prüfung 30.12.2026, Winterthur):
 *  gewählte Flächen = Module der Karte (perFace), übrige = einzeln belegt mit denselben Luftbild-Hindernissen. */
export function faceZahlen(faces: RoofFace[], selected: Set<string>, opts: LayoutOpts = {}, perFace?: Map<string, FaceStat>) {
  const own = faces.filter((f) => f.ownBuilding && f.flaeche >= 4);
  const stats = faceStats(own, selected, opts);
  const out = new Map<string, FaceStat>();
  for (const f of own) {
    const s = (selected.has(f.id) ? perFace?.get(f.id) : undefined) ?? stats.get(f.id);
    if (s) out.set(f.id, s);
  }
  return out;
}

// ---------- Geplante Anlage (Auslegung nach Verbrauch) ----------

/** Ganze Module für eine kleinere Anlage: dieselbe Reihenfolge wie planModules (ertragreichste Fläche zuerst);
 *  kWp und Ertrag kommen von den wirklich belegten Flächen (Prüfung 30.12.2026). */
export function planRoof(sum: Pick<RoofSummary, 'moduleGroups' | 'moduleYields'>, n: number) {
  let left = Math.max(0, Math.round(n)), modules = 0, kwh = 0;
  sum.moduleGroups.forEach((size, i) => {
    const t = Math.min(size, left); left -= t; modules += t;
    kwh += t * KWP_PER_MODULE * (sum.moduleYields[i] ?? 0);
  });
  const kwp = modules * KWP_PER_MODULE;
  return { modules, kwp, kwh, yieldPerKwp: kwp ? kwh / kwp : 0 };
}

/** Überlappen zwei Modul-Rechtecke (WGS84, konvex) im Grundriss? Trennachsen-Test in Metern, 5 cm Toleranz. */
const geoCache = new WeakMap<Rect, { P: [number, number][]; b: number[] }>();
function geo(r: Rect) {
  let g = geoCache.get(r);
  if (!g) {
    const kx = 111320 * Math.cos((r[0][0] * Math.PI) / 180), ky = 110540;
    const P = r.map(([la, ln]) => [ln * kx, la * ky] as [number, number]);
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    g = { P, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    geoCache.set(r, g);
  }
  return g;
}
export function rectsOverlap(a: Rect, b: Rect): boolean {
  const ga = geo(a), gb = geo(b), T = 0.05;
  if (ga.b[2] - T <= gb.b[0] || gb.b[2] - T <= ga.b[0] || ga.b[3] - T <= gb.b[1] || gb.b[3] - T <= ga.b[1]) return false;
  const A = ga.P, B = gb.P;
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length];
    const nx = y1 - y2, ny = x2 - x1, len = Math.hypot(nx, ny);
    if (len < 1e-6) continue; // geschlossene Ringe: letzter Punkt = erster Punkt
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const [x, y] of A) { const v = (x * nx + y * ny) / len; amin = Math.min(amin, v); amax = Math.max(amax, v); }
    for (const [x, y] of B) { const v = (x * nx + y * ny) / len; bmin = Math.min(bmin, v); bmax = Math.max(bmax, v); }
    if (amax - T <= bmin || bmax - T <= amin) return false;
  }
  return true;
}

// ---------- Aufbauten aus dem 3D-Modell (Lukarnen, Gauben, Vordächer) ----------

/** Höhe der Dachebene einer 3D-Fläche an einem Punkt (lokal in Metern, WGS84-Eingabe). Nur Flächen mit z (3D-Modell). */
function dachEbene(f: RoofFace) {
  if (f.z == null || !f.latlngs?.length) return null;
  const ring = f.latlngs[0];
  const lat0 = ring[0][0], kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  const P = ring.map(([la, ln]) => [ln * kx, la * ky] as [number, number]);
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i + 1 < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[i + 1], c = x1 * y2 - x2 * y1; A += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c; }
  if (Math.abs(A) < 1e-9) return null;
  cx /= 3 * A; cy /= 3 * A;
  const a = (f.ausrichtung * Math.PI) / 180, t = Math.tan((f.neigung * Math.PI) / 180), dx = -Math.sin(a), dy = -Math.cos(a);
  const z = f.z;
  const inside = (x: number, y: number) => f.latlngs.reduce((n, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][1] * kx, yi = r[i][0] * ky, xj = r[j][1] * kx, yj = r[j][0] * ky;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return n + (c ? 1 : 0);
  }, 0) % 2 === 1;
  return { kx, ky, inside, h: (x: number, y: number) => z - t * ((x - cx) * dx + (y - cy) * dy) };
}

/** Module einer Fläche entfernen, wo im Grundriss eine andere, HÖHERE Dachfläche des Gebäudes liegt (Lukarne, Gaube auf dem
 *  Hauptdach; Hauptdach über einem Vordach). Prüfung 30.12.2026: Module lagen in Muri über zwei Lukarnen. */
export function ohneAufbauten(f: RoofFace, rects: Rect[], faces: RoofFace[]): Rect[] {
  const me = dachEbene(f);
  if (!me || !rects.length) return rects;
  const andere = faces.filter((o) => o.ownBuilding && o.id !== f.id).map(dachEbene).filter((e): e is NonNullable<ReturnType<typeof dachEbene>> => !!e);
  if (!andere.length) return rects;
  const out = rects.filter((r) => {
    const n = r.length > 4 ? 4 : r.length;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += r[i][1]; my += r[i][0]; }
    mx /= n; my /= n;
    // Mitte und vier Punkte auf 80 % Richtung Ecken
    const pts = [[mx, my], ...r.slice(0, n).map(([la, ln]) => [mx + (ln - mx) * 0.8, my + (la - my) * 0.8])];
    return !pts.some(([ln, la]) => {
      const x = ln * me.kx, y = la * me.ky, hMe = me.h(x, y);
      return andere.some((o) => o.inside(x, y) && o.h(x, y) > hMe + LAYOUT.aufbauHoehe);
    });
  });
  if (typeof window !== 'undefined' && /roofdebug/.test(location.search)) {
    const w = window as unknown as { __aufbau?: Record<string, [number, number]> };
    const dbg: number[][] = [];
    for (const r of rects) { const [la, ln] = r[0]; const x = ln * me.kx, y = la * me.ky; andere.forEach((o, k) => { if (o.inside(x, y)) dbg.push([k, +(o.h(x, y) - me.h(x, y)).toFixed(2)]); }); }
    (w.__aufbau ??= {})[f.id] = [rects.length, out.length, f.neigung, f.ausrichtung, f.z, dbg.slice(0, 30)] as never;
  }
  return out;
}
