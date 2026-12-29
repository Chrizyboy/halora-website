// Zählung für die Werbesteuerung im CRM (Rechner-Prüfung Punkt 13). Keine Personendaten, nur Summen pro Tag.
// GET /api/zahlen/?von=JJJJ-MM-TT&bis=JJJJ-MM-TT  mit «Authorization: Bearer <CRM_WEBHOOK_TOKEN>»
// Antwort: { stand, tage: [{ tag, quelle, ereignis, teil, anzahl, besucher }] }
//   ereignis: rechner_offen, rechner_start, rechner_ergebnis, rechner_pdf, rechner_bericht, rechner_abbruch,
//             beratung_klick, offerte_schritt, anfrage_gesendet, view
//   teil:     bei rechner_abbruch «<rechner>-<letzter Schritt>», bei offerte_schritt der Schritt, sonst leer
//   quelle:   utm_source, «google-ads» oder «meta-ads»; leer = direkt/organisch
import type { APIRoute } from 'astro';
import { db, env } from '../../lib/db';

export const prerender = false;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const tagOk = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export const GET: APIRoute = async ({ request, url }) => {
  const token = env('CRM_WEBHOOK_TOKEN');
  if (!token || request.headers.get('authorization') !== 'Bearer ' + token) return json({ ok: false }, 401);
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
  const bis = tagOk(url.searchParams.get('bis')) || heute;
  const von = tagOk(url.searchParams.get('von')) || new Date(Date.parse(bis) - 29 * 864e5).toISOString().slice(0, 10);
  if (Date.parse(bis) - Date.parse(von) > 400 * 864e5) return json({ ok: false, error: 'höchstens 400 Tage' }, 400);
  const { results } = await (await db()).prepare(
    `SELECT tag, COALESCE(s, '') AS quelle, e AS ereignis,
            CASE WHEN e IN ('rechner_abbruch', 'offerte_schritt') AND instr(p, '#') > 0 THEN substr(p, instr(p, '#') + 1) ELSE '' END AS teil,
            COUNT(*) AS anzahl, COUNT(DISTINCT v) AS besucher
       FROM aufrufe WHERE tag >= ? AND tag <= ? AND (e <> 'view' OR p LIKE '/solarrechner%' OR p LIKE '/rechner%' OR p LIKE '/offerte%')
      GROUP BY tag, quelle, ereignis, teil ORDER BY tag`,
  ).bind(von, bis).all();
  return json({ ok: true, stand: new Date().toISOString(), von, bis, tage: results || [] });
};
