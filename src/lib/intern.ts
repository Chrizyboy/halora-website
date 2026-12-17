// Zugang zum internen Dashboard: ein gemeinsames Passwort (DASH_PASS), signiertes Cookie für 12 Stunden.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, env } from './db';

export const PASS = () => env('DASH_PASS');
const KEY = () => 'dash|' + PASS() + '|' + env('LEAD_SECRET');
const sig = (s: string) => createHmac('sha256', KEY()).update(s).digest('hex');
export const COOKIE = 'ha_intern';
const DAUER = 12 * 3600e3;

export function ausstellen() { const bis = String(Date.now() + DAUER); return bis + '.' + sig(bis); }
export function gueltig(c?: string) {
  if (!PASS() || !c) return false;
  const [bis, s] = c.split('.'); if (!bis || !s || +bis < Date.now()) return false;
  const a = Buffer.from(sig(bis)), b = Buffer.from(s);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function passtPasswort(p: string) {
  const a = Buffer.from(sig('pw|' + p)), b = Buffer.from(sig('pw|' + PASS()));
  return !!PASS() && timingSafeEqual(a, b);
}

// einfache Bremse gegen Durchprobieren: 5 Versuche pro 15 Minuten und IP
const versuche = new Map<string, number[]>();
export function gebremst(ip: string) {
  const now = Date.now(); const h = (versuche.get(ip) || []).filter((t) => now - t < 15 * 60e3);
  versuche.set(ip, h); return h.length >= 5;
}
export function fehlversuch(ip: string) { versuche.set(ip, [...(versuche.get(ip) || []), Date.now()]); }

export type Anfrage = { id: string; zeit: string; Name?: string; Ort?: string; PLZ?: string; Leistung?: string; Quelle?: string };
export async function anfragen(seit: number): Promise<Anfrage[]> {
  try {
    const { results } = await (await db()).prepare('SELECT daten FROM anfragen WHERE zeit >= ? ORDER BY zeit DESC').bind(new Date(seit).toISOString()).all();
    return ((results || []) as { daten: string }[]).map((r) => JSON.parse(r.daten));
  } catch (e) { console.error('[intern] Anfragen lesen', e); return []; }
}

export async function dateienVon(ids: string[]) {
  if (!ids.length) return new Map<string, { id: string; name: string }[]>();
  const { results } = await (await db()).prepare(`SELECT DISTINCT id, anfrage, name FROM dateien WHERE anfrage IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const m = new Map<string, { id: string; name: string }[]>();
  for (const r of (results || []) as { id: string; anfrage: string; name: string }[]) m.set(r.anfrage, [...(m.get(r.anfrage) || []), { id: r.id, name: r.name }]);
  return m;
}
