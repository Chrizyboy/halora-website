// Wirtschaftlichkeit Solaranlage. Preise und Modell kalibriert auf rund 85 reale Offerten 2025/2026
// (Mediane je Anlagengrösse, Speicher linear angepasst). Alle Annahmen stehen hier und werden auf der Seite offengelegt.
import { eiv, type Periode } from './foerder';

export const ANNAHMEN = {
  mwst: 0.081,
  // PV-Preis CHF/kWp exkl. MWST nach Anlagengrösse (log-linear interpoliert)
  preisPunkte: [[4, 3000], [7, 2330], [10, 1950], [13, 1770], [16.5, 1680], [22, 1540], [30, 1380], [45, 1110], [76, 700], [180, 630]] as [number, number][],
  speicherFix: 2750, speicherProKwh: 310, // CHF inkl. Montage und MWST
  ertrag: 1050, // kWh pro kWp, wenn keine Dachdaten vorliegen
  jahre: 30, // Lebensdauer wie Solarrechner EnergieSchweiz
  degradation: 0, // EnergieSchweiz: keine Degradation, keine Teuerung
  // Laufende Kosten wie EnergieSchweiz: Wechselrichterersatz als 0,5 % der PV-Investition pro Jahr, Batterieersatz als 1 % der Batterie-Investition pro Jahr
  unterhaltPv: 0.005, unterhaltSpeicher: 0.01,
  grenzsteuer: 0.2, // EnergieSchweiz-Standard (steuerbares Einkommen CHF 100'000)
  wechselrichter: { jahr: 13, kosten: (1219.2 + 650 + 780) * 1.081, proKw: 20 },
  speicherErsatz: { jahr: 16, anteil: 0.7 },
  strompreis: 0.27,
  rueck: 0.084, // EnergieSchweiz: 6 Rp. Minimalvergütung + 2,4 Rp. Herkunftsnachweis (< 30 kW)
  wpStrom: 4500, autoStrom: 2550,
};
const A = ANNAHMEN;

export function preisProKwp(kwp: number) {
  const p = A.preisPunkte;
  if (kwp <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (kwp <= p[i][0]) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    return y0 + (y1 - y0) * ((Math.log(kwp) - Math.log(x0)) / (Math.log(x1) - Math.log(x0)));
  }
  return p[p.length - 1][1];
}
export const pvKosten = (kwp: number) => (kwp > 0 ? kwp * preisProKwp(kwp) * (1 + A.mwst) : 0);
export const speicherKosten = (kwh: number) => (kwh > 0 ? A.speicherFix + A.speicherProKwh * kwh : 0);

/** Eigenverbrauch: Direktverbrauch plus Speicher (250 Vollzyklen, 90 % Wirkungsgrad). */
export function eigenverbrauch(prod: number, last: number, speicher: number, o: { auto?: boolean; wp?: boolean } = {}) {
  if (prod <= 0) return { direkt: 0, speicher: 0, total: 0 };
  const r = last / prod;
  const anteil = Math.min(0.8, 0.18 + 0.32 * Math.min(r, 1.5) / 1.5 + (o.auto ? 0.05 : 0) + (o.wp ? 0.03 : 0));
  const direkt = Math.min(prod * anteil, last * (0.38 + (o.auto ? 0.07 : 0) + (o.wp ? 0.04 : 0)));
  const sp = speicher > 0 ? Math.min(speicher * 250 * 0.9, prod - direkt, (last - direkt) * 0.6) : 0;
  return { direkt, speicher: sp, total: direkt + sp };
}

export interface Eingabe { kwp: number; kwh: number; haushalt: number; wp: boolean; auto: boolean; speicher: number; preis: number; rueck: number; teuerung: number; periode: Periode; steuer: number }
export function rechne(e: Eingabe) {
  const last = e.haushalt + (e.wp ? A.wpStrom : 0) + (e.auto ? A.autoStrom : 0);
  const ev = eigenverbrauch(e.kwh, last, e.speicher, { auto: e.auto, wp: e.wp });
  const selbst = Math.max(0, Math.min(e.kwh, ev.total)), einsp = e.kwh - selbst;
  const pv = pvKosten(e.kwp), sp = speicherKosten(e.speicher), invest = pv + sp;
  const foe = eiv(e.kwp, e.periode);
  const steuer = Math.max(0, pv - foe) * e.steuer; // EnergieSchweiz: Abzug auf PV-Investition nach Förderung
  const netto = invest - foe - steuer;
  const unterhalt = pv * A.unterhaltPv + sp * A.unterhaltSpeicher;
  const wr = 0;
  let cum = -netto, amort: number | null = null; const reihe: number[] = [];
  for (let y = 1; y <= A.jahre; y++) {
    const d = Math.pow(1 - A.degradation, y - 1), inf = Math.pow(1 + e.teuerung, y - 1);
    const cash = (selbst * e.preis * inf + einsp * e.rueck) * d - unterhalt;
    const vor = cum; cum += cash; reihe.push(cum);
    if (amort === null && cum >= 0) amort = vor >= 0 ? y - 1 : y - 1 + -vor / (cum - vor);
  }
  return {
    last, selbst, einsp, direkt: ev.direkt, ausSpeicher: ev.speicher,
    evQuote: e.kwh ? selbst / e.kwh : 0, autarkie: last ? Math.min(1, selbst / last) : 0,
    pv, sp, invest, foe, steuer, netto, unterhalt, wr,
    gespart: selbst * e.preis, verguetung: einsp * e.rueck, jahr1: selbst * e.preis + einsp * e.rueck - unterhalt,
    amort, cum, reihe,
  };
}
