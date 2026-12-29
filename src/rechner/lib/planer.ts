// Energieplaner (Rechner-Prüfung Punkt 17): drei Varianten für dasselbe Haus, nebeneinander.
// Gewerke mit geprüften Preisen rechnen mit; Dach und Klima erscheinen als Hinweis, bis ihre Preise bestätigt sind.
// Später ergänzen: Preis in src/lib/annahmen.ts eintragen, unten `gerechnet: true` setzen und in rechneVariante() addieren.
import { solarRange } from './solarScenarios';
import { SOLAR } from './solarScenarios';
import type { Household } from './energy';

export type Gewerk = 'solar' | 'speicher' | 'wp' | 'lade' | 'dach' | 'klima';
export const GEWERKE: Record<Gewerk, { name: string; gerechnet: boolean; fehlt?: string }> = {
  solar: { name: 'Solaranlage', gerechnet: true },
  speicher: { name: 'Speicher 10 kWh', gerechnet: true },
  wp: { name: 'Wärmepumpe', gerechnet: true },
  lade: { name: 'Ladestation', gerechnet: true },
  dach: { name: 'Dachsanierung', gerechnet: false, fehlt: 'Preis pro m² Dachfläche (Ziegel, Unterdach, Dämmung) und Gerüst' },
  klima: { name: 'Klimaanlage', gerechnet: false, fehlt: 'Preis pro Innengerät (Single- und Multisplit) inkl. Montage' },
};

export interface Variante { key: 'einstieg' | 'empfohlen' | 'komplett'; titel: string; gewerke: Gewerk[] }
export const VARIANTEN: Variante[] = [
  { key: 'einstieg', titel: 'Einstieg', gewerke: ['solar'] },
  { key: 'empfohlen', titel: 'Empfohlen', gewerke: ['solar', 'speicher', 'wp'] },
  { key: 'komplett', titel: 'Komplett', gewerke: ['solar', 'speicher', 'wp', 'lade'] },
];

export interface PlanerIn {
  kwp: number; kwpLow: number; yieldPerKwp: number; yieldLow: number;
  grund: number; // Haushaltsstrom ohne Heizung und Auto, kWh/Jahr
  wp: { stromL: number; luft: [number, number]; spar: number } | null; // null = keine WP möglich (Fläche unbekannt)
  lade: { kwh: number; km: number; autos: number; preis: [number, number]; benzin: number; kosten: number } | null;
}

export function rechneVariante(v: Variante, p: PlanerIn) {
  const has = (g: Gewerk) => v.gewerke.includes(g);
  const wp = has('wp') ? p.wp : null, lade = has('lade') ? p.lade : null;
  const h: Household = {
    consumption: p.grund, heating: wp ? 'wp' : 'oel', hasHeatPump: !!wp,
    heatingDemand: wp ? wp.stromL * 3.3 : undefined, ev: !!lade, evKm: lade ? lade.km * lade.autos : undefined,
  };
  const r = solarRange({ kwp: p.kwp, kwpLow: p.kwpLow, yieldPerKwp: p.yieldPerKwp, yieldLow: p.yieldLow, household: h, battery: has('speicher') ? 10 : 0, price: SOLAR.price, feedIn: SOLAR.feedIn, existingBuilding: true });
  if (!r) return null;
  const mid = (x: [number, number]) => (x[0] + x[1]) / 2;
  const netto = r.mid.net + (wp ? mid(wp.luft) : 0) + (lade ? mid(lade.preis) : 0);
  const spar = r.mid.year1 + (wp ? wp.spar : 0) + (lade ? lade.benzin - lade.kosten : 0);
  return {
    ...v,
    gewerke: v.gewerke.filter((g) => g !== 'wp' || p.wp).filter((g) => g !== 'lade' || p.lade),
    netto, spar, autarky: r.mid.autarky, subsidy: r.mid.subsidy,
  };
}

export const planerHinweis = () => (Object.values(GEWERKE).filter((g) => !g.gerechnet));
