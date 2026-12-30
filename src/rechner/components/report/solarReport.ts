// Berichtsdaten für Solar-Ergebnisse (Energie-Check und Solarrechner).
import { kwpBand } from '../../lib/track';
import {
  SOLAR, chfSpan, costBreakdown, storageRows, type storageCompare, numSpan, paybackText, pctSpan, scenarioTable, subsidyText, grossAssumptions, grossText, indikativText, type AssumptionItem, type SolarRange,
} from '../../lib/solarScenarios';
import type { ReportBlock, ReportData, ReportKpi, RoofImageInput } from './types';

export interface SolarReportInput {
  lang: 'de' | 'fr';
  tool: 'solarrechner' | 'energie-check';
  range: SolarRange;
  assumptions: AssumptionItem[];
  notices: string[];
  offerUrl: string;
  address?: string;
  canton?: string;
  roof?: RoofImageInput;
  roofText?: string;
  bestandText?: string; // bestehende Anlage laut BFE-Register (Prüfung 30.12.2026, A05) // z. B. „≈ 18–23 Module · 8,1–10,4 kWp“
  consumption?: number; // kWh/a (gesamt)
  battery?: number;
  score?: number;
  extraKpis?: ReportKpi[];
  storage?: NonNullable<ReturnType<typeof storageCompare>>;
  /** zusätzliche Felder fürs CRM (egid, haushalt_kwh, waermepumpe, eauto, gebaeude, module, dachflaeche_m2 …) */
  daten?: Record<string, string | number | boolean | undefined>;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
/** Werte des mittleren Szenarios als eigene Felder (dieselben Zahlen wie im Bericht). */
export function solarDaten(r: SolarRange): Record<string, string | number | boolean> {
  const m = r.mid;
  const o: Record<string, string | number | boolean> = {
    kwp: r1(m.kwp), ertrag_kwh: Math.round(m.prod), ertrag_kwh_pro_kwp: Math.round(m.yieldPerKwp), verbrauch_kwh: Math.round(m.load),
    eigenverbrauch_pct: Math.round(m.selfShare * 100), autarkie_pct: Math.round(m.autarky * 100),
    investition_chf: Math.round(m.invest), foerderung_chf: Math.round(m.subsidy), steuerabzug_chf: Math.round(m.tax), netto_chf: Math.round(m.net),
    ersparnis_jahr1_chf: Math.round(m.year1), strompreis_chf_kwh: Math.round(m.price * 10000) / 10000, gewerbe: r.flags.business, preise_exkl_mwst: r.flags.business, inbetriebnahme: r.periode,
  };
  if (m.payback !== null) o.amortisation_jahre = r1(m.payback);
  return o;
}
const ohneLeer = (o: Record<string, string | number | boolean | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number | boolean>;

/** geo.admin-Label „Strasse 7 5630 Ort“ → „Strasse 7, 5630 Ort“ */
export const formatAddress = (a?: string) => a?.replace(/,?\s+(\d{4})\s+/, ', $1 ').trim();

export function buildSolarReport(p: SolarReportInput): ReportData {
  const { lang: L, range: r } = p;
  p = { ...p, address: formatAddress(p.address) };
  const de = L === 'de';
  const u = de ? 'kWp' : 'kWc';
  const pt = paybackText(r.payback, L);
  const y = de ? 'Jahre' : 'ans';
  const blocks: ReportBlock[] = [];
  blocks.push({
    type: 'cover',
    eyebrow: de ? 'Erste Einschätzung · Solaranlage' : 'Première estimation · installation solaire',
    title: p.address
      ? (de ? `Solarpotenzial für ${p.address}` : `Potentiel solaire pour ${p.address}`)
      : (de ? 'Ihre Solaranlage: Einschätzung nach Ihren Angaben' : 'Votre installation solaire – estimation selon vos indications'),
    meta: [
      de ? `Annahmen Stand ${SOLAR.stand.de} (Version ${SOLAR.version})` : `Hypothèses état ${SOLAR.stand.fr} (version ${SOLAR.version})`,
      p.roof ? (de ? 'Dachdaten: swissBUILDINGS3D (swisstopo) und sonnendach.ch (BFE)' : 'Données de toit : swissBUILDINGS3D (swisstopo) et toitsolaire.ch (OFEN)') : (de ? 'ohne Dachdaten' : 'sans données de toit'),
      p.tool === 'energie-check' ? (de ? 'Energie-Check' : 'Check énergie') : (de ? 'Solarrechner' : 'Calculateur solaire'),
    ],
  });
  if (p.bestandText) blocks.push({ type: 'notice', title: de ? 'Bestehende Solaranlage' : 'Installation solaire existante', items: [p.bestandText], tone: 'warn' });
  // Über SOLAR.grossKwp (1'000 kWp) nur Dachpotenzial und Jahresertrag (Prüfung 30.12.2026, A07)
  if (r.flags.gross) {
    const g = grossText(L);
    blocks.push({ type: 'highlight', label: de ? 'Jahresertrag' : 'Production annuelle', value: `${numSpan(r.prod, L, 100)} kWh`, sub: g.title,
      aside: [{ label: de ? 'Anlagengrösse' : 'Taille de l’installation', value: `${numSpan(r.kwp, L, 0, 1)} ${u}` }] });
    blocks.push({ type: 'heading', text: g.title });
    blocks.push({ type: 'text', text: g.text });
    if (p.roof) {
      blocks.push({ type: 'heading', text: de ? 'Ihr Dach und die mögliche Belegung' : 'Votre toit et la disposition possible', sub: p.roofText });
      blocks.push({ type: 'roof', roof: p.roof });
    }
    return {
      lang: L, tool: p.tool, title: de ? 'Solar-Einschätzung' : 'Estimation solaire', address: p.address, canton: p.canton,
      blocks, assumptions: grossAssumptions(p.assumptions ?? []), notices: p.notices,
      cta: { label: de ? 'Grossprojekt prüfen lassen' : 'Faire examiner le grand projet', url: p.offerUrl, text: g.text },
      kwpBand: kwpBand(r.mid.kwp), annahmen: SOLAR.version,
      daten: { tool: p.tool, kwp: Math.round(r.mid.kwp * 10) / 10, ertrag_kwh: Math.round(r.mid.prod), grossprojekt: true, ...ohneLeer(p.daten ?? {}) },
    };
  }
  // ab 150 kWp: Preis als Indikativpreis, von Halora zu prüfen (Entscheid Chris 30.12.2026)
  const ind = r.flags.indikativ ? indikativText(L, r.mid.kwp) : null;
  if (ind) blocks.push({ type: 'notice', title: ind.title, items: [ind.text], tone: 'warn' });
  blocks.push({
    type: 'highlight',
    label: de ? 'Voraussichtliche Amortisation' : 'Amortissement prévisible',
    value: r.payback.low === null ? pt.range : `${pt.short} ${y}`,
    sub: pt.mid.charAt(0).toUpperCase() + pt.mid.slice(1),
    aside: [
      { label: de ? 'Anlagengrösse' : 'Taille de l’installation', value: `${numSpan(r.kwp, L, 0, 1)} ${u}` },
      { label: de ? 'Jahresertrag' : 'Production annuelle', value: `${numSpan(r.prod, L, 100)} kWh` },
      { label: r.flags.business || !(r.tax.high > 0) ? (de ? 'Nettokosten nach Förderung' : 'Coût net après subvention') : (de ? 'Nettokosten nach Förderung und Steuern' : 'Coût net après subvention et impôts'), value: chfSpan(r.net, L) },
    ],
  });
  const cb = costBreakdown(r, L);
  blocks.push({ type: 'heading', text: de ? 'Was zahle ich wirklich?' : 'Combien je paie vraiment ?', sub: de ? 'mittleres Szenario, Beträge gerundet' : 'scénario moyen, montants arrondis' });
  blocks.push({ type: 'table', head: [de ? 'Posten' : 'Poste', de ? 'Betrag' : 'Montant', de ? 'Wann' : 'Quand'], rows: cb.map((x) => ({ cells: [x.label, x.value, x.sub], highlight: !!x.total })) });
  if (p.roof) {
    blocks.push({ type: 'heading', text: de ? 'Ihr Dach und die mögliche Belegung' : 'Votre toit et la disposition possible', sub: p.roofText });
    blocks.push({ type: 'roof', roof: p.roof });
  } else {
    blocks.push({ type: 'photo', key: 'solaranlage' });
  }
  const kpis: ReportKpi[] = [
    { label: de ? 'Jahresertrag' : 'Production annuelle', value: `${numSpan(r.prod, L, 100)} kWh` },
    { label: de ? 'Eigenverbrauch' : 'Autoconsommation', value: pctSpan(r.selfShare, L), sub: de ? 'Anteil Solarstrom, den Sie selbst nutzen' : 'part de l’électricité solaire utilisée sur place' },
    { label: de ? 'Autarkiegrad' : 'Taux d’autarcie', value: pctSpan(r.autarky, L), sub: p.consumption ? (de ? `bei ${numSpan({ low: p.consumption, high: p.consumption }, L, 100)} kWh Bedarf/Jahr` : `pour ${numSpan({ low: p.consumption, high: p.consumption }, L, 100)} kWh de besoin/an`) : undefined },
    { label: r.flags.business ? (de ? 'Investition exkl. MWST' : 'Investissement hors TVA') : (de ? 'Investition inkl. MWST' : 'Investissement TVA comprise'), value: chfSpan(r.invest, L), sub: p.battery ? (de ? `inkl. Speicher ${p.battery} kWh` : `batterie ${p.battery} kWh comprise`) : (de ? 'inkl. Montage' : 'pose comprise') },
    { label: de ? 'Voraussichtliche Einmalvergütung (Pronovo)' : 'Rétribution unique prévisible (Pronovo)', ...subsidyText(r, L) },
    { label: de ? 'Steuerersparnis (geschätzt)' : 'Économie d’impôts (estimation)', value: r.tax.high > 0 ? '− ' + chfSpan(r.tax, L) : '–', sub: r.tax.high > 0 ? (de ? 'bestehendes Gebäude' : 'bâtiment existant') : r.flags.business ? (de ? 'Betrieb: kein privater Steuerabzug' : 'entreprise : pas de déduction privée') : (de ? 'Neubau: nicht berücksichtigt' : 'construction neuve : non prise en compte') },
    { label: de ? 'Ertrag im 1. Jahr' : 'Gain la 1re année', value: chfSpan(r.year1, L, 10), sub: de ? 'Ersparnis + Rückvergütung − Unterhalt' : 'économie + rétribution − entretien' },
    // Betriebe: kein Gewinn nach 25 Jahren (Prüfung 30.12.2026, A08)
    ...(r.flags.business ? [] : [{ label: de ? 'Gewinn nach 25 Jahren' : 'Gain après 25 ans', value: chfSpan(r.gain, L), sub: de ? 'inkl. Wechselrichterersatz' : 'remplacement de l’onduleur compris' }]),
    { label: de ? 'CO₂ vermieden' : 'CO₂ évité', value: `${numSpan(r.co2, L, 0, 1)} t`, sub: de ? 'pro Jahr' : 'par an' },
    ...(p.extraKpis ?? []),
  ];
  blocks.push({ type: 'heading', text: de ? 'Kennzahlen als Bandbreite' : 'Chiffres clés sous forme de fourchette', sub: de ? 'von konservativ bis optimistisch, ohne Scheinpräzision' : 'du scénario prudent à l’optimiste – sans fausse précision' });
  blocks.push({ type: 'kpis', items: kpis, columns: 3 });
  if (p.storage) {
    const sr = storageRows(p.storage, L);
    blocks.push({ type: 'heading', text: de ? 'Speicher: Was bringt er zusätzlich?' : 'Batterie : que rapporte-t-elle en plus ?', sub: de ? `gleiche Anlage, ohne und mit ${p.storage.kwh} kWh Speicher, mittleres Szenario` : `même installation, sans et avec batterie de ${p.storage.kwh} kWh, scénario moyen` });
    blocks.push({ type: 'table', head: [de ? 'Posten' : 'Poste', de ? 'Wert' : 'Valeur', de ? 'Erklärung' : 'Explication'], rows: sr.map((x) => ({ cells: [x.label, x.value, x.sub], highlight: !!x.total })) });
  }
  const tb = scenarioTable(r, L);
  blocks.push({ type: 'heading', text: de ? 'Drei Szenarien im Vergleich' : 'Trois scénarios comparés' });
  blocks.push({ type: 'table', head: tb.head, rows: tb.rows.map((x) => ({ cells: x.cells, highlight: x.highlight })), note: tb.note });
  const s = r.scenarios;
  const mid = s.mittel;
  const cons = [-s.konservativ.net, ...s.konservativ.series], opt = [-s.optimistisch.net, ...s.optimistisch.series];
  const midYears = mid.payback !== null ? `${mid.payback.toFixed(1).replace('.', de ? '.' : ',')} ${de ? 'J.' : 'ans'}` : '';
  blocks.push({
    type: 'chart',
    chart: {
      title: de ? 'Kumulierter Cashflow über 25 Jahre' : 'Flux de trésorerie cumulé sur 25 ans',
      unit: de ? 'Jahre · CHF' : 'années · CHF',
      main: [-mid.net, ...mid.series],
      low: cons.map((v, i) => Math.min(v, opt[i])),
      high: cons.map((v, i) => Math.max(v, opt[i])),
      legend: { main: de ? 'Mittleres Szenario' : 'Scénario moyen', band: de ? 'Bandbreite konservativ bis optimistisch' : 'Fourchette prudent – optimiste' },
      marker: mid.payback !== null ? { x: mid.payback, label: `${de ? 'Break-even (mittel)' : 'Seuil de rentabilité (moyen)'} · ${midYears}` } : undefined,
      alt: `${de ? 'Kumulierter Cashflow' : 'Flux de trésorerie cumulé'}: ${pt.range}, ${pt.mid}`,
    },
  });
  return {
    lang: L, tool: p.tool,
    title: de ? 'Solar-Einschätzung' : 'Estimation solaire',
    address: p.address, canton: p.canton,
    blocks, assumptions: p.assumptions, notices: p.notices,
    cta: {
      label: de ? 'Unverbindliche Offerte anfragen' : 'Demander un devis sans engagement',
      url: p.offerUrl,
      text: ind ? (de ? 'Ihre Angaben aus diesem Bericht sind im Formular bereits ausgefüllt. Wir prüfen den Indikativpreis mit Ihrem Dach und melden uns innert 24 Stunden (werktags).' : 'Les données de ce rapport sont déjà reprises dans le formulaire. Nous vérifions le prix indicatif avec votre toit et vous répondons sous 24 heures (jours ouvrables).') : de ? 'Ihre Angaben aus diesem Bericht sind im Formular bereits ausgefüllt. Wir melden uns innert 24 Stunden (werktags).' : 'Les données de ce rapport sont déjà reprises dans le formulaire. Réponse sous 24 heures (jours ouvrables).',
    },
    kwpBand: kwpBand(mid.kwp),
    annahmen: SOLAR.version,
    daten: { tool: p.tool, ...solarDaten(r), ...(ind ? { indikativpreis: true } : {}), ...ohneLeer(p.daten ?? {}) },
  };
}
