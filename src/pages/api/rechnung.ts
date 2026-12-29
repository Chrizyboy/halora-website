// Jede abgeschlossene Berechnung (Energierechner, Solarrechner, Startseite) wird nur noch gespeichert (D1, nach 1 Jahr gelöscht).
// Seit der Rechner-Prüfung (Dez. 2026): KEINE Mail an info@ und KEIN Eintrag im CRM pro Berechnung mehr.
// Fürs CRM zählt /api/zahlen/ (geöffnet, Ergebnis, Bericht, Anfrage, Abbruch-Schritt) für die Werbesteuerung.
import type { APIRoute } from 'astro';
import { saveLead } from '../../lib/lead';

import { db, nachher } from '../../lib/db';
import { herkunftAus, herkunftText } from '../../lib/herkunft';

export const prerender = false;

const hits = new Map<string, number[]>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const str = (v: unknown, n = 300) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);
const RECHNER: Record<string, string> = { energierechner: '/rechner/', solarrechner: '/solarrechner/', startseite: '/' };

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = request.headers.get('cf-connecting-ip') || clientAddress || '?';
  const now = Date.now(); const h = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  if (h.length >= 10) return json({ ok: false }, 429);
  hits.set(ip, [...h, now]);
  const b = await request.json().catch(() => null) as any;
  if (!b || b.website) return json({ ok: true });
  const tool = RECHNER[b.tool] ? String(b.tool) : 'energierechner';
  const adresse = str(b.adresse, 160).trim();
  if (adresse.length < 5) return json({ ok: false }, 422);
  // gleiche Adresse + Rechner innert 6 h nur einmal
  const doppelt = await (await db()).prepare("SELECT 1 FROM anfragen WHERE zeit >= ? AND json_extract(daten, '$.Art') = 'Berechnung' AND json_extract(daten, '$.Quelle') = ? AND lower(json_extract(daten, '$.Adresse')) = ? LIMIT 1")
    .bind(new Date(now - 6 * 3600_000).toISOString(), RECHNER[tool], adresse.toLowerCase()).first().catch(() => null);
  if (doppelt) return json({ ok: true, doppelt: true });

  const items: [string, string][] = (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((x: any) => [str(x?.[0], 80), str(x?.[1], 160)]);
  const leistungen = (Array.isArray(b.leistungen) ? b.leistungen : []).slice(0, 5).map((x: any) => str(x, 40)).join(', ');
  const d: Record<string, any> = {
    Art: 'Berechnung', Name: 'Berechnung ohne Kontaktangaben', Adresse: adresse, Leistung: leistungen,
    Nachricht: 'Hat den Rechner benutzt und das Ergebnis angesehen. Keine Kontaktangaben.',
    Details: items.map(([l, v]) => `${l}: ${v}`).join('\n'), Quelle: RECHNER[tool], EGID: str(b.egid, 20),
  };
  const herkunft = herkunftAus(b.herkunft);
  if (Object.keys(herkunft).length) { d.Herkunft = herkunftText(herkunft); d._herkunft = herkunft; }
  const id = await saveLead(d);
  // Berechnungen ohne Kontaktangaben nach einem Jahr löschen (siehe Datenschutz Ziffer 4)
  nachher((await db()).prepare("DELETE FROM anfragen WHERE zeit < ? AND json_extract(daten, '$.Art') = 'Berechnung'").bind(new Date(now - 365 * 864e5).toISOString()).run());
  return json({ ok: true, id });
};
