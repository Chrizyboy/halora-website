// Anfragen speichern und per Microsoft 365 (Graph) an info@halora.ch senden.
// Umgebungsvariablen (Server .env): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_SENDER (Absender-Postfach),
// LEAD_TO (Empfänger, Standard info@halora.ch), LEAD_ALLOW_OUTBOX=true (nur Test: Mails nur ins Log schreiben).
// Anfragen und Fotos liegen in der Cloudflare-Datenbank (lib/db.ts).
import { randomBytes } from 'node:crypto';
import { db, env } from './db';

export type Att = { name: string; type: string; data: Buffer };

export function hasMail() {
  return !!(env('MS_TENANT_ID') && env('MS_CLIENT_ID') && env('MS_CLIENT_SECRET') && env('MS_SENDER'));
}

let tok: { v: string; exp: number } | undefined;
async function token() {
  if (tok && tok.exp > Date.now() + 60_000) return tok.v;
  const r = await fetch(`https://login.microsoftonline.com/${env('MS_TENANT_ID')}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('MS_CLIENT_ID'), client_secret: env('MS_CLIENT_SECRET'), scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error('Graph-Token: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const j = await r.json();
  tok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return tok.v;
}

export async function sendMail(o: { to: string; subject: string; html: string; replyTo?: string; att?: Att[] }) {
  if (!hasMail()) {
    if (env('LEAD_ALLOW_OUTBOX') !== 'true') throw new Error('Kein Mailversand konfiguriert');
    console.log('[outbox] An:', o.to, '| Betreff:', o.subject, '| Anhänge:', (o.att || []).length);
    return;
  }
  // Kundenmails kommen von noreply@; Antworten sollen trotzdem bei info@ landen.
  const replyTo = o.replyTo || env('LEAD_TO', 'info@halora.ch');
  const msg = {
    message: {
      subject: o.subject,
      body: { contentType: 'HTML', content: o.html },
      toRecipients: [{ emailAddress: { address: o.to } }],
      replyTo: [{ emailAddress: { address: replyTo } }],
      attachments: (o.att || []).map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: a.type, contentBytes: a.data.toString('base64') })),
    },
    saveToSentItems: true,
  };
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env('MS_SENDER'))}/sendMail`, {
    method: 'POST', headers: { authorization: 'Bearer ' + (await token()), 'content-type': 'application/json' }, body: JSON.stringify(msg),
  });
  if (!r.ok) throw new Error('Graph sendMail: ' + r.status + ' ' + (await r.text()).slice(0, 300));
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const wrapMail = (inner: string) => `<!doctype html><html><body style="margin:0;background:#f2f2f2;font-family:Inter,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:26px 32px;border-bottom:3px solid #E8A317;font:400 28px Outfit,Arial,sans-serif;letter-spacing:-.5px">hal<span style="color:#E8A317">●</span>ra</td></tr>
<tr><td style="padding:28px 32px;font-size:15px;line-height:1.6">${inner}</td></tr>
<tr><td style="padding:18px 32px;background:#0b0b0b;color:#bbb;font-size:12.5px;line-height:1.6">Halora Energie · Aarauerstrasse 7 · 5630 Muri AG · info@halora.ch</td></tr>
</table></td></tr></table></body></html>`;

export function internMail(id: string, d: Record<string, any>, files: string[]) {
  const rows = Object.entries(d).filter(([k, v]) => v && !k.startsWith('_')).map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#666;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0">${esc(Array.isArray(v) ? v.join(', ') : v).replace(/\n/g, '<br>')}</td></tr>`).join('');
  return wrapMail(`<p style="margin:0 0 6px;color:#A87400;font-weight:600">Neue Anfrage ${esc(id)}</p>
<h1 style="margin:0 0 18px;font:500 24px Outfit,Arial,sans-serif">${esc(d.Name || '')}${d.Leistung ? ', ' + esc(d.Leistung) : ''}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14.5px">${rows}</table>
${files.length ? `<p style="margin:18px 0 0;color:#666">Fotos: ${files.map(esc).join(', ')}</p>` : ''}
<p style="margin:22px 0 0"><a href="mailto:${esc(d['E-Mail'])}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Antworten</a></p>`);
}

export function kundenMail(name: string, leistung: string) {
  return wrapMail(`<h1 style="margin:0 0 14px;font:500 26px Outfit,Arial,sans-serif">Danke${name ? ', ' + esc(name.split(' ')[0]) : ''}!</h1>
<p style="margin:0 0 14px">Wir haben Ihre Anfrage${leistung ? ' zu <b>' + esc(leistung) + '</b>' : ''} erhalten und melden uns <b>innert eines Arbeitstags</b> persönlich bei Ihnen.</p>
<p style="margin:0 0 14px">So geht es weiter:</p>
<ol style="margin:0 0 18px;padding-left:20px"><li>Wir rufen Sie an oder schreiben Ihnen und vereinbaren einen Termin.</li><li>Kostenlose Erstberatung bei Ihnen vor Ort.</li><li>Sie erhalten eine Offerte zum Fixpreis, inklusive Förderung.</li></ol>
<p style="margin:0">Freundliche Grüsse<br>Ihr Halora-Team</p>`);
}

export async function saveLead(d: Record<string, any>) {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const id = `HA-${day}-${randomBytes(3).toString('hex').toUpperCase()}`;
  const zeit = new Date().toISOString();
  await (await db()).prepare('INSERT INTO anfragen (id, zeit, daten) VALUES (?, ?, ?)').bind(id, zeit, JSON.stringify({ id, zeit, ...d })).run();
  return id;
}

// Fotos/PDF zur Anfrage in der Datenbank ablegen (in Teilen à 1 MB, D1 erlaubt max. 2 MB pro Wert).
const TEIL = 1024 * 1024;
export async function saveDatei(anfrage: string, name: string, typ: string, data: Uint8Array) {
  const d = await db(); const id = randomBytes(6).toString('hex'); const st = [];
  for (let i = 0, n = 0; i < data.length; i += TEIL, n++) st.push(d.prepare('INSERT INTO dateien (id, anfrage, name, typ, teil, daten) VALUES (?, ?, ?, ?, ?, ?)').bind(id, anfrage, name.slice(0, 120), typ, n, data.subarray(i, i + TEIL)));
  await d.batch(st);
  return id;
}

export async function ladeDatei(id: string) {
  const r = await (await db()).prepare('SELECT name, typ, daten FROM dateien WHERE id = ? ORDER BY teil').bind(id).all();
  const rows = (r.results || []) as { name: string; typ: string; daten: ArrayBuffer | number[] }[];
  if (!rows.length) return null;
  const teile = rows.map((x) => (x.daten instanceof ArrayBuffer ? new Uint8Array(x.daten) : Uint8Array.from(x.daten as number[])));
  const out = new Uint8Array(teile.reduce((a, t) => a + t.length, 0)); let o = 0;
  for (const t of teile) { out.set(t, o); o += t.length; }
  return { name: rows[0].name, typ: rows[0].typ, data: out };
}
