// Speicher auf Cloudflare: eine D1-Datenbank (SQLite) für Anfragen, Statistik, Fotos und die CRM-Warteschlange.
// Einstellungen und Geheimnisse kommen aus den Cloudflare-Variablen (Dashboard), lokal aus .dev.vars.
import { env as cf, waitUntil } from 'cloudflare:workers';

export const env = (k: string, d = ''): string => {
  const v = (cf as any)?.[k] ?? (globalThis as any).process?.env?.[k];
  return typeof v === 'string' && v !== '' ? v : d;
};

type D1 = { prepare(q: string): any; batch(s: any[]): Promise<any[]>; exec(q: string): Promise<any> };
let bereit: Promise<void> | undefined;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS anfragen (id TEXT PRIMARY KEY, zeit TEXT NOT NULL, daten TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS anfragen_zeit ON anfragen(zeit)`,
  `CREATE TABLE IF NOT EXISTS aufrufe (t INTEGER NOT NULL, tag TEXT NOT NULL, e TEXT, p TEXT, r TEXT, d TEXT, v TEXT, s TEXT)`,
  `CREATE INDEX IF NOT EXISTS aufrufe_tag ON aufrufe(tag)`,
  `CREATE TABLE IF NOT EXISTS dateien (id TEXT NOT NULL, anfrage TEXT NOT NULL, name TEXT, typ TEXT, teil INTEGER NOT NULL, daten BLOB, PRIMARY KEY (id, teil))`,
  `CREATE INDEX IF NOT EXISTS dateien_anfrage ON dateien(anfrage)`,
  `CREATE TABLE IF NOT EXISTS crm_offen (nummer TEXT PRIMARY KEY, daten TEXT NOT NULL)`,
];

export async function db(): Promise<D1> {
  const d = (cf as any)?.DB as D1 | undefined;
  if (!d) throw new Error('Datenbank DB fehlt (Cloudflare-Bindung)');
  bereit ??= d.batch(SCHEMA.map((q) => d.prepare(q))).then(() => {}).catch((e) => { bereit = undefined; throw e; });
  await bereit;
  return d;
}

// Arbeit nach der Antwort zu Ende führen (z. B. Bestätigungsmail), ohne den Besucher warten zu lassen.
export const nachher = (p: Promise<unknown>) => { const q = p.catch((e) => console.error('[nachher]', e)); try { waitUntil(q); } catch {} };
