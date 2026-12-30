// Dachflächen als Auswahlliste (15.12. neu gestaltet): eine Zeile pro Fläche mit Himmelsrichtung, Neigung, Fläche,
// Eignung und der echten Modulbelegung mit unseren Aiko-Modulen. Ganze Zeile antippen = an/aus (wie auf der Karte).
import { useMemo } from 'preact/hooks';
import { KLASSE_COLORS, orientationLabel, type RoofFace } from '../../../lib/roof';
import { faceStats, LAYOUT, type FaceStat, type LayoutOpts } from '../../../lib/roofLayout';

const KLASSE = ['', 'wenig geeignet', 'mittel geeignet', 'gut geeignet', 'sehr gut geeignet', 'hervorragend geeignet'];
const z = (n: number) => Math.round(n).toLocaleString('de-CH').replace(/[’']/g, '’');
const kw = (n: number) => n.toLocaleString('de-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MIN = 4; // ab so vielen Modulen gilt eine Fläche als sinnvoll

function Richtung({ f }: { f: RoofFace }) {
  const c = KLASSE_COLORS[f.klasse] ?? '#9aa3ad';
  if (f.flat) return (
    <span class="rf-dir" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#fff" stroke="#E3E3E6" stroke-width="1.5" /><rect x="11" y="13" width="18" height="14" rx="2" fill={c} /></svg></span>
  );
  // sonnendach: 0 = Süd, +90 = West → Pfeil zeigt dorthin, wohin die Fläche schaut (Norden oben)
  return (
    <span class="rf-dir" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#fff" stroke="#E3E3E6" stroke-width="1.5" /><text x="20" y="9.5" text-anchor="middle" font-size="6.5" font-weight="600" fill="#6e6e73">N</text>
      <g transform={`rotate(${180 + f.ausrichtung} 20 20)`}><path d="M20 8 L26.5 24 L20 20.5 L13.5 24 Z" fill={c} stroke="#1d1d1f" stroke-width=".8" stroke-linejoin="round" /></g></svg></span>
  );
}

export default function RoofFaces({ faces, selected, onToggle, opts, perFace, grob }: { faces: RoofFace[]; selected: Set<string>; onToggle: (id: string) => void; opts?: LayoutOpts; perFace?: Map<string, FaceStat>; grob?: boolean }) {
  const own = faces.filter((f) => f.ownBuilding && f.flaeche >= 4);
  const stats = useMemo(() => faceStats(own, selected, opts ?? {}), [faces, opts?.blocked]);
  if (!own.length) return null;
  // gewählte Flächen: dieselben Module wie Karte und Rechnung (ohne Überlagerungen zwischen Flächen); übrige: einzeln belegt
  const st = (f: RoofFace) => (selected.has(f.id) ? perFace?.get(f.id) : undefined) ?? stats.get(f.id) ?? { modules: f.modules ?? 0, kwp: f.kwp, kwh: f.kwh };
  const sorted = own.slice().sort((a, b) => st(b).kwh - st(a).kwh || b.flaeche - a.flaeche);
  const main = sorted.filter((f) => selected.has(f.id) || (st(f).modules >= MIN && !f.exclude));
  const rest = sorted.filter((f) => !main.includes(f));
  const sel = own.filter((f) => selected.has(f.id));
  const total = sel.reduce((s, f) => s + st(f).modules, 0);

  const row = (f: RoofFace) => {
    const on = selected.has(f.id), s = st(f), geht = f.kwp > 0 && s.modules > 0;
    const name = f.flat ? 'Flachdach' : `${orientationLabel(f.ausrichtung, 'de')}seite`;
    const info = [f.flat ? 'flach' : `${Math.round(f.neigung)}° geneigt`, `${z(f.flaeche)} m²`, KLASSE[f.klasse] || '', f.geschaetzt ? 'Ertrag geschätzt' : f.pvgis ? 'Ertrag PVGIS' : '', on ? '' : 'nicht gewählt'].filter(Boolean).join(' · ');
    return (
      <li key={f.id}>
        <button type="button" class={'rf-row' + (on ? ' on' : '')} aria-pressed={on} disabled={!geht} onClick={() => onToggle(f.id)}>
          <Richtung f={f} />
          <span class="rf-t"><b>{name}</b><small>{info}</small></span>
          <span class="rf-v">{geht ? <><b>{on ? '' : 'möglich: '}{s.modules} {s.modules === 1 ? 'Modul' : 'Module'}</b><small>{kw(s.kwp)} kWp · {z(Math.round(s.kwh / 100) * 100)} kWh</small></> : <small>zu klein für Module</small>}</span>
          <span class="rf-sw" aria-hidden="true"><i /></span>
        </button>
      </li>
    );
  };

  return (
    <div class="rf">
      <div class="rf-head">
        <p class="rf-h">Ihre Dachflächen</p>
        <p class="rf-sum">{sel.length ? <><b>{total} {total === 1 ? 'Modul' : 'Module'}</b>{grob ? ' (grobe Schätzung)' : ''} auf {sel.length} {sel.length === 1 ? 'gewählten Fläche' : 'gewählten Flächen'}</> : 'Keine Fläche gewählt'}</p>
      </div>
      <ul class="rf-l">{main.map(row)}</ul>
      {rest.length > 0 && (
        <details class="rf-more">
          <summary>Weitere kleine oder schattige Flächen ({rest.length})</summary>
          <ul class="rf-l">{rest.map(row)}</ul>
        </details>
      )}
      <p class="rf-n">Gerechnet mit unseren Modulen {LAYOUT.module.name} (1,76 × 1,13 m) und echten Randabständen. Fläche oder Zeile antippen = an / aus.</p>
    </div>
  );
}
