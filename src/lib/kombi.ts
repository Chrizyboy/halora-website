// Rechenkern für den Energierechner: Wärmepumpe und Ladestation (Solar rechnet src/rechner/lib/solarScenarios).
// Damit nichts doppelt zählt, rechnen Wärmepumpe und Auto mit Netzstrom; den Anteil, den die Solaranlage deckt,
// zählt die Solaranlage selbst (ihr Eigenverbrauch steigt mit Wärmepumpe und Auto).
import { E } from './energie';

import { ANNAHMEN } from './annahmen';
export const STROM = ANNAHMEN.tarife.strom.mittel; // CHF pro kWh Netzstrom (src/lib/annahmen.ts)

// Heizwärme ohne Warmwasser in kWh pro m² und Jahr nach Baujahr
export const spez = (j: number) => (!j ? 110 : j < 1950 ? 150 : j < 1970 ? 135 : j < 1980 ? 125 : j < 1990 ? 100 : j < 2000 ? 85 : j < 2010 ? 65 : j < 2016 ? 45 : 35);
export const RENO: Record<string, number> = { Fenster: 0.9, Fassade: 0.8, Dach: 0.88, Kellerdecke: 0.95 };
export const PERIODE: Record<number, number> = { 8011: 1910, 8012: 1935, 8013: 1955, 8014: 1965, 8015: 1975, 8016: 1983, 8017: 1988, 8018: 1993, 8019: 1998, 8020: 2003, 8021: 2008, 8022: 2013, 8023: 2018 };

export interface Gebaeude { flaeche: number; baujahr: number; wohnungen: number }

/** Gebäuderegister. Beheizte Fläche: Summe der Wohnungsflächen (warea), sonst Energiebezugsfläche (gebf),
 *  sonst Grundfläche × Geschosse × 0,8. Bei Gebäuden mit Gewerbe/Büro wäre die ganze Grundfläche zu gross. */
export async function ladeGebaeude(egid: string): Promise<Gebaeude | null> {
  if (!/^\d+$/.test(egid)) return null;
  const d = await (await fetch(`https://api3.geo.admin.ch/rest/services/ech/MapServer/ch.bfs.gebaeude_wohnungs_register/${egid}_0?returnGeometry=false`)).json();
  const a = d.feature?.attributes; if (!a) return null;
  const geschosse = Math.min(Number(a.gastw) || 2, 6);
  const wohnflaeche = (Array.isArray(a.warea) ? a.warea : [a.warea]).map(Number).filter((x: number) => x > 0).reduce((s: number, x: number) => s + x, 0);
  const flaeche = wohnflaeche > 0 ? wohnflaeche : a.gebf ? Number(a.gebf) : a.garea ? Number(a.garea) * geschosse * 0.8 : 0;
  return { flaeche: Math.round(flaeche / 5) * 5, baujahr: Number(a.gbauj) || PERIODE[Number(a.gbaup)] || 0, wohnungen: Number(a.ganzwhg) || 1 };
}

export interface WpIn { heizung: string; verteilung: string; personen: number; renoviert: string[]; flaeche: number; baujahr: number; neubau?: boolean }
export function wpRechne(x: WpIn) {
  const faktor = x.renoviert.reduce((f, r) => f * (RENO[r] ?? 1), 1);
  // Neubau: Grenzwerte SIA 380/1 (ANNAHMEN.neubau), keine alte Heizung, kein Rückbau, kein Vergleich mit einem Heizungsersatz
  const N = ANNAHMEN.neubau;
  const heiz = x.neubau ? x.flaeche * N.heizKwhM2 : x.flaeche * spez(x.baujahr) * faktor, ww = x.personen * 800, waerme = heiz + ww;
  const kw = Math.max(4, Math.round(((x.neubau ? x.flaeche * N.heizWm2 / 1000 : heiz / 2000) + x.personen * 0.2) * 2) / 2);
  const jazL = x.verteilung === 'Bodenheizung' ? 3.3 : x.verteilung === 'Radiatoren' ? 2.7 : 3.0, jazS = jazL + 1;
  const ueber = Math.max(0, kw - 10), oel = x.heizung === 'Öl' && !x.neubau ? E.oelRueckbau : [0, 0];
  const luft: [number, number] = [E.wpPreis.luft[0] + ueber * 2000 + oel[0], E.wpPreis.luft[1] + ueber * 2800 + oel[1]];
  const sonde: [number, number] = [E.wpPreis.sonde[0] + ueber * 3500 + oel[0], E.wpPreis.sonde[1] + ueber * 4500 + oel[1]];
  const heute = x.neubau ? 0 : x.heizung === 'Öl' ? (waerme / E.oelWirkung / E.oelKwhProL) * (E.oelPreis / 100)
    : x.heizung === 'Gas' ? (waerme / E.gasWirkung) * E.gasPreis
    : x.heizung === 'Elektro' ? waerme * STROM
    : x.heizung === 'Holz/Pellets' ? (waerme / 0.85) * 0.09 : 0;
  const stromL = waerme / jazL, stromS = waerme / jazS;
  const spar = heute > 0 ? heute - stromL * STROM : 0;
  // Vergleich mit dem Ersatz der alten Heizung durch das gleiche System (Punkt 16): nur Mehrkosten der WP zählen
  const alt = x.neubau ? undefined : (ANNAHMEN.heizungErsatz as any)[x.heizung] as [number, number] | undefined;
  const ersatz = alt ? (x.flaeche > 250 ? [alt[0] * 1.2, alt[1] * 1.3] as [number, number] : alt) : null;
  const mehr: [number, number] | null = ersatz ? [Math.max(0, luft[0] - ersatz[1]), Math.max(0, luft[1] - ersatz[0])] : null;
  const mehrJahre = mehr && spar > 0 ? (mehr[0] + mehr[1]) / 2 / spar : null;
  return { heiz, ww, waerme, kw, jazL, jazS, luft, sonde, heute, stromL, stromS, kostenL: stromL * STROM, kostenS: stromS * STROM, spar, ersatz, mehr, mehrJahre };
}

export interface LadeIn { anzahl: string; km: string; distanz: string; mfh: boolean }
export function ladeRechne(x: LadeIn) {
  const L = E.lade;
  const n = ({ '1': 1, '2': 2, '3 bis 5': 4, '6 und mehr': 8 } as Record<string, number>)[x.anzahl] ?? 1;
  const km = ({ 'bis 10’000 km': 8000, '10’000 bis 20’000 km': 15000, 'über 20’000 km': 25000 } as Record<string, number>)[x.km] ?? 15000;
  const dist = ({ 'unter 10 m': [0, 0], '10 bis 25 m': L.distanzMittel, 'über 25 m': L.distanzWeit } as Record<string, number[]>)[x.distanz] ?? [0, L.distanzMittel[1]];
  const preis: [number, number] = !x.mfh && n <= 2
    ? [L.efhErste[0] + (n - 1) * L.weitere[0] + dist[0], L.efhErste[1] + (n - 1) * L.weitere[1] + dist[1]]
    : [L.grundMfh[0] + n * L.proPunkt[0] + dist[0], L.grundMfh[1] + n * L.proPunkt[1] + dist[1]];
  const autos = x.mfh ? 0 : Math.min(n, 2); // Energiekosten zählen nur für die eigenen Autos (Einfamilienhaus)
  const kwhAuto = (km * L.kwhPro100) / 100, benzinAuto = ((km * L.benzinL) / 100) * L.benzinPreis;
  return { n, km, preis, autos: Math.max(autos, 1), kwhAuto, kwh: kwhAuto * Math.max(autos, 1), benzin: benzinAuto * Math.max(autos, 1), kosten: kwhAuto * STROM * Math.max(autos, 1), stunden100: L.kwhPro100 / L.leistung };
}

export const chfR = (a: number, b: number) => { const x = Math.round(a / 500) * 500, y = Math.round(b / 500) * 500; return (x === y ? `CHF ${x.toLocaleString('de-CH')}` : `CHF ${x.toLocaleString('de-CH')}–${y.toLocaleString('de-CH')}`).replace(/[,']/g, '’'); };
export const chf = (n: number) => 'CHF ' + (Math.round(n / 100) * 100).toLocaleString('de-CH').replace(/[,']/g, '’');
export const zahl = (n: number, d = 0) => n.toLocaleString('de-CH', { maximumFractionDigits: d, minimumFractionDigits: d }).replace(/[,']/g, '’');
