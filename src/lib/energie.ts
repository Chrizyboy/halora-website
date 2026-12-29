import { ANNAHMEN } from './annahmen';
// Energierechner: Heizungsersatz, Dach und Klima. Richtwerte wie auf den Leistungsseiten; alle Annahmen offen.
export const E = {
  spez: { 'vor 1980': 140, '1980–2000': 100, 'nach 2000': 65 } as Record<string, number>, // kWh Wärme pro m² und Jahr inkl. Warmwasser
  oelKwhProL: 10, oelWirkung: 0.85, gasWirkung: 0.9,
  oelPreis: 110, // CHF pro 100 Liter (2026 schwankend, ca. 90–125)
  gasPreis: 0.14, // CHF pro kWh
  jaz: { luft: 3.0, sonde: 4.0 },
  wpPreis: { luft: [35000, 48000], sonde: [55000, 75000] } as Record<string, [number, number]>,
  grossFaktor: 1.25, // ab 250 m² beheizter Fläche
  oelRueckbau: [3000, 6000] as [number, number],
  dachM2: [280, 450] as [number, number],
  dachFoerderM2: 40,
  // Ladestation (Richtwerte, von Chris zu bestätigen)
  lade: {
    efhErste: [2800, 4500], weitere: [1800, 2800], grundMfh: [6000, 12000], proPunkt: [2200, 3200],
    distanzMittel: [600, 1200], distanzWeit: [1500, 3000],
    kwhPro100: ANNAHMEN.mobil.kwhPro100, leistung: 11, benzinL: 7, benzinPreis: 1.8,
  },
  klima: { 1: [4000, 5500], 2: [7000, 11000], 3: [10000, 16000], 4: [14000, 22000] } as Record<number, [number, number]>,
};

export type Heizung = 'oel' | 'gas' | 'elektro';
export interface WpIn { heizung: Heizung; flaeche: number; baujahr: string; verbrauch?: number; typ: 'luft' | 'sonde'; strompreis: number; oelPreis: number; gasPreis: number }

export function waermepumpe(x: WpIn) {
  const auto = x.flaeche * (E.spez[x.baujahr] ?? 100);
  // Verbrauch: Öl in Litern, Gas und Elektro in kWh
  const waerme = x.verbrauch && x.verbrauch > 0
    ? x.heizung === 'oel' ? x.verbrauch * E.oelKwhProL * E.oelWirkung : x.heizung === 'gas' ? x.verbrauch * E.gasWirkung : x.verbrauch
    : auto;
  const heute = x.heizung === 'oel' ? (waerme / E.oelWirkung / E.oelKwhProL) * (x.oelPreis / 100)
    : x.heizung === 'gas' ? (waerme / E.gasWirkung) * x.gasPreis
    : waerme * x.strompreis;
  const wpStrom = waerme / E.jaz[x.typ];
  const neu = wpStrom * x.strompreis;
  const f = x.flaeche > 250 ? E.grossFaktor : 1;
  const [a, b] = E.wpPreis[x.typ];
  const rb = x.heizung === 'oel' ? E.oelRueckbau : [0, 0];
  const invest: [number, number] = [a * f + rb[0], b * f + rb[1]];
  const spar = heute - neu;
  return { waerme, heute, wpStrom, neu, spar, invest, amort: spar > 0 ? (invest[0] + invest[1]) / 2 / spar : null };
}

export function dach(m2: number, daemmung: boolean) {
  const invest: [number, number] = [m2 * E.dachM2[0], m2 * E.dachM2[1]];
  return { m2, invest, foerder: daemmung ? m2 * E.dachFoerderM2 : 0 };
}

export const klima = (raeume: number) => ({ raeume, invest: E.klima[Math.min(4, Math.max(1, raeume))] });

export const rund = (n: number) => Math.round(n / 100) * 100;
export const chf = (n: number) => 'CHF ' + Math.round(n).toLocaleString('de-CH').replace(/['’]/g, '’');
export const spanne = ([a, b]: [number, number]) => `${chf(rund(a))}–${Math.round(rund(b)).toLocaleString('de-CH').replace(/['’]/g, '’')}`;
