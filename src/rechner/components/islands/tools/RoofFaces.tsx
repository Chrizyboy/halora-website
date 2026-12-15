// Dachflächen als Liste (Daten wie auf map.geo.admin.ch «Solarenergie: Eignung Dächer»): Eignung, Fläche,
// Ausrichtung, Neigung, Ertrag. Jede Fläche lässt sich hier wie auf der Karte an- und abwählen.
import { KLASSE_COLORS, orientationLabel, type RoofFace } from '../../../lib/roof';

const KLASSE = ['', 'gering', 'mittel', 'gut', 'sehr gut', 'hervorragend'];
const z = (n: number) => Math.round(n).toLocaleString('de-CH').replace(/[’']/g, '’');

export default function RoofFaces({ faces, selected, onToggle }: { faces: RoofFace[]; selected: Set<string>; onToggle: (id: string) => void }) {
  const own = faces.filter((f) => f.ownBuilding && f.flaeche >= 4).sort((a, b) => b.kwh - a.kwh || b.flaeche - a.flaeche);
  if (!own.length) return null;
  return (
    <div class="rf">
      <p class="rf-h">Ihre Dachflächen <span>Daten des Bundes (sonnendach.ch)</span></p>
      <ul class="rf-l">
        {own.map((f) => {
          const on = selected.has(f.id), geht = f.kwp > 0;
          return (
            <li class={on ? 'on' : ''}>
              <label>
                <input type="checkbox" checked={on} disabled={!geht} onChange={() => onToggle(f.id)} />
                <i class="rf-k" style={{ background: KLASSE_COLORS[f.klasse] }} aria-hidden="true" />
                <span class="rf-t"><b>{f.flat ? 'Flachdach' : orientationLabel(f.ausrichtung, 'de')}</b><small>Eignung {KLASSE[f.klasse] || 'unbekannt'}</small></span>
                <span class="rf-v"><em>{z(f.flaeche)} m²</em><small>Fläche</small></span>
                <span class="rf-v"><em>{f.flat ? 'flach' : `${Math.round(f.neigung)}°`}</em><small>Neigung</small></span>
                <span class="rf-v"><em>{f.flat ? '–' : `${Math.round(f.ausrichtung)}°`}</em><small>Ausrichtung</small></span>
                <span class="rf-v"><em>{geht ? `${f.kwp.toFixed(1)} kWp` : 'zu klein'}</em><small>{geht ? `${z(Math.round(f.kwh / 100) * 100)} kWh/Jahr` : 'für Module'}</small></span>
              </label>
            </li>
          );
        })}
      </ul>
      <p class="rf-n">Ausrichtung: 0° = Süd, −90° = Ost, 90° = West. Häkchen oder Fläche auf der Karte antippen = an / aus.</p>
    </div>
  );
}
