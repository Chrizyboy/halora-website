// Dachplaner: Dachflächen (sonnendach.ch), Modulbelegung und Hindernisse aus dem Luftbild.
// Logik aus roof.ts / roofLayout.ts / roofImage.ts, hier ohne Framework und im Halora-Stil gezeichnet.
import { analyseRoof, defaultSelection, orientationLabel, type RoofFace, type RoofResult } from './roof';
import { summarizeRoof, KWP_PER_MODULE, type RoofSummary } from './roofLayout';
import { maskRects, scanRoof, type RoofScan } from './roofImage';

export interface Treffer { label: string; x: number; y: number; egid: string }
export interface Plan {
  hit: Treffer;
  roof: RoofResult;
  selected: Set<string>;
  scan: RoofScan;
  sum: RoofSummary;
  /** Anzahl geplanter Module (beste Flächen zuerst); ohne Angabe: ganzes Dach */
  limit?: number;
  /** Vom Kunden einzeln gewählte Module (Index in sum.moduleRects); hat Vorrang vor limit */
  manual?: Set<number>;
  /** Modulformat auf Schrägdächern */
  orient?: 'auto' | 'hoch' | 'quer';
}

/** Geplante Anlage: `limit` Module, wenn möglich als ein Feld auf der besten Dachfläche, die genug Platz hat. */
export function geplant(p: Pick<Plan, 'sum' | 'limit' | 'manual'>) {
  const all = p.sum.moduleRects.length;
  if (p.manual) {
    const idx = [...p.manual].filter((i) => i < all).sort((a, b) => a - b), set = new Set(idx);
    return { modules: idx.length, kwp: idx.length * KWP_PER_MODULE, kwh: idx.reduce((a, i) => a + p.sum.moduleKwh[i], 0), idx: set, rects: idx.map((i) => p.sum.moduleRects[i]), frei: all - idx.length };
  }
  const n = Math.max(0, Math.min(p.limit ?? all, all));
  let idx: number[] = [];
  if (n < all) {
    const grp = p.sum.moduleGrp, cnt = new Map<number, number>();
    grp.forEach((g) => cnt.set(g, (cnt.get(g) ?? 0) + 1));
    const passt = [...cnt.entries()].filter(([, c]) => c >= n).map(([g]) => g).sort((a, b) => a - b)[0];
    if (passt !== undefined) idx = grp.map((g, i) => (g === passt ? i : -1)).filter((i) => i >= 0).slice(0, n);
  }
  if (!idx.length) idx = [...Array(n).keys()];
  const set = new Set(idx);
  const kwh = idx.reduce((a, i) => a + p.sum.moduleKwh[i], 0);
  return { modules: n, kwp: n * KWP_PER_MODULE, kwh, idx: set, rects: idx.map((i) => p.sum.moduleRects[i]), frei: all - n };
}

/** Einzelnes Modul an- oder abwählen (ab dann eigene Modulauswahl). */
export function toggleModul(p: Plan, i: number) {
  const s = p.manual ?? new Set(geplant(p).idx);
  if (s.has(i)) s.delete(i); else s.add(i);
  p.manual = s;
}

/** Ein Modul mehr (bestes freies) oder weniger (zuletzt dazugekommenes). */
export function modulPlusMinus(p: Plan, d: 1 | -1) {
  const s = p.manual ?? new Set(geplant(p).idx);
  const all = p.sum.moduleRects.length;
  if (d > 0) {
    // freies Modul auf derselben Dachebene wie die bisherigen zuerst, sonst das nächstbeste
    const grp = new Set([...s].map((i) => p.sum.moduleGrp[i]));
    let k = -1;
    for (let i = 0; i < all; i++) if (!s.has(i) && grp.has(p.sum.moduleGrp[i])) { k = i; break; }
    if (k < 0) for (let i = 0; i < all; i++) if (!s.has(i)) { k = i; break; }
    if (k >= 0) s.add(k);
  } else if (s.size) s.delete(Math.max(...s));
  p.manual = s;
}

/** Kleinste Modulzahl, deren Ertrag `zielKwh` erreicht (höchstens das ganze Dach). */
export function moduleFuer(p: Pick<Plan, 'sum'>, zielKwh: number) {
  let s = 0;
  for (let i = 0; i < p.sum.moduleKwh.length; i++) { s += p.sum.moduleKwh[i]; if (s >= zielKwh) return i + 1; }
  return p.sum.moduleKwh.length;
}

const API = 'https://api3.geo.admin.ch/rest/services/api';
const strip = (s: string) => s.replace(/<[^>]+>/g, '');

export async function sucheAdresse(text: string, signal?: AbortSignal): Promise<Treffer[]> {
  const u = `${API}/SearchServer?type=locations&origins=address&limit=6&sr=2056&searchText=${encodeURIComponent(text)}`;
  const d = await (await fetch(u, { signal })).json();
  // SearchServer liefert x = Nord, y = Ost (LV95); featureId = EGID_EDID
  return (d.results || []).map((h: any) => ({ label: strip(h.attrs.label), x: h.attrs.y, y: h.attrs.x, egid: String(h.attrs.featureId ?? '').split('_')[0] }));
}

export const summe = (p: Pick<Plan, 'roof' | 'selected' | 'scan' | 'orient'>) =>
  summarizeRoof(p.roof.faces, p.selected, { blocked: p.scan.mask?.blocked, imageShift: p.scan.mask?.shift, orient: p.orient });

/** Dach laden, Vorauswahl treffen, erste Belegung ohne Luftbild. */
export async function planeDach(hit: Treffer): Promise<Plan | null> {
  const roof = await analyseRoof(hit.x, hit.y, /^\d+$/.test(hit.egid) ? hit.egid : undefined, 'de');
  if (!roof.faces.some((f) => f.ownBuilding && f.kwp > 0)) return null;
  const selected = defaultSelection(roof.faces);
  const scan: RoofScan = { status: 'loading', mask: null };
  const p = { hit, roof, selected, scan } as Plan;
  p.sum = summe(p);
  return p;
}

/** Luftbild auswerten: Hindernisse, Terrassen, Vordächer. Ergänzt den Plan. */
export async function pruefeLuftbild(p: Plan) {
  p.scan = await scanRoof(p.roof.faces);
  const t = p.scan.mask?.terraces ?? [], c = p.scan.mask?.canopies ?? [];
  for (const f of p.roof.faces) if ([...t, ...c].includes(f.id) && !f.exclude) { f.exclude = c.includes(f.id) ? 'canopy' : 'terrace'; p.selected.delete(f.id); }
  p.manual = undefined;
  p.sum = summe(p);
  return p;
}

export function hindernisM2(p: Plan) {
  const m = p.scan.mask; if (!m) return 0;
  let n = 0;
  for (let q = 0; q < m.data.length; q++) if (m.data[q] && m.face[q] >= 0 && p.selected.has(m.faceIds[m.face[q]])) n++;
  return n * m.cell * m.cell;
}

const fmt = (n: number) => Math.round(n).toLocaleString('de-CH').replace(/['’]/g, '’');
const EIGNUNG = ['', 'gering', 'mittel', 'gut', 'sehr gut', 'hervorragend'];

/** Karte mit Luftbild, Dachflächen und Modulen. Gibt eine Funktion zum Neuzeichnen zurück. */
export async function karte(el: HTMLElement, p: Plan, onToggle: (id: string) => void, opts: { interaktiv?: boolean; onModul?: (i: number) => void } = {}) {
  const L = (await import('leaflet')).default;
  const interaktiv = opts.interaktiv !== false;
  const m = L.map(el, { zoomControl: interaktiv, attributionControl: true, scrollWheelZoom: false, dragging: interaktiv, doubleClickZoom: interaktiv, touchZoom: interaktiv, keyboard: interaktiv, maxZoom: 21 });
  L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', {
    maxZoom: 21, maxNativeZoom: 20, attribution: p.roof.exakt ? '© swisstopo (3D-Gebäudemodell, Luftbild) · Ertragsdaten BFE' : '© swisstopo · Dachdaten BFE (sonnendach.ch)',
  }).addTo(m);
  m.attributionControl.setPrefix(false);
  const layers = new Map<string, { poly: any; f: RoofFace }>();
  const stil = (f: RoofFace, on: boolean) => {
    if (!f.ownBuilding) return { color: 'rgba(255,255,255,.45)', weight: 1, fillColor: '#ffffff', fillOpacity: 0.06 };
    if (f.exclude && !on) return { color: '#ffffff', weight: 1.5, dashArray: '2 5', fillColor: '#3a3a3a', fillOpacity: 0.5 };
    return on
      ? { color: '#E8A317', weight: 2, dashArray: undefined, fillColor: '#E8A317', fillOpacity: 0.12 }
      : { color: '#ffffff', weight: 1.5, dashArray: '5 4', fillColor: '#ffffff', fillOpacity: 0.18 };
  };
  const tip = (f: RoofFace, on: boolean) =>
    `<b>${f.flat ? 'Flachdach' : `${orientationLabel(f.ausrichtung, 'de')}, ${f.neigung}° Neigung`}</b><br>${fmt(f.flaeche)} m² · Eignung ${EIGNUNG[f.klasse] ?? '–'}`
    + (interaktiv ? `<br><i>${f.kwp > 0 ? (on ? 'Antippen zum Abwählen' : 'Antippen zum Belegen') : 'zu klein für Module'}</i>` : '');
  for (const f of p.roof.faces) {
    if (!f.ownBuilding) continue; // Nachbardächer nicht zeichnen: deren Umrisse liegen oft neben dem Luftbild und verwirren
    const on = p.selected.has(f.id);
    const poly = L.polygon(f.latlngs as any, { ...stil(f, on), smoothFactor: 0, interactive: interaktiv && f.ownBuilding }).addTo(m);
    if (interaktiv && f.ownBuilding) {
      poly.bindTooltip(tip(f, on), { sticky: true, direction: 'top', className: 'dp-tip' });
      poly.on('click', (ev: any) => { L.DomEvent.stopPropagation(ev); if (f.kwp > 0) onToggle(f.id); });
    }
    layers.set(f.id, { poly, f });
  }
  const own = p.roof.faces.filter((f) => f.ownBuilding);
  const pts = (own.length ? own : p.roof.faces).flatMap((f) => f.latlngs.flat());
  if (pts.length) m.fitBounds(L.latLngBounds(pts as any).pad(interaktiv ? 0.12 : 0.08), { maxZoom: 21 });
  if (interaktiv) { m.on('click', () => m.scrollWheelZoom.enable()); m.on('mouseout', () => m.scrollWheelZoom.disable()); }

  let modLayer: any = null, blockLayer: any = null;
  const zeichne = () => {
    const gs = p.scan.mask?.geoShift ?? [0, 0];
    const moved = (ll: [number, number][][]) => ll.map((r) => r.map(([la, ln]) => [la + gs[0], ln + gs[1]]));
    layers.forEach(({ poly, f }, id) => {
      const on = p.selected.has(id);
      poly.setLatLngs(moved(f.latlngs));
      poly.setStyle(stil(f, on));
      if (poly.getTooltip()) poly.setTooltipContent(tip(f, on));
    });
    modLayer?.remove(); modLayer = null;
    const all = moved(p.sum.moduleRects as any) as [number, number][][];
    if (all.length) {
      const rings = all;
      // Alle Module als ein SVG in Web-Mercator-Metern: exakte Kanten statt auf Pixel gerundeter Polygone
      const R = 6378137, merc = ([la, ln]: [number, number]) => [(ln * Math.PI / 180) * R, Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * R];
      let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
      for (const r of rings) for (const [la, ln] of r) { a = Math.min(a, la); b = Math.max(b, la); c = Math.min(c, ln); d = Math.max(d, ln); }
      const [x0, y1] = merc([b, c]), [x1, y0] = merc([a, d]);
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', `0 0 ${(x1 - x0).toFixed(3)} ${(y1 - y0).toFixed(3)}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      const gp = geplant(p).idx;
      const ein = (r: [number, number][]) => r.slice(0, 4).map((pt, i) => { const [x, y] = merc(pt); return `${i ? 'L' : 'M'}${(x - x0).toFixed(3)} ${(y1 - y).toFixed(3)}`; }).join(' ') + 'Z';
      svg.innerHTML = rings.map((r, i) => gp.has(i)
        ? `<path data-i="${i}" class="dp-mod on" d="${ein(r)}" fill="#141414" fill-opacity=".9" stroke="#E8A317" stroke-width=".9" vector-effect="non-scaling-stroke"/>`
        : `<path data-i="${i}" class="dp-mod" d="${ein(r)}" fill="#ffffff" fill-opacity=".14" stroke="#ffffff" stroke-opacity=".8" stroke-width=".8" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>`).join('');
      const klick = !!(interaktiv && opts.onModul);
      modLayer = L.svgOverlay(svg, L.latLngBounds([a, c], [b, d]), { interactive: klick }).addTo(m);
      if (klick) {
        svg.style.pointerEvents = 'none';
        svg.querySelectorAll('path').forEach((pa) => ((pa as SVGPathElement).style.pointerEvents = 'auto'));
        svg.addEventListener('click', (ev) => {
          const t = (ev.target as Element).closest('[data-i]');
          if (!t) return;
          ev.stopPropagation(); L.DomEvent.stopPropagation(ev as any);
          opts.onModul!(+(t as HTMLElement).dataset.i!);
        });
      }
    }
    blockLayer?.remove(); blockLayer = null;
    const rects = p.scan.mask ? maskRects(p.scan.mask) : [];
    if (rects.length) blockLayer = L.polygon(rects as any, { stroke: false, fillColor: '#ffffff', fillOpacity: 0.55, interactive: false }).addTo(m);
  };
  zeichne();
  return { zeichne, map: m };
}
