// Exakte Dachflächen aus dem 3D-Gebäudemodell des Bundes (swisstopo swissBUILDINGS3D 3.0, 3D Tiles).
// Jedes Gebäude der Schweiz ist dort mit seinen echten Dachebenen modelliert (inkl. Gauben, Lukarnen, Attika).
// Ablauf: Kachel am Gebäudemittelpunkt laden (b3dm, Draco-komprimiert) → Dreiecke des Gebäudes (EGID) →
// Dachdreiecke (Normale nach oben) → zu ebenen Flächen zusammenfassen → Umriss, Neigung, Ausrichtung, Höhe.

type Ring = [number, number][];

export interface Face3D {
  rings: Ring[]; // LV95, geschlossen (erster = Aussenrand, weitere = Löcher)
  neigung: number; // Grad
  ausrichtung: number; // Grad, 0 = Süd, +90 = West, −90 = Ost (wie sonnendach.ch)
  flaeche: number; // m², geneigte Fläche
  grundriss: number; // m², Projektion
  z: number; // mittlere Höhe (m ü. Ellipsoid)
  ground?: number; // tiefster Punkt des Gebäudes (m ü. Ellipsoid)
  top?: number; // höchster Dachpunkt des Gebäudes
}

const BASE = 'https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/20261116/sb3_0/';
// Kachelraster der Ebene 11 (2048 × 2048 über die Schweiz), Werte aus dem Tileset (Radiant)
const GRID = { lon0: 0.1124855278350822, lat0: 0.7996693598163742, dlon: (0.1688218613180878 - 0.1124855278350822) / 2048, dlat: (0.8342953819889662 - 0.7996693598163742) / 2048 };

export const tileOf = (lonDeg: number, latDeg: number) => ({
  x: Math.floor(((lonDeg * Math.PI) / 180 - GRID.lon0) / GRID.dlon),
  y: Math.floor(((latDeg * Math.PI) / 180 - GRID.lat0) / GRID.dlat),
});

// ---------- Draco-Decoder (WebAssembly, nur bei Bedarf geladen) ----------
export type DecoderFactory = () => Promise<any>;
let decoderPromise: Promise<any> | null = null;
let factory: DecoderFactory = async () => {
  const base = '/draco/';
  const g = globalThis as any;
  if (!g.DracoDecoderModule) {
    await new Promise<void>((ok, fail) => {
      const s = document.createElement('script');
      s.src = base + 'draco_wasm_wrapper.js';
      s.onload = () => ok();
      s.onerror = () => fail(new Error('draco'));
      document.head.appendChild(s);
    });
  }
  const wasmBinary = await fetch(base + 'draco_decoder.wasm').then((r) => r.arrayBuffer());
  return new Promise((ok) => { g.DracoDecoderModule({ wasmBinary, onModuleLoaded: (m: any) => ok(m) }); });
};
export function setDecoderFactory(f: DecoderFactory) { factory = f; decoderPromise = null; }
const decoder = () => (decoderPromise ??= factory());

// ---------- Koordinaten ----------
const A = 6378137, E2 = 6.69437999014e-3;
function ecefToLlh(x: number, y: number, z: number): [number, number, number] {
  const lon = Math.atan2(y, x), p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - E2)), h = 0;
  for (let i = 0; i < 5; i++) {
    const N = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
    h = p / Math.cos(lat) - N;
    lat = Math.atan2(z, p * (1 - (E2 * N) / (N + h)));
  }
  return [(lat * 180) / Math.PI, (lon * 180) / Math.PI, h];
}
/** WGS84 → LV95 (Näherungsformel swisstopo, passend zu lv95ToWgs84 in roof.ts) */
export function wgs84ToLv95(lat: number, lon: number): [number, number] {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3;
  return [e, n];
}

const qrot = (q: number[], v: number[]) => {
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
};

interface Mesh { P: Float64Array; idx: Uint32Array; bid: Float32Array; egids: string[] }

/** b3dm-Kachel lesen: Batch-Tabelle (EGID) und alle Draco-Meshes in ECEF. */
async function readTile(buf: ArrayBuffer): Promise<Mesh[]> {
  const dv = new DataView(buf), td = new TextDecoder();
  if (td.decode(new Uint8Array(buf, 0, 4)) !== 'b3dm') return [];
  const ftj = dv.getUint32(12, true), ftb = dv.getUint32(16, true), btj = dv.getUint32(20, true), btb = dv.getUint32(24, true);
  let o = 28;
  const ft = JSON.parse(td.decode(new Uint8Array(buf, o, ftj))); o += ftj + ftb;
  const bt = btj ? JSON.parse(td.decode(new Uint8Array(buf, o, btj))) : {}; o += btj + btb;
  const egids: string[] = (bt.EGID || []).map((e: any) => (e == null ? '' : String(e)));
  const g = o, clen = dv.getUint32(g + 12, true);
  const gj = JSON.parse(td.decode(new Uint8Array(buf, g + 20, clen)));
  const binStart = g + 20 + clen + 8;
  const rtc: number[] = ft.RTC_CENTER || [0, 0, 0];
  const M = await decoder();
  const out: Mesh[] = [];
  for (const node of gj.nodes || []) {
    if (node.mesh === undefined) continue;
    const prim = gj.meshes[node.mesh].primitives[0];
    const ext = prim.extensions?.KHR_draco_mesh_compression;
    if (!ext) continue;
    const bv = gj.bufferViews[ext.bufferView];
    const data = new Int8Array(buf, binStart + (bv.byteOffset || 0), bv.byteLength);
    const dbuf = new M.DecoderBuffer(); dbuf.Init(data, data.length);
    const d = new M.Decoder(), mesh = new M.Mesh();
    const st = d.DecodeBufferToMesh(dbuf, mesh);
    if (!st.ok()) { M.destroy(mesh); M.destroy(d); M.destroy(dbuf); continue; }
    const np = mesh.num_points();
    const attr = (id: number, comps: number) => {
      const a = d.GetAttributeByUniqueId(mesh, id), arr = new M.DracoFloat32Array();
      d.GetAttributeFloatForAllPoints(mesh, a, arr);
      const r = new Float32Array(np * comps);
      for (let i = 0; i < r.length; i++) r[i] = arr.GetValue(i);
      M.destroy(arr);
      return r;
    };
    const pos = attr(ext.attributes.POSITION, 3);
    const bid = ext.attributes._BATCHID !== undefined ? attr(ext.attributes._BATCHID, 1) : new Float32Array(np);
    const nf = mesh.num_faces(), ia = new M.DracoInt32Array(), idx = new Uint32Array(nf * 3);
    for (let f = 0; f < nf; f++) { d.GetFaceFromMesh(mesh, f, ia); idx[f * 3] = ia.GetValue(0); idx[f * 3 + 1] = ia.GetValue(1); idx[f * 3 + 2] = ia.GetValue(2); }
    M.destroy(ia); M.destroy(mesh); M.destroy(d); M.destroy(dbuf);
    const T = node.translation || [0, 0, 0], R = node.rotation || [0, 0, 0, 1];
    const P = new Float64Array(np * 3);
    for (let i = 0; i < np; i++) {
      let v = qrot(R, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
      v = [v[0] + T[0], v[1] + T[1], v[2] + T[2]];
      // glTF y-oben → 3D Tiles z-oben, dann RTC
      P[i * 3] = v[0] + rtc[0]; P[i * 3 + 1] = -v[2] + rtc[1]; P[i * 3 + 2] = v[1] + rtc[2];
    }
    out.push({ P, idx, bid, egids });
  }
  return out;
}

interface Tri { a: number; b: number; c: number; n: [number, number, number]; area: number; d: number }

/** Dachdreiecke eines Gebäudes zu ebenen Flächen zusammenfassen. */
function facesFromTris(V: [number, number, number][], tris: Tri[]): Face3D[] {
  // Kanten → Dreiecke
  const key = (i: number, j: number) => (i < j ? i * 1e7 + j : j * 1e7 + i);
  const edgeTris = new Map<number, number[]>();
  tris.forEach((t, k) => { for (const [i, j] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const e = key(i, j); const l = edgeTris.get(e); if (l) l.push(k); else edgeTris.set(e, [k]); } });
  const region = new Int32Array(tris.length).fill(-1);
  const order = tris.map((_, k) => k).sort((p, q) => tris[q].area - tris[p].area);
  const regions: number[][] = [];
  const COS = Math.cos((4 * Math.PI) / 180), DIST = 0.2;
  for (const s of order) {
    if (region[s] >= 0) continue;
    const r = regions.length, list = [s];
    region[s] = r;
    let nx = tris[s].n[0] * tris[s].area, ny = tris[s].n[1] * tris[s].area, nz = tris[s].n[2] * tris[s].area;
    const p0 = V[tris[s].a];
    for (let q = 0; q < list.length; q++) {
      const t = tris[list[q]];
      for (const [i, j] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
        for (const k of edgeTris.get(key(i, j)) || []) {
          if (region[k] >= 0) continue;
          const u = tris[k], l = Math.hypot(nx, ny, nz);
          const m: [number, number, number] = [nx / l, ny / l, nz / l];
          if (u.n[0] * m[0] + u.n[1] * m[1] + u.n[2] * m[2] < COS) continue;
          // alle Ecken nahe der Ebene durch den Startpunkt
          const off = (v: number[]) => Math.abs((v[0] - p0[0]) * m[0] + (v[1] - p0[1]) * m[1] + (v[2] - p0[2]) * m[2]);
          if (off(V[u.a]) > DIST || off(V[u.b]) > DIST || off(V[u.c]) > DIST) continue;
          region[k] = r; list.push(k);
          nx += u.n[0] * u.area; ny += u.n[1] * u.area; nz += u.n[2] * u.area;
        }
      }
    }
    regions.push(list);
  }
  const faces: Face3D[] = [];
  for (const list of regions) {
    let area = 0, nx = 0, ny = 0, nz = 0, zs = 0;
    for (const k of list) { const t = tris[k]; area += t.area; nx += t.n[0] * t.area; ny += t.n[1] * t.area; nz += t.n[2] * t.area; zs += ((V[t.a][2] + V[t.b][2] + V[t.c][2]) / 3) * t.area; }
    if (area < 1) continue;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    // Randkanten (gerichtet): Kante i→j, deren Gegenkante j→i nicht in der Fläche liegt
    const inR = new Set(list);
    const next = new Map<number, number[]>();
    for (const k of list) {
      const t = tris[k];
      for (const [i, j] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
        const shared = (edgeTris.get(key(i, j)) || []).some((o) => o !== k && inR.has(o));
        if (!shared) { const n = next.get(i); if (n) n.push(j); else next.set(i, [j]); }
      }
    }
    const rings: Ring[] = [];
    while (next.size) {
      const start = next.keys().next().value as number;
      const ring: number[] = [start];
      let cur = start;
      for (let guard = 0; guard < 100000; guard++) {
        const n = next.get(cur);
        if (!n || !n.length) break;
        const nx2 = n.pop()!;
        if (!n.length) next.delete(cur);
        if (nx2 === start) break;
        ring.push(nx2); cur = nx2;
      }
      if (ring.length >= 3) rings.push(simplify(ring.map((i) => [V[i][0], V[i][1]] as [number, number])));
    }
    const valid = rings.filter((r) => r.length >= 4);
    if (!valid.length) continue;
    valid.sort((p, q) => Math.abs(ringArea(q)) - Math.abs(ringArea(p)));
    const grundriss = Math.abs(ringArea(valid[0])) - valid.slice(1).reduce((s, r) => s + Math.abs(ringArea(r)), 0);
    const neigung = (Math.acos(Math.min(1, nz)) * 180) / Math.PI;
    // Fallrichtung (Normale horizontal) als Azimut ab Nord, dann sonnendach-Konvention (0 = Süd, +90 = West)
    const azN = (Math.atan2(nx, ny) * 180) / Math.PI;
    let ausrichtung = neigung < 1 ? 0 : azN - 180;
    if (ausrichtung <= -180) ausrichtung += 360;
    faces.push({ rings: valid, neigung, ausrichtung, flaeche: area, grundriss, z: zs / area });
  }
  return faces.sort((p, q) => q.flaeche - p.flaeche);
}

function ringArea(r: Ring) { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; }

/** Punkte auf geraden Kanten entfernen, Ring schliessen. */
function simplify(r: Ring): Ring {
  let pts = r.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      if (Math.abs(cross) / len < 0.03 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) { pts.splice(i, 1); changed = true; break; }
    }
  }
  return [...pts, pts[0]];
}

function inRing(px: number, py: number, r: Ring) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const cache = new Map<string, Promise<Mesh[]>>();
function tile(x: number, y: number) {
  const k = `${x}/${y}`;
  if (!cache.has(k)) cache.set(k, fetch(`${BASE}11/${x}/${y}.b3dm`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? readTile(b) : [])).catch(() => []));
  return cache.get(k)!;
}

/**
 * Dachflächen eines Gebäudes. `e`/`n` = Gebäudemittelpunkt LV95. Ohne Treffer: null (dann bleibt sonnendach).
 */
export async function dach3d(lat: number, lon: number, egid: string | undefined, e: number, n: number): Promise<Face3D[] | null> {
  const t0 = tileOf(lon, lat);
  const order = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (let step = 0; step < order.length; step++) {
    const [dx, dy] = order[step];
    if (step > 0 && !egid) break;
    const meshes = await tile(t0.x + dx, t0.y + dy);
    const faces = extract(meshes, egid, e, n);
    if (faces) return faces;
    if (step === 0 && !meshes.length) continue;
  }
  // EGID im 3D-Modell nicht gefunden (z. B. neue EGID nach Neubau): Gebäude nehmen, dessen Dach den Adresspunkt enthält
  if (egid) {
    const faces = extract(await tile(t0.x, t0.y), undefined, e, n);
    if (faces) return faces;
  }
  return null;
}

function extract(meshes: Mesh[], egid: string | undefined, e: number, n: number): Face3D[] | null {
  for (const m of meshes) {
    const ids = new Set<number>();
    if (egid) m.egids.forEach((g, i) => { if (g === egid) ids.add(i); });
    if (!ids.size && egid) continue;
    // Eckpunkte in LV95 + Höhe, gleiche Punkte zusammenführen (1 cm)
    const used = new Set<number>();
    const triAll: number[][] = [];
    for (let t = 0; t < m.idx.length; t += 3) {
      const b = Math.round(m.bid[m.idx[t]]);
      if (egid ? !ids.has(b) : false) continue;
      triAll.push([m.idx[t], m.idx[t + 1], m.idx[t + 2], b]);
      used.add(m.idx[t]); used.add(m.idx[t + 1]); used.add(m.idx[t + 2]);
    }
    if (!triAll.length) continue;
    const V: [number, number, number][] = [], weld = new Map<string, number>(), map = new Map<number, number>();
    for (const i of used) {
      const [la, lo, h] = ecefToLlh(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]);
      const [x, y] = wgs84ToLv95(la, lo);
      const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(h * 100)}`;
      let vi = weld.get(k);
      if (vi === undefined) { vi = V.length; V.push([x, y, h]); weld.set(k, vi); }
      map.set(i, vi);
    }
    let tris: (Tri & { batch: number })[] = [];
    const seen = new Set<string>();
    for (const [i0, i1, i2, b] of triAll) {
      const a = map.get(i0)!, bb = map.get(i1)!, c = map.get(i2)!;
      if (a === bb || bb === c || a === c) continue;
      const tk = [a, bb, c].sort((x, y) => x - y).join(',');
      if (seen.has(tk)) continue; // doppelt modellierte Dreiecke
      seen.add(tk);
      const p = V[a], q = V[bb], r = V[c];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const nn: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...nn);
      if (l < 1e-6) continue;
      nn[0] /= l; nn[1] /= l; nn[2] /= l;
      if (nn[2] < 0.25) continue; // Wände und Unterseiten
      tris.push({ a, b: bb, c, n: nn, area: l / 2, d: 0, batch: b });
    }
    if (!egid) {
      // ohne EGID: Gebäude, dessen Dach den Mittelpunkt enthält
      const byBatch = new Map<number, Tri[]>();
      for (const t of tris) { const l = byBatch.get(t.batch); if (l) l.push(t); else byBatch.set(t.batch, [t]); }
      let hit: Tri[] | null = null;
      for (const l of byBatch.values()) if (l.some((t) => inRing(e, n, [[V[t.a][0], V[t.a][1]], [V[t.b][0], V[t.b][1]], [V[t.c][0], V[t.c][1]], [V[t.a][0], V[t.a][1]]]))) { hit = l; break; }
      if (!hit) continue;
      tris = hit as (Tri & { batch: number })[];
    }
    if (!tris.length) continue;
    // Boden des Gebäudes: tiefster Punkt; Flächen knapp darüber (Sockel, Terrain) sind kein Dach
    let ground = Infinity;
    for (const t of tris) ground = Math.min(ground, V[t.a][2], V[t.b][2], V[t.c][2]);
    for (const v of V) ground = Math.min(ground, v[2]);
    const faces = facesFromTris(V, tris).filter((f) => f.neigung >= 10 || f.z - ground > 1.5);
    // höchster Dachpunkt (First), nicht die mittlere Höhe der höchsten Fläche
    let top = -Infinity;
    for (const t of tris) top = Math.max(top, V[t.a][2], V[t.b][2], V[t.c][2]);
    for (const f of faces) { f.ground = ground; f.top = top; }
    return faces.length ? faces : null;
  }
  return null;
}
