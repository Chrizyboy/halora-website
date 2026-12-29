// Zentrale Rechenlogik aller Tools (Solar, Speicher, Wärmepumpe, Wirtschaftlichkeit, Score).
// Alle Annahmen stehen in ASSUMPTIONS – dort pflegen, nirgends sonst Zahlen hart codieren.
// Quellen: Offerten 2026 (Preise/kWp, Speicher), Pronovo-Sätze aus Offerten 2026,
// Eturnity-Annahmen (25 J., 2.1 % Teuerung, 1 % Unterhalt), Broschüre 2026 (Eigenverbrauch, JAZ).
//
// Aufbau der Datei
//  1. ASSUMPTIONS + bestehende Funktionen (Signaturen stabil – werden von Energie-Check, Solarrechner,
//     Ratgeber-Artikeln und Regionalseiten genutzt; nicht ändern, nur dokumentieren).
//  2. ASSUMPTION_META: Herkunft (Quelle, Stichtag, Verifizierungsstatus) jeder Annahme.
//  3. SCENARIOS + Bandbreiten-Helfer (konservativ / mittel / optimistisch) für alle Tools.
//  4. Speicher-Modell (batteryAssessment) – Monatsmodell mit Tagesprofil, nutzbarer Kapazität, Verlusten, Alterung.
//  5. Wärmepumpen-Modell (heatPumpAssessment) – realer Verbrauch vor Baujahr-Schätzung, Vorlauftemperatur → JAZ.
// Grundsatz: keine Scheinpräzision – Tools zeigen Bandbreiten und verweisen auf Annahmen + Stichtag.

import { PRONOVO, eiv, type Periode } from '../../lib/foerder';
import { ANNAHMEN as AN } from '../../lib/annahmen';

export const ASSUMPTIONS = {
  stand: AN.stand.de,
  version: AN.version,
  vat: AN.preise.mwst,
  // PV-Preis pro kWp exkl. MWST nach Anlagengrösse: Mediane aus 85 Offerten 12/2025–10/2026 (ohne Batterie, Ladestation,
  // Erweiterungen), geglättet und dazwischen interpoliert. Über 50 kWp vor allem Flachdächer Gewerbe (Ost/West, einfache Montage).
  pvPricePoints: AN.preise.pvProKwp as unknown as [number, number][], // Quelle: src/lib/annahmen.ts
  // Pronovo Einmalvergütung (angebaute Anlagen), Leistungsbeitrag je kWp, gestaffelt; Sätze bis 31.3.2027.
  // Einzige Quelle: src/lib/foerder.ts (PRONOVO), hier nur für Anzeigen abgeleitet.
  pronovo: [
    { upTo: 30, chfPerKwp: PRONOVO.bis.auf },
    { upTo: 100, chfPerKwp: PRONOVO.bis.gross },
    { upTo: Infinity, chfPerKwp: PRONOVO.bis.sehrGross },
  ],
  // Batteriespeicher zusammen mit PV, inkl. Montage und MWST: lineare Anpassung an 61 Offerten bis 35 kWh
  // (exkl. MWST ≈ 2 556 CHF + 285 CHF/kWh; z. B. Sigenergy 9 kWh 3 967–4 350, 18.1 kWh ≈ 6 800–7 250 exkl.)
  batteryPerKwh: AN.preise.speicherProKwh,
  batteryFixed: AN.preise.speicherFix,
  yieldDefault: 1050, // kWh/kWp: Median 1 059 aus 84 Offerten (Quartile 975–1 105)
  lifetime: 25,
  priceInflation: 0.021,
  degradation: 0.004,
  maintenanceShare: 0.01, // Unterhalt pro Jahr in % der Investition
  taxRate: AN.steuer.grenzsteuersatz, // Grenzsteuersatz für Abzug bei Bestandsbauten (src/lib/annahmen.ts)
  // Strompreis-Szenarien (CHF/kWh, Haushalt) und Rückvergütung zum Marktpreis
  priceScenarios: { ...AN.tarife.strom }, // src/lib/annahmen.ts
  feedIn: AN.tarife.rueckliefer,
  co2: { grid: 0.1, oilPerLiter: 2.65, gasPerKwh: 0.228, petrolPerLiter: 2.37 }, // kg
  fuel: { oilChfPerLiter: 1.15, gasChfPerKwh: 0.14, petrolChfPerLiter: 1.85, oilKwhPerLiter: 10 },
  // Wärmepumpe
  heatDemandByEra: { vor1980: 150, '1980-2000': 110, '2001-2010': 75, nach2010: 45 } as Record<string, number>, // kWh/m²·a
  hotWaterPerPerson: 800, // kWh/a
  fullLoadHours: 2000,
  jaz: { luft: 3.3, erdsonde: 4.3 },
  // CHF inkl. MWST und Montage, inkl. Demontage alte Heizung, Standard-Hydraulik, Inbetriebnahme; ohne Förderung.
  // Luft/Wasser 6–15 kW; Sole/Wasser inkl. Erdsondenbohrung 150–250 m (Richtpreise Geschäftsleitung, 22.10.2026)
  hpCost: { luft: [27500, 50000], erdsonde: [47500, 80000] } as Record<string, [number, number]>,
  evKwhPer100km: 17,
};

const A = ASSUMPTIONS;

/**
 * PV-Preis CHF/kWp exkl. MWST.
 * Formel: log-lineare Interpolation zwischen den Stützpunkten (x0,y0)…(x1,y1):
 *   t = (ln kWp − ln x0) / (ln x1 − ln x0);  Preis = y0 + (y1 − y0) · t
 * Unter dem ersten bzw. über dem letzten Stützpunkt wird der Randwert gehalten.
 */
export function pvPricePerKwp(kwp: number) {
  const p = A.pvPricePoints;
  if (kwp <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (kwp <= p[i][0]) {
      const [x0, y0] = p[i - 1], [x1, y1] = p[i];
      const t = (Math.log(kwp) - Math.log(x0)) / (Math.log(x1) - Math.log(x0));
      return y0 + (y1 - y0) * t;
    }
  }
  return p[p.length - 1][1];
}

/**
 * Pronovo-Einmalvergütung (angebaut), Leistungsbeitrag gestaffelt wie die Steuerprogression:
 *   Σ Tier ( min(Rest-kWp, Tier-Breite) · CHF/kWp des Tiers ), kein Grundbeitrag.
 * Beispiel 179.34 kWp: 30·360 + 70·300 + 79.34·250 = 51 635 (deckt sich mit Offerte 200008).
 * Ausführliche Konfiguration (Kategorien, Gültigkeit, Quelle): src/lib/subsidies.ts.
 */
export function pronovoSubsidy(kwp: number, periode: Periode = 'bis') {
  // unter 2 kWp keine Einmalvergütung; Sätze je nach Inbetriebnahme bis 31.3.2027 oder ab 1.4.2027
  return eiv(kwp, periode);
}

export interface Household {
  consumption: number; // kWh/a Haushaltstrom
  heating: 'oel' | 'gas' | 'elektro' | 'wp' | 'holz' | 'fernwaerme';
  heatingDemand?: number; // kWh/a Wärme (falls bekannt)
  hasHeatPump?: boolean; // geplant oder vorhanden
  ev: boolean;
  evKm?: number;
  /** Wärmepumpe bzw. E-Auto gibt es schon, ihr Strom steckt bereits in consumption (nicht doppelt zählen) */
  hpInBase?: boolean;
  evInBase?: boolean;
}

export interface SolarInput {
  kwp: number;
  yieldPerKwp?: number;
  battery: number; // kWh, 0 = ohne
  household: Household;
  priceScenario?: keyof typeof A.priceScenarios;
  existingBuilding?: boolean; // Steuerabzug möglich
}

/**
 * Eigenverbrauch nach Gebäudetyp (Rechner-Prüfung Punkt 11), vereinfachtes Jahresmodell.
 *   p      = Produktion / Last,  r = 1 / p
 *   share  = 0.18 + 0.32 · min(r, 1.5) / 1.5 (+0.05 E-Auto, +0.03 WP), max. 0.8   (wie viel Solarstrom zeitgleich gebraucht wird)
 *   Deckel = höchster Anteil des Bedarfs, der ohne Speicher direkt vom Dach kommen kann, steigt mit p und flacht ab:
 *            EFH      0.42 · (1 − e^(−1.3 p))  → p = 1: 31 %, p = 2: 39 %  (Abend und Nacht bleiben beim Netz)
 *            MFH      0.52 · (1 − e^(−1.3 p))  → p = 1: 38 %, p = 2: 48 %  (mehrere Haushalte, Allgemeinstrom glätten die Last)
 *            Betrieb  0.60 · (1 − e^(−1.5 p))  → p = 1: 47 %, p = 2: 57 %  (Verbrauch werktags am Tag)
 *            + 7 Punkte E-Auto, + 4 Punkte WP (nur Wohnhaus)
 *   direct = min(Prod · share, Last · Deckel)
 *   battery= min(kWh · Zyklen · 0.9, Prod − direct, (Last − direct) · Abendanteil)
 *            Zyklen/Abendanteil: Wohnhaus 250 / 0.5, Betrieb 200 / 0.4 (am Wochenende wenig Bedarf)
 * Kalibriert an veröffentlichten Richtwerten (EnergieSchweiz, HTW-Unabhängigkeitsrechner): EFH 25–40 % Autarkie ohne, bis 70 % mit Speicher.
 * Für die detaillierte Speicherfrage gibt es batteryAssessment() (Monats-/Tagesprofil).
 */
export type Gebaeudetyp = 'efh' | 'mfh' | 'betrieb';
export const DECKEL: Record<Gebaeudetyp, { max: number; k: number }> = { efh: { max: 0.42, k: 1.3 }, mfh: { max: 0.52, k: 1.3 }, betrieb: { max: 0.6, k: 1.5 } };
export function selfConsumption(prod: number, load: number, batteryKwh: number, opts: { ev?: boolean; hp?: boolean; business?: boolean; typ?: Gebaeudetyp } = {}) {
  if (prod <= 0 || load <= 0) return { direct: 0, battery: 0, total: 0 };
  const typ: Gebaeudetyp = opts.business ? 'betrieb' : opts.typ ?? 'efh';
  const r = load / prod, p = prod / load;
  const biz = typ === 'betrieb';
  const share = biz ? Math.min(0.9, 0.3 + 0.45 * Math.min(r, 1.5) / 1.5)
    : Math.min(0.8, 0.18 + 0.32 * Math.min(r, 1.5) / 1.5 + (opts.ev ? 0.05 : 0) + (opts.hp ? 0.03 : 0));
  const d = DECKEL[typ];
  const deckel = d.max * (1 - Math.exp(-d.k * p)) + (biz ? 0 : (opts.ev ? 0.07 : 0) + (opts.hp ? 0.04 : 0));
  const direct = Math.min(prod * share, load * deckel);
  const battery = batteryKwh > 0 ? Math.max(0, Math.min(batteryKwh * (biz ? 200 : 250) * 0.9, prod - direct, (load - direct) * (biz ? 0.4 : 0.5))) : 0;
  return { direct, battery, total: direct + battery };
}

/**
 * Jahreslast: Haushalt + WP-Strom (Wärmebedarf / JAZ Luft, Default 18 000 kWh Wärme) + E-Auto (km · 17 kWh/100 km).
 */
export function householdLoad(h: Household) {
  const hpLoad = h.hasHeatPump || h.heating === 'wp' ? (h.heatingDemand ?? 18000) / A.jaz.luft : 0;
  const evLoad = h.ev ? ((h.evKm ?? 15000) * A.evKwhPer100km) / 100 : 0;
  return { base: h.consumption, hp: hpLoad, ev: evLoad, total: h.consumption + hpLoad + evLoad };
}

/**
 * Wirtschaftlichkeit PV (+ optional Speicher) über ASSUMPTIONS.lifetime Jahre, nicht diskontiert.
 *   Invest  = kWp · Preis/kWp · (1 + MWST) + Speicher (kWh · CHF/kWh + Fixkosten)
 *   Netto   = Invest − Pronovo − Steuerabzug ((Invest − Pronovo) · Grenzsteuersatz, nur Bestand)
 *   Jahr y  : Cash = (EV · Preis · (1+Teuerung)^(y−1) + Einspeisung · Rückvergütung) · (1−Degradation)^(y−1) − Unterhalt
 *             Speicherersatz im Jahr 16: 70 % der Speicherkosten
 *   Payback = lineare Interpolation im Jahr, in dem der kumulierte Cashflow ≥ 0 wird.
 * Für Bandbreiten: solarScenarios().
 */
export function solarEconomics(input: SolarInput) {
  const yieldPerKwp = input.yieldPerKwp ?? A.yieldDefault;
  const price = A.priceScenarios[input.priceScenario ?? 'mittel'];
  const load = householdLoad(input.household);
  const prod = input.kwp * yieldPerKwp;
  const sc = selfConsumption(prod, load.total, input.battery, { ev: input.household.ev, hp: load.hp > 0 });

  const pvCost = input.kwp * pvPricePerKwp(input.kwp) * (1 + A.vat);
  const batteryCost = input.battery > 0 ? input.battery * A.batteryPerKwh + A.batteryFixed : 0;
  const invest = pvCost + batteryCost;
  const subsidy = pronovoSubsidy(input.kwp);
  const tax = input.existingBuilding ? (invest - subsidy) * A.taxRate : 0;
  const net = invest - subsidy - tax;

  // Jahr 1
  const savedGrid = sc.total * price;
  const feedIn = (prod - sc.total) * A.feedIn;
  const maintenance = invest * A.maintenanceShare;
  const year1 = savedGrid + feedIn - maintenance;

  // Kumuliert über die Lebensdauer
  let cum = -net, payback: number | null = null, total = 0;
  const series: number[] = [];
  for (let y = 1; y <= A.lifetime; y++) {
    const deg = Math.pow(1 - A.degradation, y - 1);
    const inf = Math.pow(1 + A.priceInflation, y - 1);
    const cash = (sc.total * price * inf + (prod - sc.total) * A.feedIn) * deg - maintenance;
    // Speicher nach 15 Jahren ersetzen
    const replace = input.battery > 0 && y === 16 ? batteryCost * 0.7 : 0;
    total += cash - replace;
    const prevCum = cum;
    cum += cash - replace;
    if (payback === null && cum >= 0) payback = y - 1 + (-prevCum) / (cum - prevCum);
    series.push(cum);
  }

  return {
    prod, load: load.total, selfUsed: sc.total, feedInKwh: prod - sc.total,
    selfShare: prod ? sc.total / prod : 0,
    autarky: load.total ? sc.total / load.total : 0,
    invest, subsidy, tax, net, year1, payback, gain: total - net, series,
    co2: (sc.total * A.co2.grid + (prod - sc.total) * A.co2.grid) / 1000, // t/a vermiedener Netzstrom (konservativ)
    pricePerKwp: pvPricePerKwp(input.kwp),
  };
}

/** Lohnt sich ein Speicher? Vergleich mit/ohne für die gewählte Grösse. */
export function batteryAdvice(kwp: number, h: Household, yieldPerKwp?: number) {
  const sizes = [0, 5, 7.5, 10, 12.5, 15, 20];
  const runs = sizes.map((b) => ({ kwh: b, ...solarEconomics({ kwp, battery: b, household: h, yieldPerKwp }) }));
  const base = runs[0];
  const options = runs.slice(1).map((r) => ({
    kwh: r.kwh,
    extraSelfUse: r.selfUsed - base.selfUsed,
    extraSavingsYear: r.year1 - base.year1,
    cost: r.kwh * A.batteryPerKwh + A.batteryFixed,
    autarky: r.autarky,
    gainVsNone: r.gain - base.gain,
  }));
  const best = options.reduce((a, b) => (b.gainVsNone > a.gainVsNone ? b : a), options[0]);
  // Faustregel: ~1 kWh Speicher pro 1000 kWh Jahresverbrauch, max. Tagesüberschuss
  const rule = Math.round(Math.min(householdLoad(h).total / 1000, (kwp * (yieldPerKwp ?? A.yieldDefault)) / 365 * 0.6) * 2) / 2;
  return { base, options, best, rule };
}

export interface HeatPumpInput {
  area: number; // m² Energiebezugsfläche
  era: keyof typeof ASSUMPTIONS.heatDemandByEra;
  persons: number;
  current: 'oel' | 'gas' | 'elektro';
  oilLiters?: number; // falls bekannt
  source: 'luft' | 'erdsonde';
  pvKwp?: number;
}

/**
 * Einfaches WP-Modell (Legacy – genutzt von Ratgeber-Artikeln). Neue Tools: heatPumpAssessment().
 *   Raumwärme = Heizöl-l · 10 kWh/l · 0.85 − Personen · 800  (falls Heizöl bekannt), sonst m² · kWh/m²(Baujahr)
 *   Wärme     = max(2000, Raumwärme) + Personen · 800
 *   Leistung  = Wärme / 2000 Volllaststunden, auf 0.5 kW aufgerundet
 *   Strom     = Wärme / JAZ;  Kosten alt = Brennstoff / Wirkungsgrad · Preis
 */
export function heatPump(input: HeatPumpInput) {
  const spaceHeat = input.oilLiters ? input.oilLiters * A.fuel.oilKwhPerLiter * 0.85 - input.persons * A.hotWaterPerPerson : input.area * A.heatDemandByEra[input.era];
  const heat = Math.max(2000, spaceHeat) + input.persons * A.hotWaterPerPerson;
  const kw = Math.ceil((heat / A.fullLoadHours) * 2) / 2;
  const jaz = A.jaz[input.source];
  const elec = heat / jaz;
  const oldCost = input.current === 'oel' ? (heat / 0.85 / A.fuel.oilKwhPerLiter) * A.fuel.oilChfPerLiter
    : input.current === 'gas' ? (heat / 0.9) * A.fuel.gasChfPerKwh : heat * A.priceScenarios.mittel;
  // Solaranteil am WP-Strom (Sommer/Übergang, Warmwasser): ~25 % mit PV
  const solarShare = input.pvKwp ? Math.min(0.35, 0.12 + input.pvKwp * 0.012) : 0;
  const newCost = elec * ((1 - solarShare) * A.priceScenarios.mittel + solarShare * A.feedIn);
  const oldCo2 = input.current === 'oel' ? (heat / 0.85 / A.fuel.oilKwhPerLiter) * A.co2.oilPerLiter
    : input.current === 'gas' ? (heat / 0.9) * A.co2.gasPerKwh : heat * A.co2.grid;
  const [cMin, cMax] = A.hpCost[input.source];
  const sizeFactor = Math.max(0.85, Math.min(1.6, kw / 10));
  return {
    heat, kw, jaz, elec, oldCost, newCost, savings: oldCost - newCost,
    co2: (oldCo2 - elec * A.co2.grid) / 1000,
    costRange: [cMin * sizeFactor, cMax * sizeFactor] as [number, number],
    solarShare,
  };
}

/** Energie-Unabhängigkeits-Score 0–100: Autarkie, fossilfreie Wärme, Mobilität, Flexibilität. */
export function independenceScore(p: { autarky: number; fossilHeating: boolean; ev: boolean; evSolar?: boolean; battery: boolean; pv: boolean }) {
  const s = (p.pv ? 15 : 0) + p.autarky * 45 + (p.fossilHeating ? 0 : 20) + (p.battery ? 10 : 0) + (p.ev ? (p.evSolar ? 10 : 5) : 5);
  return Math.round(Math.max(0, Math.min(100, s)));
}

export const chf = (n: number, lang: 'de' | 'fr' = 'de') =>
  'CHF ' + Math.round(n).toLocaleString(lang === 'de' ? 'de-CH' : 'fr-CH').replace(/[’'  ]/g, lang === 'de' ? '’' : ' ');
export const num = (n: number, lang: 'de' | 'fr' = 'de', d = 0) =>
  n.toLocaleString(lang === 'de' ? 'de-CH' : 'fr-CH', { maximumFractionDigits: d, minimumFractionDigits: d })
    .replace(/[’'  ]/g, lang === 'de' ? '’' : ' ');

// ---------------------------------------------------------------------------
// Ergänzungen für die Energie-Tools (Energie-Check, Rechner, Fördergeld-Finder).
// Bestehende Funktionen oben bleiben unverändert.

export const TOOL_ASSUMPTIONS = {
  kwpPerM2: 0.2, // kWp je m² geeigneter Dachfläche (wie Dach-Check, ≈ 430-W-Module)
  sizeFactor: 1.3, // Anlage ≈ 1.3 × Jahresverbrauch: seit 2026 Rückvergütung zum Marktpreis → Eigenverbrauch zählt, nicht Grösse
  minKwp: 4,
  consumptionByPersons: { '1-2': 3000, '3-4': 4500, '5+': 6000 } as Record<string, number>,
  yieldRange: [600, 1500] as [number, number], // nur Schutz gegen Datenfehler (Bergdächer bis rund 1 400), Plausibilitätsgrenzen für den spezifischen Ertrag (kWh/kWp)
  sources: [
    { label: 'sonnendach.ch, Bundesamt für Energie (Dachpotenzial)', url: 'https://www.sonnendach.ch' },
    { label: 'Pronovo, Einmalvergütung', url: 'https://pronovo.ch' },
    { label: 'EnergieSchweiz', url: 'https://www.energieschweiz.ch' },
  ],
};

/** Empfohlene Anlagengrösse: ~2 × Jahresverbrauch, begrenzt durch die geeignete Dachfläche. */
export function recommendKwp(roofArea: number | null | undefined, loadTotal: number, yieldPerKwp = A.yieldDefault) {
  const T = TOOL_ASSUMPTIONS;
  const target = Math.max(T.minKwp, (loadTotal * T.sizeFactor) / yieldPerKwp);
  const roofMax = roofArea ? roofArea * T.kwpPerM2 : Infinity;
  const kwp = Math.min(target, roofMax);
  return { kwp: Math.max(1, Math.round(kwp * 2) / 2), roofMax, limitedByRoof: roofMax < target };
}

/** Spezifischer Ertrag aus sonnendach-Daten (kWh / kWp), auf plausible Werte begrenzt. */
export function specificYield(kwh: number, area: number) {
  if (!area || !kwh) return A.yieldDefault;
  const [lo, hi] = TOOL_ASSUMPTIONS.yieldRange;
  return Math.max(lo, Math.min(hi, kwh / (area * TOOL_ASSUMPTIONS.kwpPerM2)));
}

export type BatteryVerdict = 'finanziell' | 'unabhaengigkeit' | 'eher-nicht';

/** Ehrliches Urteil zum Speicher auf Basis von batteryAdvice(). */
export function batteryVerdict(kwp: number, h: Household, yieldPerKwp?: number) {
  const adv = batteryAdvice(kwp, h, yieldPerKwp);
  const target = Math.max(5, adv.rule);
  const nearest = adv.options.reduce((a, b) => (Math.abs(b.kwh - target) < Math.abs(a.kwh - target) ? b : a), adv.options[0]);
  const rec = adv.best.gainVsNone > 0 ? adv.best : nearest;
  const autarkyGain = rec.autarky - adv.base.autarky;
  const verdict: BatteryVerdict = rec.gainVsNone > 0 ? 'finanziell'
    : autarkyGain >= 0.12 && rec.gainVsNone > -rec.cost * 0.6 ? 'unabhaengigkeit' : 'eher-nicht';
  return { ...adv, rec, autarkyGain, verdict };
}

/** Fossile Heizung? (für den Unabhängigkeits-Score) */
export const isFossil = (heating: Household['heating']) => heating === 'oel' || heating === 'gas';

// ===========================================================================
// 2. Herkunft der Annahmen (Quelle, Stichtag, Status)
// ---------------------------------------------------------------------------
// verified: true  = direkt aus Firmendaten (Offerten/Broschüre) oder amtlicher Quelle belegbar
// verified: false = Modell-/Richtwert, vor Go-live durch Halora zu bestätigen (TODO(DS))

export interface AssumptionMeta<T = unknown> { value: T; source: string; stichtag: string; verified: boolean; note?: string }

/** Stichtag der zentral gepflegten Annahmen (ISO). */
export const ASSUMPTIONS_STICHTAG = '2026-10-21';

/** Modellannahmen der neuen Speicher- und WP-Modelle (alle Werte hier, nirgends hart codiert). */
export const MODEL_ASSUMPTIONS = {
  // PV-Monatsverteilung: gemessene Produktion Referenzanlage FR (29.12 kWp, Bulle), Jan…Dez in kWh
  pvMonthly: [982, 1520, 2730, 3340, 3680, 3940, 4090, 3570, 2860, 1950, 1110, 803],
  // Haushaltsstrom nach Monat (relativ, Winter höher) – Modellannahme
  loadMonthly: [1.15, 1.1, 1.05, 0.95, 0.9, 0.85, 0.85, 0.85, 0.9, 1.0, 1.1, 1.2],
  // Heizwärme nach Monat (vereinfachte Heizgradtag-Verteilung Mittelland, Summe 1) – Modellannahme
  heatMonthly: [0.18, 0.15, 0.13, 0.08, 0.04, 0.01, 0, 0, 0.02, 0.07, 0.13, 0.19],
  daysPerMonth: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31],
  // Tagesprofile Haushaltsstrom: Anteil während Solarstunden / Abend / Nacht – Modellannahme
  profiles: {
    tag: { day: 0.55, evening: 0.3, night: 0.15 },
    typisch: { day: 0.4, evening: 0.4, night: 0.2 },
    abend: { day: 0.3, evening: 0.5, night: 0.2 },
  } as Record<string, { day: number; evening: number; night: number }>,
  simultaneity: 0.85, // Anteil der Taglast, der tatsächlich zeitgleich mit PV-Produktion anfällt
  hpDayShare: 0.45, // WP-Strom während Solarstunden (mit einfacher Steuerung/Warmwasser am Mittag)
  evDayShareSmart: 0.6, // E-Auto lädt tagsüber (zu Hause / Überschussladen)
  evDayShareEvening: 0.15,
  // Durchschnittstag überschätzt den Speichernutzen (Schlechtwetterserien, Lastspitzen) → Abschlag auf die entladene Energie.
  // Kalibriert auf Eturnity-Simulationen in Offerten 2026 (z. B. 7.2 kWp + 6.9 kWh: EV 71 %, Autarkie 33 %).
  batteryRealism: 0.8,
  battery: {
    usableShare: 0.9, // nutzbare / nominale Kapazität (Datenblätter typ. 90–95 %; Offerte 200007.1: 13.95/14.7 = 95 %)
    roundTrip: 0.9, // Lade-/Entlade-Wirkungsgrad gesamt
    reserve: 0.1, // Mindestreserve (Tiefentladeschutz)
    reserveBackup: 0.2, // höhere Reserve, wenn Notstrom gewünscht
    ageingAvg: 0.9, // mittlere Restkapazität über die Lebensdauer (≈ 80 % am Ende)
    cycleLife: 6000, // Vollzyklen LFP (Herstellerangaben typ. 6000)
    calendarLife: 15, // Jahre (wie solarEconomics: Ersatz nach 15 Jahren)
    chargeHours: 5, // Stunden mit Überschuss pro Tag, in denen geladen werden kann
    dischargeHours: 14, // Abend- und Nachtstunden
    defaultPowerKw: 5,
    maintenanceShare: 0.01, // Unterhalt Batterie 1 % der Investition p. a. (Eturnity-Parameter)
    backupExtra: 1500, // CHF inkl. MWST: Backup-Interface + Montage (Offerte 200007.1: 614.95 + 750 exkl.)
    retrofitExtra: 3000, // CHF inkl. MWST: Mehrkosten Nachrüstung (neuer Batterie-Wechselrichter), 4 Nachrüst-Offerten 09–10/2026 ≈ 6 300 + 208/kWh exkl. statt 2 556 + 285/kWh
    sizes: [3, 5, 7.5, 10, 12.5, 15, 20, 25],
  },
  heat: {
    eff: { oel: [0.8, 0.85, 0.9], gas: [0.85, 0.9, 0.95], elektro: [0.95, 1, 1] } as Record<string, [number, number, number]>,
    measuredSpread: 0.05, // Jahresschwankung gemessener Verbrauch ±5 %
    areaSpread: 0.2, // Schätzung über Fläche ±20 %
    renovation: { unsaniert: 1, teilsaniert: 0.8, saniert: 0.65 } as Record<string, number>,
    altitude: { tief: 1, mittel: 1.1, hoch: 1.25 } as Record<string, number>,
    altitudeJazPenalty: { tief: 0, mittel: 0.1, hoch: 0.2 } as Record<string, number>, // nur Luft/Wasser
    hotWaterRange: [600, 800, 1000] as [number, number, number], // kWh pro Person und Jahr
    plannedRenovationFactor: [0.7, 0.85] as [number, number],
    plausibleKwhPerM2: [15, 350] as [number, number],
    jazCurve: {
      luft: [[35, 3.5], [45, 3.0], [55, 2.6], [65, 2.2]],
      erdsonde: [[35, 4.6], [45, 4.0], [55, 3.4], [65, 2.9]],
    } as Record<'luft' | 'erdsonde', [number, number][]>,
    jazSpread: 0.3,
    // Investitionsrahmen WP: Platzhalter, NICHT veröffentlicht, solange nicht von Halora bestätigt.
    pricesVerified: true, // Richtpreise der Geschäftsleitung vom 22.10.2026
  },
};

const M = MODEL_ASSUMPTIONS;
const OFFERS_2026 = 'Offerten 2026';

export const ASSUMPTION_META: Record<string, AssumptionMeta> = {
  vat: { value: A.vat, source: 'ESTV, MWST-Normalsatz', stichtag: '2026-01-01', verified: true },
  pvPricePoints: { value: A.pvPricePoints, source: 'Offerten 2026, Mediane je Grössenklasse, interpoliert', stichtag: '2026-10-22', verified: true, note: 'Streuung je Dach ±15–25 %' },
  pronovo: { value: PRONOVO, source: PRONOVO.quelle, stichtag: '2026-12-29', verified: true, note: 'bis 31.03.2027 und ab 01.04.2027 (Inbetriebnahme); ab 2 kWp; src/lib/foerder.ts' },
  batteryPerKwh: { value: A.batteryPerKwh, source: 'Offerten 2026, lineare Anpassung (61 Speicher mit PV)', stichtag: '2026-10-22', verified: true, note: 'inkl. Montage/MWST' },
  batteryFixed: { value: A.batteryFixed, source: 'Offerten 2026', stichtag: '2026-10-22', verified: true },
  yieldDefault: { value: A.yieldDefault, source: 'Offerten 2026 (Median 1 059 kWh/kWp)', stichtag: '2026-10-22', verified: true },
  lifetime: { value: A.lifetime, source: 'Eturnity-Parameter in Offerten 2026', stichtag: '2026-10-06', verified: true },
  priceInflation: { value: A.priceInflation, source: 'Eturnity-Parameter in Offerten 2026', stichtag: '2026-10-06', verified: true },
  maintenanceShare: { value: A.maintenanceShare, source: 'Eturnity-Parameter in Offerten 2026', stichtag: '2026-10-06', verified: true },
  taxRate: { value: A.taxRate, source: 'Annahme in allen Offerten 2026', stichtag: '2026-10-06', verified: true, note: 'individuell stark verschieden' },
  priceScenarios: { value: A.priceScenarios, source: 'mittel: CH-Mittelwert 27.2 Rp./kWh (Eturnity-Offerten 2026); tief/hoch: Modellannahme', stichtag: '2026-10-22', verified: false, note: 'TODO(DS): tief/hoch mit ElCom-Tarifen 2027 abgleichen' },
  feedIn: { value: A.feedIn, source: 'Broschüre 2026: Rückvergütung zum Marktpreis', stichtag: '2026-10-21', verified: false, note: 'je nach Netzbetreiber' },
  fuel: { value: A.fuel, source: 'Modellannahme Brennstoffpreise', stichtag: '2026-10-21', verified: false, note: 'TODO(DS): aktuelle Heizöl-/Gaspreise prüfen' },
  heatDemandByEra: { value: A.heatDemandByEra, source: 'Richtwerte Wärmebedarf nach Baujahr', stichtag: '2026-10-21', verified: false },
  hotWaterPerPerson: { value: A.hotWaterPerPerson, source: 'Richtwert Warmwasser', stichtag: '2026-10-21', verified: false },
  jaz: { value: A.jaz, source: 'Broschüre 2026 / Richtwerte', stichtag: '2026-10-21', verified: false },
  hpCost: { value: A.hpCost, source: 'Richtpreise Halora (inkl. MWST, Montage, Demontage Altanlage)', stichtag: '2026-10-22', verified: true, note: 'ohne Förderung' },
  pvMonthly: { value: M.pvMonthly, source: 'Messwerte einer Referenzanlage', stichtag: '2026-10-21', verified: true },
  batteryModel: { value: M.battery, source: 'Datenblätter LFP / Offerte 200007.1 (Notstrom-Zusatz) / Modellannahmen', stichtag: '2026-10-12', verified: false },
  heatModel: { value: M.heat, source: 'Modellannahmen (JAZ-Kurve, Sanierungs-/Höhenfaktoren)', stichtag: '2026-10-21', verified: false, note: 'TODO(DS): mit WP-Partner plausibilisieren' },
};

// ===========================================================================
// 3. Szenarien & Bandbreiten
// ---------------------------------------------------------------------------

export type ScenarioKey = 'conservative' | 'medium' | 'optimistic';
export const SCENARIO_KEYS: ScenarioKey[] = ['conservative', 'medium', 'optimistic'];

/**
 * Szenarien für Bandbreiten. Konservativ = tiefer Strompreis, keine Teuerung, 8 % weniger Ertrag;
 * Optimistisch = hoher Strompreis, 5 % mehr Ertrag. Rückvergütung bleibt konstant (A.feedIn).
 */
export const SCENARIOS: Record<ScenarioKey, { priceKey: keyof typeof A.priceScenarios; price: number; priceInflation: number; yieldFactor: number }> = {
  conservative: { priceKey: 'tief', price: A.priceScenarios.tief, priceInflation: 0, yieldFactor: 0.92 },
  medium: { priceKey: 'mittel', price: A.priceScenarios.mittel, priceInflation: A.priceInflation, yieldFactor: 1 },
  optimistic: { priceKey: 'hoch', price: A.priceScenarios.hoch, priceInflation: A.priceInflation, yieldFactor: 1.05 },
};

export interface Range { low: number; mid: number; high: number }

/** Bandbreite aus drei Werten, sortiert (low ≤ mid ≤ high). */
export function mkRange(a: number, b: number, c: number): Range {
  const s = [a, b, c].sort((x, y) => x - y);
  return { low: s[0], mid: s[1], high: s[2] };
}

/** Führt fn für alle drei Szenarien aus. */
export function byScenario<T>(fn: (s: (typeof SCENARIOS)[ScenarioKey], key: ScenarioKey) => T): Record<ScenarioKey, T> {
  return { conservative: fn(SCENARIOS.conservative, 'conservative'), medium: fn(SCENARIOS.medium, 'medium'), optimistic: fn(SCENARIOS.optimistic, 'optimistic') };
}

/** Rundet auf eine «ehrliche» Schrittweite (z. B. 100 CHF, 50 kWh) – gegen Scheinpräzision. */
export function roundTo(n: number, step: number) {
  if (!isFinite(n) || step <= 0) return 0;
  return Math.round(n / step) * step;
}

/** Bandbreite runden. */
export const roundRange = (r: Range, step: number): Range => ({ low: roundTo(r.low, step), mid: roundTo(r.mid, step), high: roundTo(r.high, step) });

/** Zahl prüfen: nicht-numerisch/leer → fallback, sonst auf [min, max] begrenzen. */
export function sanitize(v: unknown, min: number, max: number, fallback: number) {
  const n = typeof v === 'string' ? (v.trim() === '' ? NaN : Number(v.replace(',', '.'))) : typeof v === 'number' ? v : NaN;
  if (!isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** solarEconomics() in drei Szenarien (Strompreis + Ertrag variiert). Für B1 (Solarrechner/Energie-Check). */
export function solarScenarios(input: SolarInput) {
  const y = input.yieldPerKwp ?? A.yieldDefault;
  return byScenario((s) => solarEconomics({ ...input, priceScenario: s.priceKey, yieldPerKwp: y * s.yieldFactor }));
}

// ===========================================================================
// 4. Speicher-Modell
// ---------------------------------------------------------------------------
// Repräsentativer Tag je Monat:
//   PV_d    = kWp · Ertrag · Monatsanteil / Tage
//   Last_d  = Haushalt_m + WP_m + EV_m (je Monat / Tage), aufgeteilt in Tag (Solarstunden) und Rest
//   direkt  = Gleichzeitigkeit · min(PV_d, Taglast_d)
//   Überschuss = PV_d − direkt;  Restlast = Last_d − direkt
//   U_eff   = Nennkapazität · nutzbar · (1 − Reserve) · mittlere Alterung
//   ladbar  = min(Überschuss, Ladeleistung · Ladestunden)
//   entladen= Realismus (0.8) · min(U_eff, ladbar · η_rt, Restlast, Entladeleistung · Entladestunden)
//   Eigenverbrauch = direkt + entladen / η_rt ;  Autarkie = (direkt + entladen) / Last
// Wirtschaftlichkeit Speicher (nicht diskontiert, über min(15 J., Zyklenleben)):
//   Mehrersparnis/Jahr = entladen · Strompreis − (entladen / η_rt) · Rückvergütung − Unterhalt
//   Netto = Σ Mehrersparnis (mit Teuerung je Szenario) − Investition

export type LoadProfile = 'tag' | 'typisch' | 'abend';
export type BackupWish = 'none' | 'notstrom' | 'ersatzstrom';

export interface BatteryInput {
  kwp: number;
  yieldPerKwp?: number;
  consumption: number; // kWh/a Haushalt ohne WP/E-Auto
  profile?: LoadProfile;
  hp?: boolean; hpKwh?: number; // WP-Strom kWh/a
  ev?: boolean; evKm?: number; evDaytime?: boolean;
  powerKw?: number; // Lade-/Entladeleistung
  backup?: BackupWish;
  existingPv?: boolean;
}

type CleanBatteryInput = BatteryInput & { kwp: number; consumption: number; yieldPerKwp: number; powerKw: number };

function batteryYear(inp: CleanBatteryInput, nominal: number, yieldPerKwp: number) {
  const B = M.battery;
  const prof = M.profiles[inp.profile ?? 'typisch'] ?? M.profiles.typisch;
  const pvSum = M.pvMonthly.reduce((a, b) => a + b, 0);
  const loadSum = M.loadMonthly.reduce((a, b) => a + b, 0);
  const hpKwh = inp.hp ? sanitize(inp.hpKwh, 0, 100000, Math.round(18000 / A.jaz.luft)) : 0;
  const evKwh = inp.ev ? (sanitize(inp.evKm, 0, 100000, 15000) * A.evKwhPer100km) / 100 : 0;
  const evDay = inp.evDaytime ? M.evDayShareSmart : M.evDayShareEvening;
  const reserve = inp.backup && inp.backup !== 'none' ? B.reserveBackup : B.reserve;
  const usable = nominal * B.usableShare;
  const ueff = usable * (1 - reserve) * B.ageingAvg;
  const p = inp.powerKw;
  let prod = 0, load = 0, direct = 0, delivered = 0;
  for (let m = 0; m < 12; m++) {
    const d = M.daysPerMonth[m];
    const pv = (inp.kwp * yieldPerKwp * M.pvMonthly[m]) / pvSum / d;
    const base = (inp.consumption * M.loadMonthly[m]) / loadSum / d;
    // WP: 25 % Warmwasser gleichmässig, 75 % Heizung nach Heizgradtagen
    const hp = (hpKwh * (0.25 / 12 + 0.75 * M.heatMonthly[m])) / d;
    const ev = evKwh / 365;
    const dayLoad = base * prof.day + hp * M.hpDayShare + ev * evDay;
    const total = base + hp + ev;
    const dir = M.simultaneity * Math.min(pv, dayLoad);
    const surplus = pv - dir;
    const rest = total - dir;
    const charge = Math.min(surplus, p * B.chargeHours);
    const out = nominal > 0 ? M.batteryRealism * Math.max(0, Math.min(ueff, charge * B.roundTrip, rest, p * B.dischargeHours)) : 0;
    prod += pv * d; load += total * d; direct += dir * d; delivered += out * d;
  }
  const selfUsed = direct + delivered / B.roundTrip;
  return {
    prod, load, direct, delivered, selfUsed,
    feedIn: prod - selfUsed,
    selfShare: prod > 0 ? selfUsed / prod : 0,
    autarky: load > 0 ? (direct + delivered) / load : 0,
    usable, ueff, cycles: ueff > 0 ? delivered / ueff : 0,
  };
}

/** Investition Speicher inkl. Montage/MWST (+ Notstrom-Zusatz, + Nachrüst-Zusatz). */
export function batteryCost(nominal: number, opts: { backup?: BackupWish; existingPv?: boolean } = {}) {
  if (!(nominal > 0)) return 0;
  const B = M.battery;
  return nominal * A.batteryPerKwh + A.batteryFixed + (opts.backup && opts.backup !== 'none' ? B.backupExtra : 0) + (opts.existingPv ? B.retrofitExtra : 0);
}

/**
 * Ehrliche Speicher-Einschätzung inkl. Grössenbereich und drei Szenarien.
 * Urteil: 'finanziell' wenn Netto (mittel) ≥ 10 % der Investition; 'unabhaengigkeit' wenn nicht, aber Autarkie +≥ 10 Pp. oder
 * Notstromwunsch bei ausreichendem Verbrauch; sonst 'eher-nicht'.
 * Kleiner Verbrauch (< 1500 kWh/a) oder kaum Überschuss (< 500 kWh/a) → immer 'eher-nicht'.
 */
export function batteryAssessment(raw: BatteryInput) {
  const B = M.battery;
  const inp: CleanBatteryInput = {
    ...raw,
    kwp: sanitize(raw.kwp, 0.5, 500, 10),
    consumption: sanitize(raw.consumption, 0, 200000, 4500),
    yieldPerKwp: sanitize(raw.yieldPerKwp ?? A.yieldDefault, 500, 1500, A.yieldDefault),
    powerKw: sanitize(raw.powerKw ?? B.defaultPowerKw, 1, 50, B.defaultPowerKw),
  };
  const base = byScenario((s) => batteryYear(inp, 0, inp.yieldPerKwp * s.yieldFactor));
  const evalSize = (nominal: number) => {
    const runs = byScenario((s) => batteryYear(inp, nominal, inp.yieldPerKwp * s.yieldFactor));
    const invest = batteryCost(nominal, inp);
    const econ = byScenario((s, k) => {
      const r = runs[k];
      const life = Math.min(B.calendarLife, r.cycles > 0 ? B.cycleLife / r.cycles : B.calendarLife);
      const lostFeedIn = (r.delivered / B.roundTrip) * A.feedIn;
      const upkeep = invest * B.maintenanceShare;
      const year1 = r.delivered * s.price - lostFeedIn - upkeep;
      let total = 0;
      for (let y = 1; y <= Math.floor(life); y++) total += r.delivered * s.price * Math.pow(1 + s.priceInflation, y - 1) - lostFeedIn - upkeep;
      total += (life - Math.floor(life)) * year1;
      return { year1, life, net: total - invest };
    });
    return { kwh: nominal, usable: nominal * B.usableShare, invest, runs, econ };
  };
  const options = B.sizes.map(evalSize);
  const total = base.medium.load;
  const maxDel = Math.max(...options.map((o) => o.runs.medium.delivered));
  const firstReaching = (f: number) => options.find((o) => o.runs.medium.delivered >= maxDel * f) ?? options[options.length - 1];
  const bestFin = options.reduce((a, b) => (b.econ.medium.net > a.econ.medium.net ? b : a), options[0]);
  const rec = bestFin.econ.medium.net >= 0 ? bestFin : firstReaching(0.8);
  const autarkyGain = rec.runs.medium.autarky - base.medium.autarky;
  const surplus = base.medium.prod - base.medium.direct;
  const tiny = total < 1500 || surplus < 500;
  const wantsBackup = !!inp.backup && inp.backup !== 'none';
  const verdict: BatteryVerdict = tiny ? 'eher-nicht'
    // «finanziell» nur mit klarem Überschuss (≥ 10 % der Investition im mittleren Szenario), nicht bei knapper Kostendeckung
    : rec.econ.medium.net >= rec.invest * 0.1 ? 'finanziell'
    : autarkyGain >= 0.1 || (wantsBackup && total >= 2500) ? 'unabhaengigkeit'
    : 'eher-nicht';
  const lo = firstReaching(0.6).kwh, hi = firstReaching(0.9).kwh;
  const sc = (k: ScenarioKey) => rec.econ[k];
  return {
    input: inp, base, options, rec, verdict, autarkyGain, tiny,
    sizeRange: [Math.min(lo, rec.kwh), Math.max(hi, rec.kwh)] as [number, number],
    extraSavingsYear: mkRange(sc('conservative').year1, sc('medium').year1, sc('optimistic').year1),
    netLifetime: mkRange(sc('conservative').net, sc('medium').net, sc('optimistic').net),
    selfShare: { without: base.medium.selfShare, with: rec.runs.medium.selfShare },
    autarky: { without: base.medium.autarky, with: rec.runs.medium.autarky },
    cycles: rec.runs.medium.cycles,
    lifeYears: rec.econ.medium.life,
    restLoadPerDay: (total - base.medium.direct) / 365,
    powerKw: inp.powerKw,
  };
}

// ===========================================================================
// 5. Wärmepumpen-Modell
// ---------------------------------------------------------------------------
// Wärmebedarf (Priorität): 1. realer Verbrauch (Heizöl l · 10 kWh/l · η, Gas kWh · η, Elektro kWh · η), ±5 %
//                          2. Fläche · kWh/m²(Baujahr) · Sanierungsfaktor · Höhenfaktor, ±20 %
//   + Warmwasser Personen · 600–1000 kWh (bei Schätzung immer, bei Messung nur wenn nicht enthalten).
//   Unplausible Messwerte (< 15 oder > 350 kWh/m²) → Rückfall auf Schätzung + Hinweis.
// Vorlauftemperatur: Fussboden 35 °C, gemischt 45 °C, Radiatoren 45–60 °C je Baujahr/Sanierung.
// JAZ: lineare Interpolation der Kurve (Luft/Erdsonde) bei Vorlauftemperatur, ±0.3, Luft − Höhenabschlag.
// Heizleistung = Wärme / 2000 Volllaststunden. Strom = Wärme / JAZ.
// Betriebskosten = Strom · ((1 − s) · Preis + s · Rückvergütung), Preis tief…hoch;
// Solaranteil s = min(0.35, 0.12 + kWp · 0.012) (wie heatPump()).

export type HpEmitters = 'fussboden' | 'radiatoren' | 'gemischt';
export type HpRenovation = 'unsaniert' | 'teilsaniert' | 'saniert';
export type Altitude = 'tief' | 'mittel' | 'hoch';
export type YesNoUnknown = 'ja' | 'nein' | 'unbekannt';
export type HpCurrent = 'oel' | 'gas' | 'elektro' | 'andere';
export type HpSystemStatus = 'geeignet' | 'bedingt' | 'pruefen' | 'nicht-moeglich';
export type HpCheck = 'heizlast' | 'elektro' | 'foerderung' | 'standort' | 'bohrung' | 'heizkoerper' | 'sanierung' | 'verbrauch' | 'warmwasser';

export interface HeatPumpAssessmentInput {
  area: number;
  era: keyof typeof ASSUMPTIONS.heatDemandByEra;
  renovation?: HpRenovation;
  current: HpCurrent;
  oilLiters?: number; gasKwh?: number; elecKwh?: number; // gemessener Heizenergieverbrauch pro Jahr
  includesHotWater?: boolean; // gemessener Verbrauch enthält Warmwasser (Standard: ja)
  emitters: HpEmitters;
  persons: number;
  altitude?: Altitude;
  plannedRenovation?: boolean;
  outdoorSpace?: 'gut' | 'eng' | 'unbekannt';
  borehole?: YesNoUnknown;
  pvKwp?: number;
}

/** Lineare Interpolation auf einer Stützpunktkurve [[x,y],…], Randwerte gehalten. */
export function interpolate(curve: [number, number][], x: number) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (x <= curve[i][0]) {
      const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return curve[curve.length - 1][1];
}

/** Vorlauftemperatur °C aus Wärmeabgabe, Baujahr und Sanierungsstand. */
export function flowTemperature(emitters: HpEmitters, era: string, renovation: HpRenovation = 'unsaniert') {
  if (emitters === 'fussboden') return 35;
  if (emitters === 'gemischt') return 45;
  if (renovation === 'saniert' || era === 'nach2010') return 45;
  if (era === 'vor1980') return renovation === 'teilsaniert' ? 55 : 60;
  return renovation === 'teilsaniert' ? 50 : 55;
}

/** Wärmebedarf pro Jahr als Bandbreite (kWh), inkl. Herkunft (gemessen vs. geschätzt). */
export function heatDemand(i: HeatPumpAssessmentInput) {
  const H = M.heat;
  const area = sanitize(i.area, 30, 5000, 150);
  const persons = Math.round(sanitize(i.persons, 1, 30, 3));
  const hw = H.hotWaterRange.map((x) => x * persons) as [number, number, number];
  const reno = H.renovation[i.renovation ?? 'unsaniert'] ?? 1;
  const alt = H.altitude[i.altitude ?? 'tief'] ?? 1;
  const est = area * (A.heatDemandByEra[i.era] ?? 110) * reno * alt;
  const estimated = mkRange(est * (1 - H.areaSpread) + hw[0], est + hw[1], est * (1 + H.areaSpread) + hw[2]);

  let fuelKwh = 0, effKey: string | null = null;
  const pos = (v?: number) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  if (i.current === 'oel' && pos(i.oilLiters)) { fuelKwh = pos(i.oilLiters) * A.fuel.oilKwhPerLiter; effKey = 'oel'; }
  if (i.current === 'gas' && pos(i.gasKwh)) { fuelKwh = pos(i.gasKwh); effKey = 'gas'; }
  if (i.current === 'elektro' && pos(i.elecKwh)) { fuelKwh = pos(i.elecKwh); effKey = 'elektro'; }
  if (effKey) {
    const [e0, e1, e2] = H.eff[effKey];
    const s = H.measuredSpread;
    const addHw = i.includesHotWater === false;
    const r = mkRange(fuelKwh * e0 * (1 - s) + (addHw ? hw[0] : 0), fuelKwh * e1 + (addHw ? hw[1] : 0), fuelKwh * e2 * (1 + s) + (addHw ? hw[2] : 0));
    const perM2 = r.mid / area;
    const [lo, hi] = H.plausibleKwhPerM2;
    if (perM2 >= lo && perM2 <= hi) return { range: r, basis: 'gemessen' as const, fuelKwh, plausible: true, area, persons };
    return { range: estimated, basis: 'geschaetzt' as const, fuelKwh: 0, plausible: false, area, persons };
  }
  return { range: estimated, basis: 'geschaetzt' as const, fuelKwh: 0, plausible: true, area, persons };
}

/** Jahresarbeitszahl als Bandbreite für Quelle und Vorlauftemperatur. */
export function jazRange(source: 'luft' | 'erdsonde', flow: number, altitude: Altitude = 'tief'): Range {
  const H = M.heat;
  const mid = interpolate(H.jazCurve[source], flow) - (source === 'luft' ? H.altitudeJazPenalty[altitude] ?? 0 : 0);
  return { low: Math.max(1.5, mid - H.jazSpread), mid, high: mid + H.jazSpread };
}

/** Kosten der heutigen Heizung pro Jahr (CHF) aus gemessenem Verbrauch bzw. Wärmebedarf. */
function currentHeatingCost(i: HeatPumpAssessmentInput, heat: number, fuelKwh: number) {
  const F = A.fuel;
  if (i.current === 'oel') return ((fuelKwh > 0 ? fuelKwh : heat / 0.85) / F.oilKwhPerLiter) * F.oilChfPerLiter;
  if (i.current === 'gas') return (fuelKwh > 0 ? fuelKwh : heat / 0.9) * F.gasChfPerKwh;
  if (i.current === 'elektro') return (fuelKwh > 0 ? fuelKwh : heat) * A.priceScenarios.mittel;
  return NaN; // 'andere' (Holz, Fernwärme …): keine verlässliche Vergleichsbasis
}

export function heatPumpAssessment(i: HeatPumpAssessmentInput) {
  const H = M.heat;
  const altitude = i.altitude ?? 'tief';
  const hd = heatDemand(i);
  const heat = hd.range;
  const flow = flowTemperature(i.emitters, i.era, i.renovation);
  const kwOf = (h: number) => Math.max(2, h / A.fullLoadHours);
  const kw: Range = { low: kwOf(heat.low), mid: kwOf(heat.mid), high: kwOf(heat.high) };
  const solarShare = i.pvKwp && i.pvKwp > 0 ? Math.min(0.35, 0.12 + i.pvKwp * 0.012) : 0;
  const old = currentHeatingCost(i, heat.mid, hd.fuelKwh);
  const perSource = (src: 'luft' | 'erdsonde') => {
    const jaz = jazRange(src, flow, altitude);
    const elec: Range = { low: heat.low / jaz.high, mid: heat.mid / jaz.mid, high: heat.high / jaz.low };
    const eff = (p: number) => (1 - solarShare) * p + solarShare * A.feedIn;
    const cost: Range = { low: elec.low * eff(A.priceScenarios.tief), mid: elec.mid * eff(A.priceScenarios.mittel), high: elec.high * eff(A.priceScenarios.hoch) };
    const savings: Range | null = isFinite(old) ? { low: old - cost.high, mid: old - cost.mid, high: old - cost.low } : null;
    return { jaz, elec, cost, savings };
  };

  const borehole = i.borehole ?? 'unbekannt';
  const space = i.outdoorSpace ?? 'unbekannt';
  const status: Record<'luft' | 'erdsonde' | 'wasser', HpSystemStatus> = {
    luft: flow > 55 || space === 'eng' ? 'bedingt' : 'geeignet',
    erdsonde: borehole === 'nein' ? 'nicht-moeglich' : borehole === 'unbekannt' ? 'pruefen' : flow > 55 ? 'bedingt' : 'geeignet',
    wasser: 'pruefen', // Grundwasser: nur wo die Nutzung bewilligt werden kann – immer Abklärung
  };
  const anySuitable = status.luft === 'geeignet' || status.erdsonde === 'geeignet';
  const overall: 'infrage' | 'abklaerung' | 'massnahmen' =
    flow >= 60 && !i.plannedRenovation ? 'massnahmen' : anySuitable && flow <= 50 ? 'infrage' : 'abklaerung';

  const checks: HpCheck[] = ['heizlast', 'standort', 'elektro', 'foerderung'];
  if (status.erdsonde !== 'nicht-moeglich') checks.push('bohrung');
  if (i.emitters !== 'fussboden') checks.push('heizkoerper');
  if (i.plannedRenovation) checks.push('sanierung');
  if (hd.basis === 'geschaetzt') checks.push('verbrauch');
  checks.push('warmwasser');

  const [f0, f1] = H.plannedRenovationFactor;
  const afterRenovation: Range | null = i.plannedRenovation ? { low: heat.low * f0, mid: heat.mid * (f0 + f1) / 2, high: heat.high * f1 } : null;
  // TODO(DS): Investitionsrahmen erst nach Preisfreigabe (MODEL_ASSUMPTIONS.heat.pricesVerified) anzeigen
  const invest = H.pricesVerified ? A.hpCost : null;

  return {
    heat, basis: hd.basis, plausible: hd.plausible, flow, kw, solarShare,
    luft: perSource('luft'), erdsonde: perSource('erdsonde'),
    oldCost: isFinite(old) ? old : null, status, overall, checks, afterRenovation, invest,
  };
}

// ===========================================================================
// 6. Quellenangaben für die Oberfläche (DE/FR): «Wert – Quelle · Stichtag»
// ---------------------------------------------------------------------------

const SRC_TEXT: Record<string, { de: [string, string]; fr: [string, string] }> = {
  priceScenarios: { de: ['Strompreis Bezug 0.25 / 0.27 / 0.38 CHF/kWh', 'Mittelwert wie in unseren Offerten (CH-Mittelwert), tief/hoch als Bandbreite'], fr: ['Prix d’achat de l’électricité 0,25 / 0,27 / 0,38 CHF/kWh', 'hypothèse de modèle, vérifiée avec les tarifs ElCom'] },
  feedIn: { de: ['Rückvergütung 0.07 CHF/kWh', 'Marktpreis-Niveau je nach Netzbetreiber'], fr: ['Rétribution 0,07 CHF/kWh', 'niveau du prix du marché selon brochure 2026, variable selon le gestionnaire de réseau'] },
  pronovo: { de: [`Pronovo ab 2 kWp: bis 31.3.2027 ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross}, ab 1.4.2027 ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWp`, 'Bundesrat 25.11.2026, massgebend ist pronovo.ch'], fr: [`Pronovo dès 2 kWc : jusqu’au 31.3.2027 ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross}, dès le 1.4.2027 ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWc`, 'Conseil fédéral 25.11.2026, pronovo.ch fait foi'] },
  pvPricePoints: { de: ['PV-Preis pro kWp', 'Offerten 2026, interpoliert'], fr: ['Prix PV par kWc', 'offres 2026, interpolé'] },
  batteryPerKwh: { de: [`Speicherpreis ${A.batteryPerKwh} CHF/kWh + ${num(A.batteryFixed, 'de')} CHF inkl. MWST`, 'Speicher-Offerten 2026'], fr: [`Prix batterie ${A.batteryPerKwh} CHF/kWh + ${num(A.batteryFixed, 'fr')} CHF TTC`, '61 offres de batterie Halora 2026'] },
  batteryModel: { de: ['Speichermodell (nutzbare Kapazität, Verluste, Zyklen)', 'Datenblätter LFP und Modellannahmen'], fr: ['Modèle de batterie (capacité utile, pertes, cycles)', 'fiches techniques LFP et hypothèses de modèle'] },
  fuel: { de: ['Heizöl 1.15 CHF/l, Erdgas 0.14 CHF/kWh', 'Modellannahme Brennstoffpreise'], fr: ['Mazout 1,15 CHF/l, gaz 0,14 CHF/kWh', 'hypothèse de modèle pour les prix des combustibles'] },
  heatDemandByEra: { de: ['Wärmebedarf nach Baujahr', 'Richtwerte, ersetzen keine Heizlastberechnung'], fr: ['Besoin de chaleur selon l’année de construction', 'valeurs indicatives, ne remplacent pas un calcul de puissance'] },
  heatModel: { de: ['JAZ-Kurve, Sanierungs- und Höhenfaktoren', 'Modellannahmen, mit WP-Partner zu plausibilisieren'], fr: ['Courbe COP, facteurs de rénovation et d’altitude', 'hypothèses de modèle, à valider avec le partenaire PAC'] },
  taxRate: { de: ['Grenzsteuersatz', 'Annahme in unseren Offerten 2026 (25 %), individuell verschieden'], fr: ['Taux marginal d’imposition', 'hypothèse de nos offres 2026 (25 %), variable selon la situation'] },
};

/** Quellenzeile für die Oberfläche: «Wert – Quelle · Stichtag TT.MM.JJJJ (Richtwert)». */
export function sourceNote(key: string, lang: 'de' | 'fr') {
  const m = ASSUMPTION_META[key];
  const t = SRC_TEXT[key]?.[lang];
  if (!m || !t) return '';
  const [y, mo, d] = m.stichtag.split('-');
  const date = `${d}.${mo}.${y}`;
  const flag = m.verified ? '' : lang === 'de' ? ' · Richtwert' : ' · valeur indicative';
  return `${t[0]}, ${t[1]} · ${lang === 'de' ? 'Stichtag' : 'état au'} ${date}${flag}`;
}

/** Annahmen als Liste für den PDF-Bericht ({ label, value, source, date }). */
export function assumptionItems(keys: string[], lang: 'de' | 'fr') {
  return keys.filter((k) => ASSUMPTION_META[k] && SRC_TEXT[k]).map((k) => {
    const m = ASSUMPTION_META[k];
    const [label, source] = SRC_TEXT[k][lang];
    const [y, mo, d] = m.stichtag.split('-');
    return {
      label, source, date: `${d}.${mo}.${y}`,
      value: m.verified ? (lang === 'de' ? 'belegt' : 'documenté') : (lang === 'de' ? 'Richtwert' : 'valeur indicative'),
      url: k === 'pronovo' ? 'https://pronovo.ch' : undefined,
    };
  });
}
