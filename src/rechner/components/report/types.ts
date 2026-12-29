// Öffentliche API des PDF-Berichts (A4, Druck/„Als PDF speichern“ im Browser).
// Wiederverwendbar für alle Tools: Solar (Energie-Check, Solarrechner), Speicher, Wärmepumpe …
// Ein Bericht ist eine geordnete Liste von Blöcken; die Seitenaufteilung (A4, Kopf-/Fusszeile,
// Seitenzahlen) passiert automatisch. Annahmen, Hinweise, Kontakt und Offert-Link werden angehängt.

import type { AssumptionItem } from '../../lib/solarScenarios';

export type ReportLang = 'de' | 'fr';
export type { AssumptionItem };

export interface ReportKpi { label: string; value: string; sub?: string }

/** Luftbild: Ringe und Module in LV95 (EPSG:2056, Meter). */
export interface RoofImageInput {
  faces: { rings: [number, number][][]; selected: boolean; own: boolean }[];
  modules: [number, number][][];
  /** optional fester Ausschnitt [minE, minN, maxE, maxN] */
  bbox?: [number, number, number, number];
}

export interface ReportChartInput {
  title: string;
  /** Achsentitel / Einheit, z. B. „Jahre · CHF“ */
  unit?: string;
  /** Werte je x-Schritt (x = Index); main ist die Hauptlinie */
  main: number[];
  /** optionales Band (z. B. konservativ / optimistisch) */
  low?: number[];
  high?: number[];
  legend?: { main: string; band?: string };
  /** senkrechte Markierung, z. B. Break-even */
  marker?: { x: number; label: string };
  /** Beschriftungen der x-Achse an diesen Indizes */
  xTicks?: number[];
  /** Text-Alternative */
  alt: string;
}

export type ReportBlock =
  | { type: 'cover'; eyebrow: string; title: string; meta?: string[] }
  | { type: 'heading'; text: string; sub?: string }
  | { type: 'text'; text: string; small?: boolean }
  | { type: 'highlight'; label: string; value: string; sub?: string; aside?: ReportKpi[] }
  | { type: 'kpis'; items: ReportKpi[]; columns?: 2 | 3 | 4 }
  | { type: 'table'; caption?: string; head: string[]; rows: { cells: string[]; highlight?: boolean }[]; note?: string }
  | { type: 'chart'; chart: ReportChartInput }
  | { type: 'roof'; roof: RoofImageInput; caption?: string; legend?: string[] }
  | { type: 'photo'; key: 'waermepumpe' | 'ladestation' | 'solaranlage'; title?: string; sub?: string; caption?: string }
  | { type: 'list'; items: string[] }
  | { type: 'notice'; title: string; items: string[]; tone?: 'info' | 'warn' };

export interface ReportData {
  lang: ReportLang;
  /** Version der Annahmen (src/lib/annahmen.ts), mit der gerechnet wurde */
  annahmen?: string;
  /** Gerechnete Werte als eigene Felder fürs CRM (gleiche Zahlen wie im Bericht), z. B. kwp, ertrag_kwh, verbrauch_kwh */
  daten?: Record<string, string | number | boolean>;
  /** Tool-Kennung für Tracking (keine Personendaten), z. B. 'solarrechner', 'energie-check', 'speicher', 'waermepumpe' */
  tool: string;
  /** Dokumenttitel in Kopfzeile und Dateiname, z. B. „Solar-Einschätzung“ */
  title: string;
  /** Adresse des Objekts (optional) – erscheint nur im Bericht, nie im Tracking */
  address?: string;
  /** Kanton (2 Buchstaben) für den zuständigen Standort; sonst nach Sprache */
  canton?: string;
  date?: Date;
  blocks: ReportBlock[];
  assumptions?: AssumptionItem[];
  notices?: string[];
  /** Offert-Link (relativ oder absolut); wird absolut gedruckt */
  cta?: { label: string; url: string; text?: string };
  /** kWp-Band für Tracking, z. B. kwpBand(kwp) */
  kwpBand?: string;
}
