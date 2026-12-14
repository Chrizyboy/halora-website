// Eigene Besucherstatistik, ohne Cookies und ohne Drittanbieter.
// Gespeichert wird pro Aufruf: Zeit, Seite, Herkunft (nur Domain), Gerät, Kampagne (utm_source)
// und eine tägliche Besucher-Kennung = Hash(Tagesschlüssel + IP + Browser). IP und Browser selbst
// werden NIE gespeichert; der Tagesschlüssel wechselt jeden Tag, Besucher sind über Tage nicht verfolgbar.
// Dateien: STATS_DIR/JJJJ-MM-TT.jsonl (eine Zeile pro Ereignis). Aufbewahrung: STATS_DAYS (Standard 400 Tage).
import { appendFile, mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, createHmac } from 'node:crypto';

const env = (k: string, d = '') => process.env[k] ?? d;
export const STATS_DIR = () => env('STATS_DIR', './data/stats');
const SECRET = () => env('STATS_SECRET') || env('LEAD_SECRET') || env('DASH_PASS') || 'halora-stats';

export type Hit = { t: number; e: string; p: string; r?: string; d?: string; v: string; s?: string };

const BOT = /bot|crawl|spider|slurp|bing|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch/i;
export const EVENTS = ['view', 'rechner_start', 'rechner_pdf', 'beratung_klick'] as const;

const day = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }); // JJJJ-MM-TT
const geraet = (ua: string, w: number) => (/ipad|tablet/i.test(ua) || (w >= 600 && w < 1024 && /mobile|android/i.test(ua)) ? 'Tablet' : /mobi|iphone|android/i.test(ua) || (w && w < 600) ? 'Handy' : 'Computer');
const host = (u: string) => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return h; } catch { return ''; } };

export async function track(o: { e: string; p: string; ref: string; w: number; src: string; ip: string; ua: string; self: string }) {
  if (!o.ua || BOT.test(o.ua)) return false;
  if (!(EVENTS as readonly string[]).includes(o.e)) return false;
  const p = (o.p || '/').split('?')[0].slice(0, 120);
  if (p.startsWith('/intern') || p.startsWith('/api')) return false;
  const key = createHmac('sha256', SECRET()).update(day()).digest();
  const v = createHash('sha256').update(key).update(o.ip).update(o.ua).digest('hex').slice(0, 16);
  let r = host(o.ref); if (r && r === o.self.replace(/^www\./, '')) r = '';
  const hit: Hit = { t: Date.now(), e: o.e, p, v, d: geraet(o.ua, o.w) };
  if (r) hit.r = r.slice(0, 80);
  if (o.src) hit.s = o.src.replace(/[^\w.-]/g, '').slice(0, 40);
  await mkdir(STATS_DIR(), { recursive: true });
  await appendFile(join(STATS_DIR(), day() + '.jsonl'), JSON.stringify(hit) + '\n');
  return true;
}

let lastClean = 0;
export async function lesen(tage: number): Promise<Hit[]> {
  const dir = STATS_DIR(); let files: string[] = [];
  try { files = (await readdir(dir)).filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort(); } catch { return []; }
  const von = day(Date.now() - (tage - 1) * 864e5);
  // alte Dateien löschen (einmal pro Tag)
  if (Date.now() - lastClean > 864e5) {
    lastClean = Date.now(); const keep = day(Date.now() - (+env('STATS_DAYS', '400')) * 864e5);
    for (const f of files) if (f.slice(0, 10) < keep) await unlink(join(dir, f)).catch(() => {});
  }
  const out: Hit[] = [];
  for (const f of files) {
    if (f.slice(0, 10) < von) continue;
    const txt = await readFile(join(dir, f), 'utf8').catch(() => '');
    for (const l of txt.split('\n')) { if (!l) continue; try { out.push(JSON.parse(l)); } catch {} }
  }
  return out;
}

export const tagVon = day;
