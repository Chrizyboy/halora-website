// «Ergebnis per E-Mail» aus Solar- oder Energierechner: Bericht an die Kundin/den Kunden, Kopie an info@, Eintrag im CRM.
import type { APIRoute } from 'astro';
import { anCrm, crmDaten, rechnerDaten } from '../../lib/crm';
import { esc, hasMail, knopf, saveDatei, saveLead, sendMail, telLink, wrapMail, type Att } from '../../lib/lead';
// @ts-ignore (JS-Modul ohne Typen)
import { reportPdf } from '../../lib/rechnerPdf.mjs';

import { env, nachher } from '../../lib/db';
import { herkunftAus, herkunftText } from '../../lib/herkunft';

export const prerender = false;

const hits = new Map<string, number[]>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const str = (v: unknown, n = 300) => String(v ?? '').slice(0, n);

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = request.headers.get('cf-connecting-ip') || clientAddress || '?';
  const now = Date.now(); const h = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  if (h.length >= 5) return json({ ok: false, error: 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.' }, 429);
  hits.set(ip, [...h, now]);
  if (!hasMail() && env('LEAD_ALLOW_OUTBOX') !== 'true') return json({ ok: false, error: 'Der Versand ist im Moment nicht verfügbar. Bitte speichern Sie den Bericht als PDF.' }, 503);

  const b = await request.json().catch(() => null) as any;
  if (!b) return json({ ok: false, error: 'Ungültige Anfrage.' }, 400);
  if (b.website) return json({ ok: true, id: 'OK' }); // Honigtopf
  const mail = str(b.email, 200).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) return json({ ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' }, 422);
  if (b.consent !== true) return json({ ok: false, error: 'Bitte bestätigen Sie die Einwilligung.' }, 422);

  const r = b.report || {};
  const items: [string, string][] = (Array.isArray(r.items) ? r.items : []).slice(0, 40).map((x: any) => [str(x?.[0], 120), str(x?.[1], 200)]);
  const ann: string[] = (Array.isArray(r.assumptions) ? r.assumptions : []).slice(0, 40).map((x: any) => str(x, 400));
  const energie = b.tool === 'energierechner';
  const rechner = energie ? 'Energierechner' : 'Solarrechner';
  const titel = str(r.title, 160) || `Ihr Ergebnis aus dem ${rechner}`;
  // Gewählte Leistungen (Energierechner: aus dem Deckblatt «Erste Einschätzung · Wärmepumpe, Solaranlage»)
  const cover = energie && Array.isArray(b.calcReport?.blocks) ? b.calcReport.blocks.find((x: any) => x?.type === 'cover') : null;
  const gewaehlt = str(cover?.eyebrow, 200).split('·').pop() || '';
  const leistung = energie ? [['Solaranlage', 'Photovoltaik'], ['Wärmepumpe', 'Wärmepumpe'], ['Ladestation', 'Ladestation']].filter(([k]) => gewaehlt.includes(k)).map(([, v]) => v).join(', ') || 'Energierechner' : 'Photovoltaik';
  const mitSolar = !energie || gewaehlt.includes('Solaranlage');
  const objekt = items.find(([l]) => l === 'Objekt')?.[1] || '';

  const d: Record<string, any> = {
    Name: `${rechner}-Bericht`, 'E-Mail': mail, Telefon: str(b.telefon, 40).replace(/[^\d+ ()-]/g, '').trim(), Adresse: objekt, Leistung: leistung,
    Nachricht: b.followup ? 'Wünscht eine persönliche Einschätzung (Rückmeldung erbeten).' : 'Nur Bericht per E-Mail angefordert.',
    Details: items.map(([l, v]) => `${l}: ${v}`).join('\n'), Quelle: b.tool === 'energierechner' ? '/rechner/' : '/solarrechner/', Einwilligung: str(b.consentText, 600),
  };
  const av = String(b.calcReport?.annahmen || b.report?.annahmen || '');
  if (/^\d{4}-\d{2}-\d{2}(\.\d+)?$/.test(av)) d.Annahmen = av;
  const rw = rechnerDaten(b.calcReport?.daten || b.report?.daten); if (Object.keys(rw).length) d._rechner = rw;
  const herkunft = herkunftAus(b.herkunft);
  if (Object.keys(herkunft).length) { d.Herkunft = herkunftText(herkunft); d._herkunft = herkunft; }
  const id = await saveLead(d);
  await anCrm(crmDaten(id, d));

  // Bericht als PDF (gleich wie «Bericht als PDF» im Rechner), geht an Kundin/Kunde und Team
  let pdf: Att | undefined;
  if (b.calcReport) {
    try {
      const rp = await reportPdf(b.calcReport, id);
      if (rp) { pdf = { name: rp.filename, type: 'application/pdf', data: Buffer.from(rp.content) }; await saveDatei(id, pdf.name, pdf.type, pdf.data).catch(() => {}); }
    } catch (e) { console.error('[bericht] PDF fehlgeschlagen', id, e); }
  }

  const tabelle = `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14.5px;border-collapse:collapse">${items.map(([l, v]) => `<tr class="d-row"><td class="d-m" style="padding:8px 12px 8px 0;color:#666;border-bottom:1px solid #eee;vertical-align:top">${esc(l)}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>`;
  const kunde = wrapMail(`<h1 style="margin:0 0 10px;font:500 24px Outfit,Arial,sans-serif">${esc(titel)}</h1>
<p style="margin:0 0 18px">Hier ist Ihr Ergebnis aus dem ${rechner}${pdf ? `, den ausführlichen Bericht${mitSolar ? ' mit Luftbild' : ''} finden Sie als PDF im Anhang` : ''}. Die Werte sind eine erste Einschätzung als Bandbreite; die verbindliche Offerte erstellen wir nach einer kostenlosen Besichtigung.</p>
${tabelle}
${ann.length ? `<p style="margin:22px 0 6px;font-weight:600">So wurde gerechnet</p><ul class="d-m" style="margin:0;padding-left:18px;color:#555;font-size:13px">${ann.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
${b.followup ? '<p style="margin:20px 0 0">Sie wünschen eine persönliche Einschätzung: Wir melden uns innert zwei Arbeitstagen bei Ihnen.</p>' : ''}
<p style="margin:22px 0 0"><a href="https://www.halora.ch/offerte/" style="display:inline-block;background:#E8A317;color:#111;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Kostenlose Beratung anfragen</a></p>
<p style="margin:22px 0 0">Freundliche Grüsse<br>Ihr Halora-Team</p>`);
  try {
    await sendMail({ to: mail, subject: titel, html: kunde, att: pdf ? [pdf] : [] });
  } catch (e) {
    console.error('[bericht] Mail fehlgeschlagen', id, e);
    return json({ ok: false, error: 'Das Mail konnte nicht gesendet werden. Bitte speichern Sie den Bericht als PDF.' }, 502);
  }
  nachher(sendMail({ to: env('LEAD_TO', 'info@halora.ch'), subject: `${rechner} ${id} (${leistung}): Bericht an ${mail}${b.followup ? ', möchte Kontakt' : ''}${d.Telefon ? ', Tel. ' + d.Telefon : ''}`, html: wrapMail(`<p class="d-gold" style="margin:0 0 6px;color:#B07A00;font-weight:600">${rechner}-Bericht ${esc(id)} · ${esc(leistung)}</p><p>${esc(mail)}${b.followup ? ' <b>wünscht eine persönliche Einschätzung.</b>' : ' hat nur den Bericht angefordert.'}</p>${b.followup && telLink(d.Telefon) ? `<p style="margin:0 0 14px">${knopf(telLink(d.Telefon), 'Anrufen ' + d.Telefon, true)}${knopf('mailto:' + mail, 'Antworten')}</p>` : ''}${tabelle}${d.Herkunft ? `<p class="d-m" style="margin:16px 0 0;font-size:13.5px;color:#666">Herkunft: ${esc(d.Herkunft)}</p>` : ''}`), replyTo: mail, att: pdf ? [pdf] : [] })
    .catch((e) => console.error('[bericht] internes Mail fehlgeschlagen', id, e)));
  return json({ ok: true, id });
};
