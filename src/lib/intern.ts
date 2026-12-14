// Zugang zum internen Dashboard: ein gemeinsames Passwort (DASH_PASS), signiertes Cookie für 12 Stunden.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LEAD_DIR } from './lead';

export const PASS = () => process.env.DASH_PASS || '';
const KEY = () => 'dash|' + PASS() + '|' + (process.env.LEAD_SECRET || '');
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
  let files: string[] = [];
  try { files = (await readdir(LEAD_DIR())).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out: Anfrage[] = [];
  for (const f of files) {
    try { const d = JSON.parse(await readFile(join(LEAD_DIR(), f), 'utf8')); if (Date.parse(d.zeit) >= seit) out.push(d); } catch {}
  }
  return out.sort((a, b) => b.zeit.localeCompare(a.zeit));
}
