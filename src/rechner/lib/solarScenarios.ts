// Solar-Bandbreiten für Energie-Check und Solarrechner: konservativ / mittel / optimistisch.
// Keine Scheinpräzision: jede Kennzahl als Spanne, das mittlere Szenario als Orientierung.
// Bausteine (Preis/kWp, Pronovo, Eigenverbrauch, Last) kommen aus energy.ts – hier nur die Kombination
// mit Dach-Bandbreite (summarizeRoof: kwpLow–kwp), frei wählbarem Strompreis und Einspeisetarif,
// Wechselrichterersatz, Leistungsverlust und Unterhalt.

import { ANNAHMEN } from '../../lib/annahmen';
import {
  ASSUMPTIONS as A, TOOL_ASSUMPTIONS, householdLoad, num, pronovoSubsidy, pvPricePerKwp, selfConsumption, type Household,
} from './energy';
import { LAYOUT } from './roofLayout';
import { PRONOVO } from '../../lib/foerder';

type Lang = 'de' | 'fr';

/** Anlagenpreis Betrieb CHF/kWp exkl. MWST: Marktpreis nach BFE-Kostenkurve (src/lib/annahmen.ts, preise.betrieb). */
export const betriebPvProKwp = (kwp: number) => {
  if (!(kwp > 0)) return 0;
  return Math.min(...ANNAHMEN.preise.betrieb.kurve.map(([a, b]) => a * kwp + b)) / kwp;
};
/** Anlagenpreis CHF/kWp exkl. MWST: Haushalt eigene Staffel (Offerten 2026), Betrieb Marktpreis BFE */
/** Haushalt: bis 30 kWp eigene Staffel, 30–50 kWp linear zur BFE-Kurve, darüber Kurve (ANNAHMEN.preise.betrieb.uebergang) */
export const haushaltPvProKwp = (kwp: number) => {
  const [u0, u1] = ANNAHMEN.preise.betrieb.uebergang;
  if (kwp <= u0) return pvPricePerKwp(kwp);
  if (kwp >= u1) return betriebPvProKwp(kwp);
  const w = (kwp - u0) / (u1 - u0);
  return (1 - w) * pvPricePerKwp(kwp) + w * betriebPvProKwp(kwp);
};
export const anlagePreisProKwp = (kwp: number, business?: boolean) => (business ? betriebPvProKwp(kwp) : haushaltPvProKwp(kwp));

/** Strompreis Betrieb exkl. MWST nach Jahresverbrauch: ElCom-Median 2027 C2 bis 100'000 kWh, darüber C3 (src/lib/annahmen.ts). */
export const betriebPreis = (verbrauchKwh: number) => {
  const b = ANNAHMEN.tarife.betrieb;
  return verbrauchKwh > b.grenzeKwh ? b.c3 : b.c2;
};

export const SOLAR = {
  stand: { de: ANNAHMEN.stand.de, fr: ANNAHMEN.stand.fr },
  version: ANNAHMEN.version,
  // Standardwerte, vom Nutzer änderbar (CHF/kWh)
  price: A.priceScenarios.mittel,
  feedIn: A.feedIn,
  // Strompreis-Szenarien relativ zum gewählten Preis (Verhältnis tief/mittel bzw. hoch/mittel aus energy.ts)
  priceFactor: { konservativ: A.priceScenarios.tief / A.priceScenarios.mittel, mittel: 1, optimistisch: A.priceScenarios.hoch / A.priceScenarios.mittel },
  limits: { price: [0, 2] as [number, number], feedIn: [0, 1] as [number, number] },
  // Wechselrichterersatz: einmal nach ~13 Jahren (Lebensdauer 10–15 J. laut Broschüre 2026).
  // Kosten je Wechselrichter bis 20 kW exkl. MWST: Gerät 1 219.20 (Offerte 200007.1, 12.10.2026)
  // + Demontage alt/Montage neu 650.– + AC-Anschluss Elektriker 780.– (Ansätze A. Meyer, 22.10.2026).
  inverter: { year: 13, unitKw: 20, costExVat: 1219.2 + 650 + 780 },
  batteryReplaceYear: 16,
  batteryReplaceShare: 0.7,
  pronovoDeadline: '31.03.2027',
  pronovoFrom: '01.04.2027',
  // ab dieser Grösse zeigt der Rechner zusätzlich «Kauf prüfen» / «Contracting prüfen»; gerechnet wird weiter nach Gebäudetyp (Prüfung 30.12.2026, A02)
  businessKwp: 50,
  // ab dieser Grösse ist der Preis ein Indikativpreis, den Halora prüft (Entscheid Chris 30.12.2026)
  indikativKwp: 150,
  // bis hier ist die Marktpreis-Kurve mit einer Spanne belegt (BFE-Studie: mittlere Hälfte 100–300 kW)
  kurveBelegtKwp: 300,
  // darüber kein Preis, nur Grösse und Ertrag: über rund 1'000 kW trägt die Kurve nicht mehr (Entscheid Chris 30.12.2026, war 300)
  grossKwp: 1000,
  // Szenarien ändern nur Annahmen, nie die Anlagengrösse: Ertrag, Strompreis, Rückliefertarif
  yieldFactor: { konservativ: 0.93, optimistisch: 1.04 },
  feedInFactor: { konservativ: 0.7, optimistisch: 1 },
  smallKwp: TOOL_ASSUMPTIONS.minKwp, // darunter: individuelle Offerte, Fixkosten dominieren
  largeKwp: 100,
};

export type ScenarioKey = 'konservativ' | 'mittel' | 'optimistisch';
export const SCENARIO_KEYS: ScenarioKey[] = ['konservativ', 'mittel', 'optimistisch'];

export interface RangeInput {
  /** konservative Leistung (z. B. summarizeRoof().kwpLow) */
  kwpLow: number;
  /** wahrscheinliche Leistung (summarizeRoof().kwp oder Eingabe) */
  kwp: number;
  /** spezifischer Ertrag kWh/kWp (wahrscheinlich / konservativ) */
  yieldPerKwp: number;
  yieldLow?: number;
  household: Household;
  battery?: number; // kWh
  price?: number; // CHF/kWh Netzbezug (mittleres Szenario)
  feedIn?: number; // CHF/kWh Rückvergütung
  existingBuilding?: boolean;
  /** Betrieb/Gewerbe: Verbrauchslogik für Betriebe, kein privater Steuerabzug */
  business?: boolean;
  typ?: 'efh' | 'mfh' | 'betrieb';
  /** Inbetriebnahme: bis 31.3.2027, ab 1.4.2027 oder noch offen (dann rechnen wir mit dem tieferen Satz und zeigen beide) */
  periode?: 'bis' | 'ab' | 'offen';
}

export interface ScenarioResult {
  key: ScenarioKey;
  kwp: number; yieldPerKwp: number; price: number; feedIn: number;
  prod: number; load: number; selfUsed: number; feedInKwh: number; selfShare: number; autarky: number;
  pvCost: number; batteryCost: number; invest: number; subsidy: number; subsidyBis: number; subsidyAb: number; tax: number; net: number;
  maintenance: number; inverterCost: number;
  year1: number; payback: number | null; gain: number; series: number[]; co2: number; pricePerKwp: number;
}

const clamp = (x: number, [lo, hi]: [number, number]) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo);
const pos = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0);

/** Ersatzkosten Wechselrichter inkl. MWST, bei Betrieben exkl. MWST (ein Gerät je angefangene 20 kW). */
export function inverterReplacementCost(kwp: number, business = false) {
  if (kwp <= 0) return 0;
  return Math.ceil(kwp / SOLAR.inverter.unitKw) * SOLAR.inverter.costExVat * (business ? 1 : 1 + A.vat);
}

/** Wirtschaftlichkeit eines Szenarios (gleiche Logik wie energy.solarEconomics, plus freie Tarife und Wechselrichterersatz). */
export function runScenario(key: ScenarioKey, p: { kwp: number; yieldPerKwp: number; price: number; feedIn: number; household: Household; battery: number; existingBuilding: boolean; typ?: 'efh' | 'mfh' | 'betrieb'; business?: boolean; periode?: 'bis' | 'ab' | 'offen' }): ScenarioResult {
  const kwp = pos(p.kwp), yieldPerKwp = pos(p.yieldPerKwp), price = pos(p.price), feedIn = pos(p.feedIn), battery = pos(p.battery);
  const load = householdLoad(p.household);
  const prod = kwp * yieldPerKwp;
  const sc = selfConsumption(prod, load.total, battery, { ev: p.household.ev || p.household.evInBase, hp: load.hp > 0 || p.household.hpInBase, business: p.business, typ: p.typ });
  // Betrieb: Eigenverbrauch als Spanne je Szenario (EnergieSchweiz-Messungen liegen unter dem Modell)
  const evF = p.business ? ANNAHMEN.betriebEigenverbrauch[key] : 1;
  const selfUsed = Math.max(0, Math.min(prod, sc.total * evF));
  // Betriebe rechnen exkl. MWST (Vorsteuerabzug), passend zum Strompreis exkl. MWST; Haushalte inkl. MWST
  const pvCost = kwp > 0 ? kwp * anlagePreisProKwp(kwp, p.business) * (p.business ? 1 : 1 + A.vat) : 0;
  const batteryCost = battery > 0 ? (battery * A.batteryPerKwh + A.batteryFixed) / (p.business ? 1 + A.vat : 1) : 0;
  const invest = pvCost + batteryCost;
  const subsidyBis = pronovoSubsidy(kwp, 'bis'), subsidyAb = pronovoSubsidy(kwp, 'ab');
  const subsidy = p.periode === 'ab' ? subsidyAb : subsidyBis;
  // privater Steuerabzug nur bei Wohnhäusern im Bestand, nicht bei Betrieben
  const tax = p.existingBuilding && !p.business ? Math.max(0, invest - subsidy) * A.taxRate : 0;
  const net = invest - subsidy - tax;
  const maintenance = invest * A.maintenanceShare;
  const inverterCost = inverterReplacementCost(kwp, p.business);

  let cum = -net, payback: number | null = null, total = 0;
  const series: number[] = [];
  for (let y = 1; y <= A.lifetime; y++) {
    const deg = Math.pow(1 - A.degradation, y - 1);
    const inf = Math.pow(1 + ANNAHMEN.teuerung[key], y - 1);
    const cash = (selfUsed * price * inf + (prod - selfUsed) * feedIn) * deg - maintenance;
    const replace = (battery > 0 && y === SOLAR.batteryReplaceYear ? batteryCost * SOLAR.batteryReplaceShare : 0)
      + (y === SOLAR.inverter.year ? inverterCost : 0);
    const prev = cum;
    cum += cash - replace;
    total += cash - replace;
    if (payback === null && invest > 0 && cum >= 0) payback = prev >= 0 ? y - 1 : y - 1 + -prev / (cum - prev);
    series.push(cum);
  }
  const year1 = selfUsed * price + (prod - selfUsed) * feedIn - maintenance;
  return {
    key, kwp, yieldPerKwp, price, feedIn,
    prod, load: load.total, selfUsed, feedInKwh: prod - selfUsed,
    selfShare: prod ? selfUsed / prod : 0, autarky: load.total ? Math.min(1, selfUsed / load.total) : 0,
    pvCost, batteryCost, invest, subsidy, subsidyBis, subsidyAb, tax, net, maintenance, inverterCost,
    year1, payback, gain: total - net, series, co2: (prod * A.co2.grid) / 1000, pricePerKwp: kwp > 0 ? anlagePreisProKwp(kwp, p.business) : 0,
  };
}

export interface Span { low: number; mid: number; high: number }
export interface SolarRange {
  scenarios: Record<ScenarioKey, ScenarioResult>;
  mid: ScenarioResult;
  kwp: Span; prod: Span; invest: Span; subsidy: Span; tax: Span; net: Span; year1: Span; gain: Span;
  selfShare: Span; autarky: Span; co2: Span;
  /** Amortisation in Jahren: low/high = kürzeste/längste, null = nicht innert Lebensdauer */
  payback: { low: number | null; mid: number | null; high: number | null };
  flags: { noRoof: boolean; small: boolean; large: boolean; noConsumption: boolean; neverPays: boolean; noSubsidy: boolean; business: boolean; gross: boolean; indikativ: boolean };
  periode: 'bis' | 'ab' | 'offen';
  /** Einmalvergütung je Stichtag (mittleres Szenario) */
  subsidyBis: number; subsidyAb: number;
}

/**
 * Drei Szenarien, immer mit derselben Anlage (Grösse ändert nie):
 * - konservativ: tieferer Ertrag (konservative Belegung bzw. −7 %), Strompreis × (tief/mittel), Rückliefertarif −30 %
 * - mittel: wahrscheinlicher Ertrag, gewählter Strompreis und Rückliefertarif
 * - optimistisch: Ertrag +4 %, Strompreis × (hoch/mittel), Rückliefertarif wie gewählt
 * Gibt null zurück, wenn keine Anlage möglich ist (kein Dach / 0 kWp).
 */
export function solarRange(inp: RangeInput): SolarRange | null {
  const kwp = pos(inp.kwp);
  if (kwp <= 0) return null;
  const kwpLow = Math.min(kwp, pos(inp.kwpLow) || kwp);
  const yMid = pos(inp.yieldPerKwp) || A.yieldDefault;
  const yLow = Math.min(yMid, pos(inp.yieldLow ?? yMid) || yMid);
  const feedIn = clamp(inp.feedIn ?? SOLAR.feedIn, SOLAR.limits.feedIn);
  // Prüfung 30.12.2026 (A02): nur der Gebäudetyp «Betrieb» rechnet als Betrieb; Haushalte wechseln bei 50 kWp nicht
  const business = !!inp.business;
  // Standardpreis: Haushalt inkl. MWST, Betrieb exkl. MWST nach Verbrauch (C2/C3). Eine eigene Angabe gilt unverändert.
  const ownPrice = inp.price !== undefined && Math.abs(inp.price - SOLAR.price) > 1e-9;
  const price = clamp(ownPrice ? inp.price! : business ? betriebPreis(inp.household.consumption) : SOLAR.price, SOLAR.limits.price);
  const periode = inp.periode ?? 'offen';
  const common = { household: inp.household, battery: pos(inp.battery ?? 0), existingBuilding: inp.existingBuilding ?? true, business, typ: inp.typ, periode, kwp };
  // konservativer Ertrag: wie die konservative Belegung (weniger gute Flächen) oder −7 %, aber mit derselben Anlagengrösse
  const yCons = Math.min(yLow, yMid * SOLAR.yieldFactor.konservativ);
  void kwpLow;
  const scenarios = {
    konservativ: runScenario('konservativ', { ...common, yieldPerKwp: yCons, price: price * SOLAR.priceFactor.konservativ, feedIn: feedIn * SOLAR.feedInFactor.konservativ }),
    mittel: runScenario('mittel', { ...common, yieldPerKwp: yMid, price, feedIn }),
    optimistisch: runScenario('optimistisch', { ...common, yieldPerKwp: yMid * SOLAR.yieldFactor.optimistisch, price: price * SOLAR.priceFactor.optimistisch, feedIn: feedIn * SOLAR.feedInFactor.optimistisch }),
  };
  const all = SCENARIO_KEYS.map((k) => scenarios[k]);
  const span = (f: (s: ScenarioResult) => number): Span => {
    const v = all.map(f);
    return { low: Math.min(...v), mid: f(scenarios.mittel), high: Math.max(...v) };
  };
  const pb = all.map((s) => s.payback ?? Infinity);
  const lo = Math.min(...pb), hi = Math.max(...pb);
  return {
    scenarios, mid: scenarios.mittel,
    kwp: span((s) => s.kwp), prod: span((s) => s.prod), invest: span((s) => s.invest), subsidy: span((s) => s.subsidy),
    tax: span((s) => s.tax), net: span((s) => s.net), year1: span((s) => s.year1), gain: span((s) => s.gain),
    selfShare: span((s) => s.selfShare), autarky: span((s) => s.autarky), co2: span((s) => s.co2),
    payback: { low: Number.isFinite(lo) ? lo : null, mid: scenarios.mittel.payback, high: Number.isFinite(hi) ? hi : null },
    flags: {
      noRoof: false,
      small: kwp < SOLAR.smallKwp,
      large: kwp > SOLAR.largeKwp,
      noConsumption: scenarios.mittel.load <= 0,
      neverPays: all.every((s) => s.payback === null),
      noSubsidy: scenarios.mittel.subsidyBis <= 0,
      business,
      gross: kwp > SOLAR.grossKwp,
      indikativ: kwp >= SOLAR.indikativKwp,
    },
    periode, subsidyBis: scenarios.mittel.subsidyBis, subsidyAb: scenarios.mittel.subsidyAb,
  };
}

/** Bandbreite der Anlagengrösse ohne Dachdaten (manuelle Eingabe): gleicher Hindernis-Abschlag wie die Dachanalyse. */
export const manualKwpLow = (kwp: number) => Math.round(pos(kwp) * LAYOUT.obstacleReserve * 10) / 10;

// ---------- Formatierung (DE/FR) ----------

const sep = (s: string, lang: Lang) => s.replace(/[’'   ]/g, lang === 'de' ? '’' : ' '); // FR: schmales geschütztes Leerzeichen (kein Umbruch in Zahlen)
/** Gerundete Zahl (Schritt) mit Tausendertrennzeichen. */
export const rounded = (n: number, step: number, lang: Lang) => sep(num(Math.round(n / step) * step, lang), lang);
/** CHF-Spanne, auf 100 gerundet: „CHF 18’400 – 22’900“ (gleiche Werte → ein Wert). */
export function chfSpan(s: Span | { low: number; high: number }, lang: Lang, step = 100) {
  const a = Math.round(s.low / step) * step, b = Math.round(s.high / step) * step;
  return a === b ? `CHF ${rounded(a, step, lang)}` : `CHF ${rounded(a, step, lang)}–${rounded(b, step, lang)}`;
}
export function numSpan(s: Span | { low: number; high: number }, lang: Lang, step = 100, d = 0) {
  const f = (x: number) => (d ? sep(num(x, lang, d), lang) : rounded(x, step, lang));
  const a = f(s.low), b = f(s.high);
  return a === b ? a : `${a}–${b}`;
}
export function pctSpan(s: Span, lang: Lang) {
  const a = Math.round(s.low * 100), b = Math.round(s.high * 100);
  return a === b ? `${a} %` : `${a}–${b} %`;
}

/** Amortisation als Bandbreite in ganzen Jahren, z. B. { range: 'ungefähr 10 bis 15 Jahre', mid: 'mittleres Szenario 12,3 Jahre' }. */
export function paybackText(p: SolarRange['payback'], lang: Lang, life = A.lifetime) {
  const de = lang === 'de';
  const y = de ? 'Jahre' : 'ans';
  // kaufmännisch runden: 11,9 Jahre sind 12, nicht 11
  const lo = p.low === null ? null : Math.max(1, Math.round(p.low));
  const hi = p.high === null ? null : Math.max(lo ?? 1, Math.round(p.high));
  let range: string;
  if (lo === null) range = de ? `nicht innert ${life} Jahren` : `pas dans les ${life} ans`;
  else if (hi === null) range = de ? `ab ungefähr ${lo} Jahren, im ungünstigen Fall über ${life} Jahre` : `dès environ ${lo} ans, au-delà de ${life} ans dans le cas défavorable`;
  else if (hi === lo) range = de ? `ungefähr ${lo} ${y}` : `environ ${lo} ${y}`;
  else range = de ? `ungefähr ${lo} bis ${hi} ${y}` : `environ ${lo} à ${hi} ${y}`;
  const mid = p.mid === null
    ? (de ? `mittleres Szenario: über ${life} Jahre` : `scénario moyen : plus de ${life} ans`)
    : (de ? `mittleres Szenario ${sep(num(p.mid, lang, 1), lang)} Jahre` : `scénario moyen ${sep(num(p.mid, lang, 1), lang)} ans`);
  const short = lo === null ? `> ${life}` : hi === null ? `${lo}–${life}+` : hi === lo ? `${lo}` : `${lo}–${hi}`;
  return { range, mid, short };
}

/** Einmalvergütung für die Anzeige: unter 2 kWp keine; Inbetriebnahme offen → beide Beträge; sonst der passende. */
export function subsidyText(r: SolarRange, lang: Lang) {
  const de = lang === 'de';
  if (r.flags.noSubsidy) return { value: de ? 'keine' : 'aucune', sub: de ? `erst ab ${PRONOVO.minKwp} kWp` : `seulement dès ${PRONOVO.minKwp} kWc` };
  const c = (x: number) => `CHF ${rounded(x, 100, lang)}`;
  if (r.periode === 'offen') return {
    value: `− ${c(r.subsidyBis)} / ${c(r.subsidyAb)}`,
    sub: de ? `Inbetriebnahme bis ${SOLAR.pronovoDeadline} / ab ${SOLAR.pronovoFrom}; gerechnet mit dem tieferen Betrag` : `mise en service jusqu’au ${SOLAR.pronovoDeadline} / dès le ${SOLAR.pronovoFrom} ; calcul avec le montant inférieur`,
  };
  return {
    value: '− ' + c(r.periode === 'ab' ? r.subsidyAb : r.subsidyBis),
    sub: de ? `Inbetriebnahme ${r.periode === 'ab' ? 'ab ' + SOLAR.pronovoFrom : 'bis ' + SOLAR.pronovoDeadline}, definitive Prüfung durch Pronovo` : `mise en service ${r.periode === 'ab' ? 'dès le ' + SOLAR.pronovoFrom : 'jusqu’au ' + SOLAR.pronovoDeadline}, examen définitif par Pronovo`,
  };
}

/**
 * Speicher-Vergleich (Rechner-Prüfung Punkt 14): dieselbe Anlage einmal ohne, einmal mit Speicher, mittleres Szenario.
 * Zeigt, was der Speicher zusätzlich bringt: mehr eigener Solarstrom, Autarkie, Ertrag pro Jahr, Mehrkosten, Wirkung auf den Gewinn.
 */
export function storageCompare(inp: RangeInput, kwh: number) {
  const ohne = solarRange({ ...inp, battery: 0 });
  const mit = solarRange({ ...inp, battery: kwh });
  if (!ohne || !mit || kwh <= 0) return null;
  const a = ohne.mid, b = mit.mid;
  const extraNet = b.net - a.net;
  const extraYear = b.year1 - a.year1;
  return {
    kwh,
    business: mit.flags.business,
    cost: b.batteryCost,
    extraNet,
    selfKwh: b.selfUsed - a.selfUsed,
    autarky: { ohne: a.autarky, mit: b.autarky },
    extraYear,
    gainDiff: b.gain - a.gain,
    // einfache Amortisation des Speichers: Mehrkosten nach Förderung/Steuern durch Mehrertrag im 1. Jahr
    payback: extraYear > 0 ? extraNet / extraYear : null,
  };
}

/** Zeilen für die Anzeige des Speicher-Vergleichs (Rechner und Bericht). */
export function storageRows(c: NonNullable<ReturnType<typeof storageCompare>>, lang: Lang) {
  const de = lang === 'de';
  const ch = (x: number) => `CHF ${rounded(Math.abs(x), 100, lang)}`;
  const pc = (x: number) => `${Math.round(x * 100)} %`;
  const life = A.lifetime;
  return [
    { label: de ? `Mehrkosten Speicher ${num(c.kwh, lang, c.kwh % 1 ? 1 : 0)} kWh` : `Surcoût batterie ${num(c.kwh, lang, c.kwh % 1 ? 1 : 0)} kWh`, value: '+ ' + ch(c.extraNet), sub: c.business ? (de ? `Rechnung ${ch(c.cost)} exkl. MWST` : `facture ${ch(c.cost)} hors TVA`) : (de ? `Rechnung ${ch(c.cost)}, nach Steuerabzug` : `facture ${ch(c.cost)}, après déduction fiscale`) },
    { label: de ? 'Mehr eigener Solarstrom' : 'Plus d’électricité solaire autoconsommée', value: `+ ${rounded(c.selfKwh, 100, lang)} kWh`, sub: de ? 'pro Jahr, statt ins Netz zu liefern' : 'par an, au lieu de l’injecter' },
    { label: de ? 'Autarkie' : 'Autarcie', value: `${pc(c.autarky.ohne)} → ${pc(c.autarky.mit)}`, sub: de ? 'ohne → mit Speicher' : 'sans → avec batterie' },
    { label: de ? 'Mehrertrag pro Jahr' : 'Gain supplémentaire par an', value: (c.extraYear >= 0 ? '+ ' : '− ') + `CHF ${rounded(Math.abs(c.extraYear), 10, lang)}`, sub: de ? 'gesparter Netzstrom minus entgangene Rücklieferung' : 'électricité réseau économisée moins injection perdue' },
    // Betriebe: kein Gewinn nach 25 Jahren (Prüfung 30.12.2026, A08), nur ob sich der Speicher rechnet
    c.business ? {
      label: de ? 'Speicher finanziell' : 'Batterie sur le plan financier',
      value: c.gainDiff > 0 && c.payback !== null && c.payback <= life ? (de ? `rechnet sich nach etwa ${Math.round(c.payback)} Jahren` : `rentable après env. ${Math.round(c.payback)} ans`) : (de ? 'rechnet sich nicht' : 'pas rentable'),
      sub: de ? `inkl. Ersatz nach ${SOLAR.batteryReplaceYear} Jahren` : `remplacement après ${SOLAR.batteryReplaceYear} ans compris`,
      total: true,
    } : {
      label: de ? `Wirkung auf den Gewinn nach ${life} Jahren` : `Effet sur le gain après ${life} ans`,
      value: (c.gainDiff >= 0 ? '+ ' : '− ') + ch(c.gainDiff),
      sub: c.gainDiff > 0 && c.payback !== null && c.payback <= life
        ? (de ? `Speicher rechnet sich nach etwa ${Math.round(c.payback)} Jahren (inkl. Ersatz nach ${SOLAR.batteryReplaceYear} Jahren)` : `la batterie est rentable après env. ${Math.round(c.payback)} ans`)
        : (de ? 'rechnet sich finanziell nicht; Gründe sind Unabhängigkeit und Notstrom' : 'pas rentable financièrement ; motifs : indépendance et courant de secours'),
      total: true,
    },
  ];
}

/** «Was zahle ich wirklich?»: Rechnungsbetrag, Einmalvergütung, Steuerersparnis, Nettokosten (mittleres Szenario). */
export function costBreakdown(r: SolarRange, lang: Lang) {
  const de = lang === 'de';
  const c = (x: number) => `CHF ${rounded(x, 100, lang)}`;
  const m = r.mid;
  const rows: { label: string; value: string; sub: string; total?: boolean }[] = [
    { label: r.flags.business ? (de ? 'Rechnungsbetrag exkl. MWST' : 'Montant de la facture hors TVA') : (de ? 'Rechnungsbetrag inkl. MWST' : 'Montant de la facture TVA comprise'), value: c(m.invest), sub: de ? 'zahlbar gemäss Zahlungsplan in der Offerte' : 'payable selon l’échéancier figurant dans l’offre' },
    {
      label: de ? 'Einmalvergütung Pronovo' : 'Rétribution unique Pronovo',
      value: r.flags.noSubsidy ? (de ? 'keine' : 'aucune') : '− ' + c(m.subsidy),
      sub: r.flags.noSubsidy ? (de ? `erst ab ${PRONOVO.minKwp} kWp` : `seulement dès ${PRONOVO.minKwp} kWc`)
        : (de ? 'kommt nach der Anmeldung, meist innert einiger Monate' : 'versée après l’annonce, en général en quelques mois')
          + (r.periode === 'offen' && r.subsidyAb !== r.subsidyBis ? (de ? `; ab ${SOLAR.pronovoFrom} ${c(r.subsidyAb)}` : ` ; dès le ${SOLAR.pronovoFrom} ${c(r.subsidyAb)}`) : ''),
    },
    {
      label: de ? 'Mögliche Steuerersparnis' : 'Économie d’impôts possible',
      value: m.tax > 0 ? '− ' + c(m.tax) : (de ? 'nicht eingerechnet' : 'non comptée'),
      sub: m.tax > 0 ? (de ? 'mit der nächsten Steuererklärung, je nach Kanton und Einkommen' : 'avec la prochaine déclaration, selon canton et revenu')
        : r.flags.business ? (de ? 'Betrieb: kein privater Steuerabzug' : 'entreprise : pas de déduction privée') : (de ? 'Neubau: kein Abzug' : 'construction neuve : pas de déduction'),
    },
    { label: de ? 'Ihre Nettokosten' : 'Votre coût net', value: c(m.net), sub: r.flags.business ? (de ? 'damit rechnet die Amortisation' : 'base de l’amortissement') : (de ? 'damit rechnen Amortisation und Gewinn' : 'base de l’amortissement et du gain'), total: true },
  ];
  return rows;
}

export const scenarioLabel = (k: ScenarioKey, lang: Lang) =>
  ({ de: { konservativ: 'Konservativ', mittel: 'Mittel', optimistisch: 'Optimistisch' }, fr: { konservativ: 'Prudent', mittel: 'Moyen', optimistisch: 'Optimiste' } })[lang][k];

// ---------- „So wurde gerechnet“: alle Annahmen mit Wert, Quelle, Stichtag ----------

export interface AssumptionItem { label: string; value: string; source?: string; url?: string; date?: string }

export interface AssumptionContext {
  lang: Lang;
  price: number; feedIn: number;
  priceEdited?: boolean; feedInEdited?: boolean;
  yieldPerKwp: number;
  yieldSource: 'roof' | 'manual' | 'default';
  pvgis?: boolean;
  geschaetzt?: boolean; // gewählte Flächen aus dem 3D-Modell mit umgerechnetem Ertrag
  roof?: boolean; // Dachanalyse verwendet
  kwp: number;
  battery?: number;
  existingBuilding: boolean;
  hp?: boolean; ev?: boolean;
  sizing?: 'roof' | 'need';
  business?: boolean;
  /** Luftbild-Hindernisse geprüft → kleinerer Abzug (LAYOUT.obstacleReserveMasked) */
  masked?: boolean;
  typ?: 'efh' | 'mfh' | 'betrieb';
  periode?: 'bis' | 'ab' | 'offen';
  hpInBase?: boolean; evInBase?: boolean;
}

export function solarAssumptions(c: AssumptionContext): AssumptionItem[] {
  const L = c.lang, de = L === 'de';
  const st = SOLAR.stand[L];
  const n = (x: number, d = 0) => sep(num(x, L, d), L);
  const rp = (x: number) => `${n(Math.round(x * 1000 + 1e-6) / 10, 1)} ${de ? 'Rp./kWh' : 'ct./kWh'}`;
  const pct = (x: number, d = 1) => `${n(x * 100, d)} %`;
  const own = de ? 'Ihre Eingabe' : 'votre saisie';
  const std = de ? 'Standardwert' : 'valeur par défaut';
  const offers = de ? 'Offerten 2026' : 'offres 2026';
  const eturnity = de ? 'Offert-Tool (Eturnity), 2026' : 'Outil d’offre (Eturnity), 2026';
  const u = de ? 'kWp' : 'kWc';
  const f = SOLAR.priceFactor;
  const items: AssumptionItem[] = [
    {
      label: de ? 'Strompreis Netzbezug (mittleres Szenario)' : 'Prix de l’électricité du réseau (scénario moyen)',
      value: `${rp(c.price)} ${c.business ? (de ? 'exkl. MWST' : 'hors TVA') : (de ? 'inkl. 8,1 % MWST' : 'TVA 8,1 % comprise')} (${c.priceEdited ? own : std}) · ${de ? 'konservativ' : 'prudent'} ${rp(c.price * f.konservativ)} · ${de ? 'optimistisch' : 'optimiste'} ${rp(c.price * f.optimistisch)}${c.priceEdited ? '' : (de ? ' · Schätzung: ElCom-Median ohne Messkosten, die eine Solaranlage nicht spart. Weitere feste Anteile wie Grund- oder Leistungspreise kennt nur Ihr Tarif. Genau rechnen wir mit Ihrer Stromrechnung.'
        : ' · Estimation : médiane ElCom sans frais de mesure, qu’une installation solaire n’économise pas. D’autres parts fixes (taxe de base, prix de puissance) dépendent de votre tarif. Le calcul exact se fait avec votre facture.')}`,
      source: c.priceEdited ? (de ? 'Ihre Eingabe; Ihren Tarif finden Sie bei der ElCom' : 'votre saisie ; votre tarif auprès de l’ElCom')
        : c.business ? (de ? 'ElCom, Median 2027, Standardprodukt, Betrieb (bis 100 000 kWh Kategorie C2, darüber C3), exkl. MWST, ohne Messkosten' : 'ElCom, médiane 2027, produit standard, entreprise (C2 jusqu’à 100 000 kWh, au-delà C3), hors TVA, sans frais de mesure')
        : (de ? 'ElCom, Median 2027, Standardprodukt, Haushalt H4 (4 500 kWh), inkl. 8,1 % MWST, ohne Messkosten' : 'ElCom, médiane 2027, produit standard, ménage H4 (4 500 kWh), TVA 8,1 % comprise, sans frais de mesure'),
      url: 'https://www.strompreis.elcom.admin.ch', date: st,
    },
    ...(c.business ? [{
      label: de ? 'Eigenverbrauch Betrieb' : 'Autoconsommation entreprise',
      value: de ? `Spanne: konservativ ${pct(ANNAHMEN.betriebEigenverbrauch.konservativ, 0)}, mittel ${pct(ANNAHMEN.betriebEigenverbrauch.mittel, 0)} des Modellwerts, optimistisch Modellwert. Hängt stark von Ihren Betriebszeiten ab.`
        : `Fourchette : prudent ${pct(ANNAHMEN.betriebEigenverbrauch.konservativ, 0)}, moyen ${pct(ANNAHMEN.betriebEigenverbrauch.mittel, 0)} de la valeur du modèle, optimiste valeur du modèle. Dépend fortement de vos horaires.`,
      source: de ? 'EnergieSchweiz, Messungen in 19 Betrieben (Abbildung 22); Modell Halora' : 'SuisseEnergie, mesures dans 19 entreprises (figure 22) ; modèle Halora',
      date: st,
    } as AssumptionItem] : []),
    {
      label: de ? 'Rückvergütung für eingespeisten Strom' : 'Rétribution de l’électricité injectée',
      value: `${rp(c.feedIn)} (${c.feedInEdited ? own : (de ? 'Annahme' : 'hypothèse')}). ${de ? 'Massgebend ist der Tarif Ihres Netzbetreibers: 2026 nach EnV Art. 12 Abs. 1bis, ab 1.1.2027 nach EnV Art. 12a' : 'Le tarif de votre gestionnaire de réseau fait foi : en 2026 selon OEne art. 12 al. 1bis, dès le 1.1.2027 selon OEne art. 12a'}${(c.kwp ?? 0) >= 150 ? (de ? '. Ab 150 kWp gibt es ab 2027 keine gesetzliche Mindestvergütung mehr: Der Tarif wird mit dem Netzbetreiber oder einem Abnehmer vereinbart und kann tiefer liegen.' : '. Dès 150 kWc, il n’y a plus de rétribution minimale légale dès 2027 : le tarif est convenu avec le gestionnaire de réseau ou un acheteur et peut être plus bas.') : ''}`,
      source: de ? 'Tarife je Netzbetreiber: pvtarif.ch (VESE)' : 'Tarifs par gestionnaire de réseau : pvtarif.ch (VESE)',
      url: 'https://www.pvtarif.ch', date: st,
    },
    {
      label: de ? 'Strompreisteuerung' : 'Hausse du prix de l’électricité',
      value: `${pct(ANNAHMEN.teuerung.mittel)} ${de ? 'pro Jahr' : 'par an'} · ${de ? 'konservativ' : 'prudent'} ${pct(ANNAHMEN.teuerung.konservativ)} · ${de ? 'optimistisch' : 'optimiste'} ${pct(ANNAHMEN.teuerung.optimistisch)} (${de ? 'Rückvergütung ohne Teuerung' : 'rétribution sans hausse'})`,
      source: de ? 'Annahme Halora' : 'Hypothèse Halora', date: st,
    },
    {
      label: de ? 'Spezifischer Ertrag' : 'Production spécifique',
      value: `${n(c.yieldPerKwp)} kWh/${u} ${de ? 'pro Jahr' : 'par an'} · ${c.yieldSource === 'roof'
        ? (de ? 'Einstrahlung Ihrer Dachflächen × Performance Ratio 80 % (wie sonnendach.ch)' + (c.pvgis ? '; Flächen aus dem 3D-Modell mit Ertrag nach PVGIS (EU-Kommission, 14 % Systemverluste)' : '') + (c.geschaetzt ? '; einzelne Flächen aus dem 3D-Modell mit geschätztem Ertrag' : '') : 'rayonnement de vos surfaces × performance ratio 80 % (comme toitsolaire.ch)' + (c.pvgis ? ' ; pans issus du modèle 3D avec production selon PVGIS (Commission européenne, 14 % de pertes)' : '') + (c.geschaetzt ? ' ; certains pans issus du modèle 3D avec production estimée' : ''))
        : c.yieldSource === 'manual' ? own : (de ? 'Mittelland-Richtwert' : 'valeur indicative Plateau')}`,
      source: de ? 'sonnendach.ch, Bundesamt für Energie BFE' : 'toitsolaire.ch, Office fédéral de l’énergie OFEN',
      url: 'https://www.sonnendach.ch', date: st,
    },
  ];
  if (c.roof) items.push({
    label: de ? 'Modulbelegung' : 'Disposition des modules',
    value: de
      ? `Module ${LAYOUT.module.wp} Wp (${n(LAYOUT.module.long, 2)} × ${n(LAYOUT.module.short, 2)} m) · Randabstand Flachdach ${n(LAYOUT.edge, 1)} m, Schrägdach ${n(LAYOUT.pitchedEdge, 1)} m · Abstand ${n(LAYOUT.obstacleMargin, 2)} m um erkannte Hindernisse · konservativ ${pct(1 - (c.masked ? LAYOUT.obstacleReserveMasked : LAYOUT.obstacleReserve), 0)} weniger Module für Hindernisse`
      : `Modules ${LAYOUT.module.wp} Wc (${n(LAYOUT.module.long, 2)} × ${n(LAYOUT.module.short, 2)} m) · recul toit plat ${n(LAYOUT.edge, 1)} m, toit en pente ${n(LAYOUT.pitchedEdge, 1)} m · marge de ${n(LAYOUT.obstacleMargin, 2)} m autour des obstacles détectés · prudent : ${pct(1 - (c.masked ? LAYOUT.obstacleReserveMasked : LAYOUT.obstacleReserve), 0)} de modules en moins pour les obstacles`,
    source: de ? 'Dachgeometrie swissBUILDINGS3D (swisstopo) und sonnendach.ch (BFE), Abstand nach EnergieSchweiz «Photovoltaik Potenzial auf Dachflächen» (2022), Belegung Halora' : 'Géométrie swissBUILDINGS3D (swisstopo) et toitsolaire.ch (OFEN), marge selon SuisseEnergie « Potentiel photovoltaïque des toitures » (2022), disposition Halora',
    date: st,
  });
  else items.push({
    label: de ? 'Anlagengrösse ohne Dachdaten' : 'Taille sans données de toit',
    value: de ? `Ihre Angabe; konservativ ${pct(1 - LAYOUT.obstacleReserve, 0)} weniger (Hindernisse, Randabstände) · Umrechnung ${n(TOOL_ASSUMPTIONS.kwpPerM2, 1)} kWp/m²`
      : `Votre indication ; prudent : ${pct(1 - LAYOUT.obstacleReserve, 0)} de moins (obstacles, reculs) · conversion ${n(TOOL_ASSUMPTIONS.kwpPerM2, 1)} kWc/m²`,
    source: de ? 'Annahme Halora' : 'Hypothèse Halora', date: st,
  });
  if (c.sizing === 'need') items.push({
    label: de ? 'Auslegung auf den Bedarf' : 'Dimensionnement selon les besoins',
    value: de ? `ca. ${n(TOOL_ASSUMPTIONS.sizeFactor, 1)} × Jahresverbrauch, höchstens die gewählte Dachfläche` : `env. ${n(TOOL_ASSUMPTIONS.sizeFactor, 1)} × la consommation annuelle, au maximum la toiture choisie`,
    source: de ? 'Annahme Halora' : 'Hypothèse Halora', date: st,
  });
  items.push(
    {
      label: de ? 'Eigenverbrauch' : 'Autoconsommation',
      value: c.business
        ? (de ? 'Modell Betrieb: Verbrauch werktags am Tag, ohne Speicher bis rund 60 % des Bedarfs direkt vom Dach' : 'modèle entreprise : consommation de jour en semaine, sans batterie jusqu’à env. 60 % des besoins couverts directement')
        : c.typ === 'mfh'
          ? (de ? 'Modell Mehrfamilienhaus: mehrere Haushalte und Allgemeinstrom, ohne Speicher bis rund 50 % des Bedarfs vom Dach' : 'modèle immeuble : plusieurs ménages et communs, sans batterie jusqu’à env. 50 % des besoins')
          : (de ? 'Modell Einfamilienhaus: ohne Speicher typisch 25–40 % des Bedarfs vom Dach, mit Speicher bis 70 %; E-Auto und Wärmepumpe erhöhen den Anteil' : 'modèle maison individuelle : sans batterie en général 25–40 % des besoins, jusqu’à 70 % avec batterie ; voiture électrique et PAC augmentent la part'),
      source: de ? 'Richtwerte' : 'Valeurs indicatives', date: st,
    },
    {
      label: de ? 'Anlagenpreis' : 'Prix de l’installation',
      value: c.business
        ? (de ? `${n(Math.round(betriebPvProKwp(c.kwp)))} CHF/${u} exkl. MWST bei ${n(c.kwp, 1)} ${u} (Marktpreis, Aufdach, vor Förderung, ohne Speicher; Indach kostet deutlich mehr und wird in der Offerte berechnet); bei 100–300 kWp liegt die mittlere Hälfte der Anlagen bei ${n(ANNAHMEN.preise.betrieb.spanne100bis300[0])}–${n(ANNAHMEN.preise.betrieb.spanne100bis300[1])} CHF/${u}`
          : `${n(Math.round(betriebPvProKwp(c.kwp)))} CHF/${u} hors TVA pour ${n(c.kwp, 1)} ${u} (prix du marché, surimposé, avant subvention, sans batterie) ; pour 100–300 kWc, la moitié centrale des installations se situe entre ${n(ANNAHMEN.preise.betrieb.spanne100bis300[0])} et ${n(ANNAHMEN.preise.betrieb.spanne100bis300[1])} CHF/${u}`)
        : de ? `${n(Math.round(haushaltPvProKwp(c.kwp)))} CHF/${u} exkl. MWST bei ${n(c.kwp, 1)} ${u}, gestaffelt nach Grösse, Aufdach; inkl. Montage${c.kwp > ANNAHMEN.preise.betrieb.uebergang[0] ? `; ab ${ANNAHMEN.preise.betrieb.uebergang[0]} ${u} gleitend zum Marktpreis (${ANNAHMEN.preise.betrieb.quelle})` : ''}. Indach kostet deutlich mehr und wird in der Offerte berechnet.`
        : `${n(Math.round(haushaltPvProKwp(c.kwp)))} CHF/${u} hors TVA pour ${n(c.kwp, 1)} ${u}, dégressif selon la taille, surimposé ; pose comprise${c.kwp > ANNAHMEN.preise.betrieb.uebergang[0] ? ` ; dès ${ANNAHMEN.preise.betrieb.uebergang[0]} ${u} progressivement vers le prix du marché` : ''}. L’intégration en toiture coûte nettement plus et est calculée dans l’offre.`,
      source: c.business ? ANNAHMEN.preise.betrieb.quelle : offers, date: st,
    },
    { label: de ? 'Mehrwertsteuer' : 'TVA', value: c.business ? (de ? `nicht eingerechnet: Betriebe ziehen die MWST (${pct(A.vat)}) als Vorsteuer ab; Kosten und Strompreis darum beide exkl. MWST` : `non comptée : les entreprises récupèrent la TVA (${pct(A.vat)}) ; coûts et prix de l’électricité tous deux hors TVA`) : pct(A.vat), source: de ? 'Normalsatz ESTV' : 'Taux normal AFC', date: st },
    {
      label: de ? 'Voraussichtliche Einmalvergütung (Pronovo)' : 'Rétribution unique prévisible (Pronovo)',
      value: de ? `ab ${PRONOVO.minKwp} kWp · Inbetriebnahme bis ${SOLAR.pronovoDeadline}: ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross} CHF/kWp · ab ${SOLAR.pronovoFrom}: ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWp (bis 30 / 30–100 / ab 100 kWp), ohne Grundbeitrag, gerechnet als Aufdach-Anlage (Indach erhält unter 30 kWp mehr, das klären wir in der Offerte); ${c.periode === 'ab' ? `gerechnet mit den Sätzen ab ${SOLAR.pronovoFrom}` : c.periode === 'bis' ? `gerechnet mit den Sätzen bis ${SOLAR.pronovoDeadline}` : 'Inbetriebnahme noch offen: gerechnet mit dem tieferen Satz, beide Beträge angezeigt'}`
        : `dès ${PRONOVO.minKwp} kWc · mise en service jusqu’au ${SOLAR.pronovoDeadline} : ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross} CHF/kWc · dès le ${SOLAR.pronovoFrom} : ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWc, sans contribution de base, calcul pour une installation ajoutée (intégrée : davantage sous 30 kWc, précisé dans l’offre)`,
      source: de ? `Bundesrat 25.11.2026, Energieförderungsverordnung; massgebend ist das Datum der Inbetriebnahme` : `Conseil fédéral 25.11.2026, OEneR ; la date de mise en service fait foi`,
      url: 'https://pronovo.ch', date: PRONOVO.geprueft,
    },
    {
      label: de ? 'Steuerabzug' : 'Déduction fiscale',
      value: c.business
        ? (de ? 'nicht eingerechnet: bei Betrieben gilt kein privater Steuerabzug (Abschreibung über die Buchhaltung)' : 'non prise en compte : pas de déduction privée pour les entreprises (amortissement comptable)')
        : c.existingBuilding
        ? (de ? `Grenzsteuersatz ${pct(A.taxRate, 0)} auf Investition abzüglich Förderung (bestehendes Gebäude; je nach Kanton und Einkommen)` : `taux marginal ${pct(A.taxRate, 0)} sur l’investissement moins la subvention (bâtiment existant ; selon canton et revenu)`)
        : (de ? 'nicht berücksichtigt (Neubau)' : 'non prise en compte (construction neuve)'),
      source: offers, date: st,
    },
    { label: de ? 'Unterhalt' : 'Entretien', value: de ? `${pct(A.maintenanceShare, 0)} der Investition pro Jahr` : `${pct(A.maintenanceShare, 0)} de l’investissement par an`, source: eturnity, date: st },
    { label: de ? 'Leistungsverlust der Module' : 'Perte de rendement des modules', value: de ? `${pct(A.degradation)} pro Jahr` : `${pct(A.degradation)} par an`, source: de ? 'Annahme Halora, abgestimmt auf die Leistungsgarantie der Module (30 J.)' : 'Hypothèse Halora, cohérente avec la garantie de performance des modules (30 ans)', date: st },
    {
      label: de ? 'Wechselrichterersatz' : 'Remplacement de l’onduleur',
      value: de ? `einmal im Jahr ${SOLAR.inverter.year}: ca. CHF ${rounded(inverterReplacementCost(c.kwp, c.business), 10, L)} ${c.business ? 'exkl.' : 'inkl.'} MWST (je angefangene ${SOLAR.inverter.unitKw} kW ein Gerät)`
        : `une fois la ${SOLAR.inverter.year}e année : env. CHF ${rounded(inverterReplacementCost(c.kwp, c.business), 10, L)} ${c.business ? 'hors TVA' : 'TVA comprise'} (un appareil par tranche de ${SOLAR.inverter.unitKw} kW)`,
      source: de ? `${offers}; Lebensdauer Wechselrichter 10–15 Jahre` : `${offers} ; durée de vie de l’onduleur 10–15 ans`, date: st,
    },
    { label: de ? 'Betrachtungsdauer' : 'Durée considérée', value: de ? `${A.lifetime} Jahre (Module halten in der Regel länger)` : `${A.lifetime} ans (les modules durent en général plus longtemps)`, source: eturnity, date: st },
  );
  if (c.battery && c.battery > 0) items.push({
    label: de ? 'Batteriespeicher' : 'Batterie',
    value: de ? `${n(c.battery, 1)} kWh · CHF ${rounded(A.batteryPerKwh, 1, L)}/kWh + CHF ${rounded(A.batteryFixed, 1, L)} inkl. Montage und MWST${c.business ? ' (für Betriebe exkl. MWST gerechnet)' : ''}; Ersatz im Jahr ${SOLAR.batteryReplaceYear} (${pct(SOLAR.batteryReplaceShare, 0)} der Kosten)`
      : `${n(c.battery, 1)} kWh · CHF ${rounded(A.batteryPerKwh, 1, L)}/kWh + CHF ${rounded(A.batteryFixed, 1, L)}, pose et TVA comprises ; remplacement la ${SOLAR.batteryReplaceYear}e année (${pct(SOLAR.batteryReplaceShare, 0)} du coût)`,
    source: offers, date: st,
  });
  if (c.hp || c.ev || c.hpInBase || c.evInBase) items.push({
    label: de ? 'Wärmepumpe / E-Auto' : 'Pompe à chaleur / voiture électrique',
    value: [c.hp ? (de ? `neue Wärmepumpe kommt dazu: 18 000 kWh Wärme, JAZ ${n(A.jaz.luft, 1)}` : `nouvelle PAC : 18 000 kWh de chaleur, COP annuel ${n(A.jaz.luft, 1)}`) : '',
      c.hpInBase ? (de ? 'Wärmepumpe schon im Verbrauch enthalten' : 'PAC déjà comprise dans la consommation') : '',
      c.ev ? (de ? `neues E-Auto kommt dazu: 15 000 km/Jahr, ${A.evKwhPer100km} kWh/100 km` : `nouvelle voiture électrique : 15 000 km/an, ${A.evKwhPer100km} kWh/100 km`) : '',
      c.evInBase ? (de ? 'E-Auto schon im Verbrauch enthalten' : 'voiture électrique déjà comprise dans la consommation') : ''].filter(Boolean).join(' · '),
    source: de ? 'Richtwerte' : 'Valeurs indicatives', date: st,
  });
  items.push({ label: de ? 'CO₂-Faktor Netzstrom' : 'Facteur CO₂ électricité du réseau', value: `${n(A.co2.grid * 1000)} g/kWh`, source: de ? 'Annahme Halora (Schweizer Verbrauchermix, konservativ)' : 'Hypothèse Halora (mix consommateur suisse, prudent)', date: st });
  return items;
}

// ---------- Hinweise ----------
// Ertrag unter dieser Grenze wird nie angehoben, aber klar markiert (Prüfung 29.12.2026)
export const TIEF_ERTRAG = 600;
export function tiefErtragText(lang: Lang) {
  return lang === 'de'
    ? 'Die gewählten Flächen liefern laut Bundesdaten wenig Strom (unter 600 kWh pro kWp, z. B. steile Nordseite oder Schatten). Wir rechnen mit diesem tiefen Wert und prüfen vor Ort, ob sich die Flächen lohnen.'
    : 'Selon les données fédérales, les pans choisis produisent peu (moins de 600 kWh par kWc, p. ex. face nord raide ou ombre). Nous calculons avec cette valeur basse et vérifions sur place si ces pans en valent la peine.';
}
/** Gebäude im KGS-Inventar des Bundes (Prüfung 30.12.2026, Bundesplatz 3 Bern) */
export function schutzText(lang: Lang, s: { name: string; kategorie: 'A' | 'B' }) {
  const nat = s.kategorie === 'A';
  return lang === 'de'
    ? `Denkmalschutz: Dieses Gebäude${s.name ? ` (${s.name})` : ''} steht im Kulturgüterinventar des Bundes als Objekt von ${nat ? 'nationaler' : 'regionaler'} Bedeutung. Eine Solaranlage braucht hier eine Bewilligung der Denkmalpflege und kann deutlich kleiner ausfallen, anders aussehen oder nicht möglich sein. Das klären wir vor der Offerte.`
    : `Protection du patrimoine : ce bâtiment${s.name ? ` (${s.name})` : ''} figure à l’inventaire fédéral des biens culturels comme objet d’importance ${nat ? 'nationale' : 'régionale'}. Une installation solaire nécessite ici une autorisation du service des monuments et peut être nettement plus petite, différente ou impossible. Nous le clarifions avant l’offre.`;
}
/** Vorbehalt zur Dachzeichnung (Prüfung 30.12.2026, ChatGPT + Claude): einheitlich auf Karte, bei der Modulzahl und im Bericht */
export const vorbehaltText = (lang: Lang) => lang === 'de'
  ? 'Die Zeichnung zeigt eine erste mögliche Belegung. Dachterrassen, Glasdächer, Oblichter und andere Aufbauten werden nicht immer erkannt. Dadurch können Modulzahl und Ertrag deutlich tiefer ausfallen. Wir prüfen die tatsächliche Belegung vor Ort.'
  : 'Le dessin montre une première disposition possible. Les toits-terrasses, toits vitrés, lanterneaux et autres superstructures ne sont pas toujours reconnus. Le nombre de modules et la production peuvent donc être nettement plus bas. Nous vérifions la disposition réelle sur place.';

export function solarNotices(lang: Lang, roof: boolean, yieldPerKwp?: number) {
  const de = lang === 'de';
  const n = [
    de ? 'Erste Analyse, kein verbindliches Angebot. Alle Werte sind Richtwerte auf Basis öffentlicher Daten und unserer Offerten 2026.'
      : 'Première analyse, pas une offre ferme. Toutes les valeurs sont indicatives, basées sur des données publiques et nos offres 2026.',
    de ? vorbehaltText('de') + ' Auch Kamine, Dachfenster, Lüftungen, Gauben, Schneefang, Statik und Zugang können die Belegung verändern.'
      : vorbehaltText('fr') + ' Cheminées, fenêtres de toit, ventilations, lucarnes, arrêts de neige, statique et accès peuvent aussi modifier la disposition.',
    de ? 'Mögliche Zusatzkosten je nach Objekt (nicht eingerechnet): z. B. Dachsanierung, Anpassungen an Zähler oder Hausanschluss, besondere Gerüste oder statische Massnahmen.'
      : 'Coûts supplémentaires possibles selon l’objet (non inclus) : p. ex. réfection du toit, adaptation du compteur ou du raccordement, échafaudages particuliers ou mesures statiques.',
    de ? `Die Pronovo-Einmalvergütung ist voraussichtlich und gilt ab ${PRONOVO.minKwp} kWp. Massgebend ist das Datum der Inbetriebnahme: bis ${SOLAR.pronovoDeadline} gelten die bisherigen Sätze, ab ${SOLAR.pronovoFrom} die höheren. Die Rückvergütung hängt von Ihrem Netzbetreiber ab.`
      : `La rétribution unique Pronovo est prévisible et s’applique dès ${PRONOVO.minKwp} kWc. La date de mise en service fait foi : taux actuels jusqu’au ${SOLAR.pronovoDeadline}, taux plus élevés dès le ${SOLAR.pronovoFrom}. La rétribution de l’injection dépend de votre gestionnaire de réseau.`,
    de ? 'Denkmal- und Ortsbildschutz: Ob das Gebäude geschützt ist und welche Bewilligung es braucht, prüfen wir vor der Offerte. Bei geschützten Bauten kann die Anlage kleiner ausfallen oder anders aussehen.'
      : 'Protection du patrimoine et des sites : nous vérifions avant l’offre si le bâtiment est protégé et quelle autorisation est nécessaire. Pour un bâtiment protégé, l’installation peut être plus petite ou différente.',
  ];
  if (!roof) n.splice(1, 1, de ? 'Ohne Dachdaten beruht die Anlagengrösse auf Ihrer Angabe. Kamine, Dachfenster, Statik und Zugang prüfen wir bei der Besichtigung vor Ort.'
    : 'Sans données de toit, la taille repose sur votre indication. Cheminées, fenêtres de toit, statique et accès sont vérifiés lors de la visite sur place.');
  if (roof && yieldPerKwp && yieldPerKwp < TIEF_ERTRAG) n.unshift(tiefErtragText(lang));
  return n;
}

// ---------- Szenario-Tabelle (Website und Bericht) ----------
export function scenarioTable(r: SolarRange, lang: Lang) {
  const de = lang === 'de';
  const u = de ? 'kWp' : 'kWc';
  const n = (x: number, d = 0) => sep(num(x, lang, d), lang);
  const pb = (x: number | null) => (x === null ? (de ? `über ${A.lifetime} J.` : `plus de ${A.lifetime} ans`) : `${n(x, 1)} ${de ? 'J.' : 'ans'}`);
  void u;
  // Betriebe ohne Spalte «Gewinn» (Prüfung 30.12.2026, A08)
  const biz = r.flags.business;
  const head = de
    ? ['Szenario', 'Strompreis', 'Rücklieferung', 'Ertrag 1. Jahr', 'Nettokosten', 'Amortisation', `Gewinn ${A.lifetime} J.`]
    : ['Scénario', 'Prix électricité', 'Injection', 'Gain 1re année', 'Coût net', 'Amortissement', `Gain ${A.lifetime} ans`];
  return {
    head: biz ? head.slice(0, -1) : head,
    rows: SCENARIO_KEYS.map((k) => {
      const s = r.scenarios[k];
      return {
        key: k,
        highlight: k === 'mittel',
        cells: [
          scenarioLabel(k, lang),
          `${n(Math.round(s.price * 1000 + 1e-6) / 10, 1)} ${de ? 'Rp.' : 'ct.'}`,
          `${n(s.feedIn * 100, 1)} ${de ? 'Rp.' : 'ct.'}`,
          `CHF ${rounded(s.year1, 10, lang)}`,
          `CHF ${rounded(s.net, 100, lang)}`,
          pb(s.payback),
          ...(biz ? [] : [`CHF ${rounded(s.gain, 100, lang)}`]),
        ],
      };
    }),
    note: de
      ? 'Alle Szenarien mit derselben Anlage. Konservativ: etwas weniger Ertrag, tieferer Strompreis und Rückliefertarif · Mittel: Ihre Angaben · Optimistisch: etwas mehr Ertrag und höherer Strompreis.'
      : 'Tous les scénarios avec la même installation. Prudent : production un peu plus faible, prix et rétribution plus bas · Moyen : vos données · Optimiste : production un peu plus élevée et prix plus haut.',
  };
}

/** Ab SOLAR.indikativKwp: Preis als Richtwert, den Halora prüft (Entscheid Chris 30.12.2026). Über SOLAR.kurveBelegtKwp mit Zusatz. */
export function indikativText(lang: Lang, kwp: number) {
  const weit = kwp > SOLAR.kurveBelegtKwp;
  return lang === 'de'
    ? { title: 'Indikativpreis, von uns zu prüfen', text: `Ab ${SOLAR.indikativKwp} kWp ist der Preis ein Richtwert nach den Marktpreisen der Studie von EnergieSchweiz. Wir prüfen Ihr Dach persönlich und rechnen den Preis mit einer Offerte genau.${weit ? ` Über ${SOLAR.kurveBelegtKwp} kWp stützt sich der Richtwert auf wenige vergleichbare Anlagen und kann deutlich abweichen.` : ''}` }
    : { title: 'Prix indicatif, à vérifier par nos soins', text: `Dès ${SOLAR.indikativKwp} kWc, le prix est une valeur indicative selon les prix du marché de l’étude de SuisseEnergie. Nous examinons votre toit personnellement et calculons le prix exact dans une offre.${weit ? ` Au-delà de ${SOLAR.kurveBelegtKwp} kWc, la valeur indicative repose sur peu d’installations comparables et peut s’écarter nettement.` : ''}` };
}

/** Über SOLAR.grossKwp: nur Annahmen zu Dach und Ertrag zeigen, keine zu Preisen und Wirtschaftlichkeit (A07). */
const GROSS_LABELS = new Set(['Spezifischer Ertrag', 'Production spécifique', 'Modulbelegung', 'Disposition des modules', 'Anlagengrösse ohne Dachdaten', 'Taille sans données de toit', 'Leistungsverlust der Module', 'Perte de rendement des modules', 'CO₂-Faktor Netzstrom', 'Facteur CO₂ électricité du réseau']);
export const grossAssumptions = <T extends { label: string }>(items: T[]) => items.filter((x) => GROSS_LABELS.has(x.label));
export function grossText(lang: Lang) {
  return lang === 'de'
    ? { title: 'Grossprojekt prüfen', text: `Über ${SOLAR.grossKwp.toLocaleString('de-CH').replace(/['’]/g, '’')} kWp kalkulieren wir jede Anlage individuell. Wir prüfen Ihr Dach persönlich und rechnen Kauf und Contracting mit einer Offerte durch.` }
    : { title: 'Examiner un grand projet', text: `Au-delà de ${SOLAR.grossKwp.toLocaleString('fr-CH').replace(/[\s  ’']/g, ' ')} kWc, nous calculons chaque installation individuellement. Nous examinons votre toit personnellement et calculons l’achat et le contracting dans une offre.` };
}
