// Eigene Besucherstatistik, ohne Cookies und ohne Drittanbieter.
// Gespeichert wird pro Aufruf: Zeit, Seite, Herkunft (nur Domain), Gerät, Kampagne (utm_source)
// und eine tägliche Besucher-Kennung = Hash(Tagesschlüssel + IP + Browser). IP und Browser selbst
// werden NIE gespeichert; der Tagesschlüssel wechselt jeden Tag, Besucher sind über Tage nicht verfolgbar.
// Gespeichert in der Tabelle «aufrufe» der Cloudflare-Datenbank. Aufbewahrung: STATS_DAYS (Standard 400 Tage).
import { createHash, createHmac } from 'node:crypto';
import { db, env } from './db';
const SECRET = () => env('STATS_SECRET') || env('LEAD_SECRET') || env('DASH_PASS') || 'halora-stats';

export type Hit = { t: number; e: string; p: string; r?: string; d?: string; v: string; s?: string };

const BOT = /bot|crawl|spider|slurp|bing|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch/i;
export const EVENTS = ['view', 'rechner_offen', 'rechner_start', 'rechner_ergebnis', 'rechner_pdf', 'rechner_bericht', 'rechner_abbruch', 'beratung_klick', 'offerte_schritt', 'anfrage_gesendet'] as const;

const day = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }); // JJJJ-MM-TT
const geraet = (ua: string, w: number) => (/ipad|tablet/i.test(ua) || (w >= 600 && w < 1024 && /mobile|android/i.test(ua)) ? 'Tablet' : /mobi|iphone|android/i.test(ua) || (w && w < 600) ? 'Handy' : 'Computer');
const host = (u: string) => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return h; } catch { return ''; } };

export async function track(o: { e: string; p: string; ref: string; w: number; src: string; ip: string; ua: string; self: string }) {
  if (!o.ua || BOT.test(o.ua)) return false;
  if (!(EVENTS as readonly string[]).includes(o.e)) return false;
  const p = (o.p || '/').split('?')[0].replace(/[^\w/#.-]/g, '').slice(0, 120); // «#teil» = Schritt im Offertformular
  if (p.startsWith('/intern') || p.startsWith('/api')) return false;
  const key = createHmac('sha256', SECRET()).update(day()).digest();
  const v = createHash('sha256').update(key).update(o.ip).update(o.ua).digest('hex').slice(0, 16);
  let r = host(o.ref); if (r && r === o.self.replace(/^www\./, '')) r = '';
  const hit: Hit = { t: Date.now(), e: o.e, p, v, d: geraet(o.ua, o.w) };
  if (r) hit.r = r.slice(0, 80);
  if (o.src) hit.s = o.src.replace(/[^\w.-]/g, '').slice(0, 40);
  await (await db()).prepare('INSERT INTO aufrufe (t, tag, e, p, r, d, v, s) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(hit.t, day(hit.t), hit.e, hit.p, hit.r ?? null, hit.d ?? null, hit.v, hit.s ?? null).run();
  return true;
}

let lastClean = 0;
export async function lesen(tage: number): Promise<Hit[]> {
  const d = await db();
  // alte Einträge löschen (höchstens einmal pro Tag und Instanz)
  if (Date.now() - lastClean > 864e5) {
    lastClean = Date.now();
    await d.prepare('DELETE FROM aufrufe WHERE tag < ?').bind(day(Date.now() - (+env('STATS_DAYS', '400')) * 864e5)).run().catch(() => {});
  }
  const { results } = await d.prepare('SELECT t, e, p, r, d, v, s FROM aufrufe WHERE tag >= ? ORDER BY t').bind(day(Date.now() - (tage - 1) * 864e5)).all();
  return ((results || []) as any[]).map((x) => { const h: Hit = { t: x.t, e: x.e, p: x.p, v: x.v }; if (x.r) h.r = x.r; if (x.d) h.d = x.d; if (x.s) h.s = x.s; return h; });
}

export const tagVon = day;
