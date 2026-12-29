// Einheitliche Übergabe von Tool-Ergebnissen an den Offert-Wizard.
// Jedes Tool verlinkt mit offerUrl(); der Wizard liest dieselben Parameter und füllt vor.
import { href, type Lang } from '../data/site';

export type Interest = 'pv' | 'speicher' | 'wp' | 'ladestation' | 'klima' | 'dach' | 'service';

export interface LeadParams {
  interest?: Interest[];
  adresse?: string;
  egid?: string;
  flaeche?: number; // m² geeignete Dachfläche
  kwp?: number;
  ertrag?: number; // kWh/a
  verbrauch?: number; // kWh/a
  heizung?: string;
  speicher?: number; // kWh
  quelle?: string; // welches Tool
  anliegen?: 'kauf' | 'contracting'; // Gewerbe: Einstieg «Kauf prüfen» / «Contracting prüfen» → Grossprojekt im CRM
}

export function offerUrl(lang: Lang, p: LeadParams = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    q.set(k, Array.isArray(v) ? v.join(',') : typeof v === 'number' ? String(Math.round(v * 10) / 10) : v);
  }
  const s = q.toString();
  return href('offerte', lang) + (s ? '?' + s : '');
}

export function readLeadParams(search: string): LeadParams {
  const q = new URLSearchParams(search);
  const n = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  return {
    interest: q.get('interest')?.split(',').filter(Boolean) as Interest[] | undefined,
    adresse: q.get('adresse') ?? undefined,
    egid: q.get('egid') ?? undefined,
    flaeche: n('flaeche'), kwp: n('kwp'), ertrag: n('ertrag'), verbrauch: n('verbrauch'),
    heizung: q.get('heizung') ?? undefined, speicher: n('speicher'), quelle: q.get('quelle') ?? undefined,
    anliegen: (['kauf', 'contracting'] as const).find((a) => a === q.get('anliegen')),
  };
}
