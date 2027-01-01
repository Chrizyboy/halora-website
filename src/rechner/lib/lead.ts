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
  verbrauch?: number; // kWh/a gesamt, inkl. neuer Wärmepumpe und neuem E-Auto (gleich wie im Bericht)
  haushalt?: number; // kWh/a Haushalt bzw. Betrieb ohne neue Wärmepumpe / neues E-Auto
  waermepumpe?: 'neu' | 'basis'; // neu = kommt dazu, basis = schon im Verbrauch
  eauto?: 'neu' | 'basis';
  heizung?: string;
  speicher?: number; // kWh
  quelle?: string; // welches Tool
  bestand?: 'erweiterung' | 'speicher'; // bestehende Anlage laut Register: gewählter Weg (Prüfung 30.12.2026)
  bestand_kw?: number;
  gebaeude?: 'efh' | 'mfh' | 'betrieb'; // im Rechner gewählte Gebäudeart, gilt im Formular vor dem Gebäuderegister (Prüfung 1.1.2027)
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
    haushalt: n('haushalt'), waermepumpe: (['neu', 'basis'] as const).find((a) => a === q.get('waermepumpe')), eauto: (['neu', 'basis'] as const).find((a) => a === q.get('eauto')),
    heizung: q.get('heizung') ?? undefined, speicher: n('speicher'), quelle: q.get('quelle') ?? undefined,
    anliegen: (['kauf', 'contracting'] as const).find((a) => a === q.get('anliegen')),
    bestand: (['erweiterung', 'speicher'] as const).find((a) => a === q.get('bestand')), bestand_kw: n('bestand_kw'),
  };
}
