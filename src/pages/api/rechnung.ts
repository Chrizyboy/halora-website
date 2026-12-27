// Jede abgeschlossene Berechnung (Energierechner, Solarrechner, Startseite) kommt als Lead zu Halora:
// gespeichert in LEAD_DIR, Kurzmail an info@, Eintrag im CRM. Ohne Name und Kontakt, nur Adresse und Ergebnis.
import type { APIRoute } from 'astro';
import { anCrm, crmDaten } from '../../lib/crm';
import { dachLink, esc, hasMail, kartenLink, saveLead, sendMail, wrapMail } from '../../lib/lead';

import { db, env, nachher } from '../../lib/db';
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
  await anCrm(crmDaten(id, d));
  if (hasMail()) {
    const tabelle = items.map(([l, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#666;border-bottom:1px solid #eee">${esc(l)}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">${esc(v)}</td></tr>`).join('');
    nachher(sendMail({
      to: env('LEAD_TO', 'info@halora.ch'),
      subject: `Neue Berechnung ${id}: ${adresse} (${leistungen})`,
      html: wrapMail(`<p style="margin:0 0 6px;color:#A87400;font-weight:600">Berechnung ${esc(id)} · ${esc(leistungen)}</p><p style="margin:0 0 10px">${esc(adresse)}<br><span style="color:#666">Ohne Kontaktangaben. Die Person hat den Rechner benutzt, aber noch keine Anfrage geschickt.</span></p><p style="margin:0 0 16px"><a href="${esc(dachLink(adresse))}" style="display:inline-block;margin:0 8px 8px 0;background:#E8A317;color:#111;text-decoration:none;padding:10px 16px;border-radius:999px;font-weight:600;font-size:14px">Dach auf der Karte</a><a href="${esc(kartenLink(adresse))}" style="display:inline-block;margin:0 8px 8px 0;background:#111;color:#fff;text-decoration:none;padding:10px 16px;border-radius:999px;font-weight:600;font-size:14px">Google Maps</a></p><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;border-collapse:collapse">${tabelle}</table>${d.Herkunft ? `<p style="margin:16px 0 0;font-size:13.5px;color:#666">Herkunft: ${esc(d.Herkunft)}</p>` : ''}`),
    }).catch((e) => console.error('[rechnung] Mail fehlgeschlagen', id, e)));
  }
  return json({ ok: true, id });
};
