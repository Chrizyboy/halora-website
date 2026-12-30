// Anfragen speichern und per Microsoft 365 (Graph) an info@halora.ch senden.
// Umgebungsvariablen (Server .env): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_SENDER (Absender-Postfach),
// LEAD_TO (Empfänger, Standard info@halora.ch), LEAD_ALLOW_OUTBOX=true (nur Test: Mails nur ins Log schreiben).
// Anfragen und Fotos liegen in der Cloudflare-Datenbank (lib/db.ts).
import { randomBytes } from 'node:crypto';
import { db, env } from './db';
import { firma, telHref } from '../site';
import { oeffnungszeiten } from './anfragePdf';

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

// Mail-Rahmen: Kopf schwarz mit dem Original-Logo (PNG aus der Vektor-Vorlage, public/img/mail/), damit es in hellem
// und dunklem Modus gleich aussieht. Dunkler Modus: Klassen d-* werden per prefers-color-scheme umgefärbt.
const LOGO_URL = 'https://www.halora.ch/img/mail/halora-logo-weiss.png';
export const wrapMail = (inner: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){
.d-bg{background:#000!important}.d-card{background:#1c1c1e!important;color:#f2f2f2!important}
.d-card td,.d-card p,.d-card li,.d-card h1,.d-card b{color:#f2f2f2!important}
.d-card .d-m,.d-card .d-m *{color:#a1a1a6!important}.d-card .d-row td{border-color:#38383a!important}
.d-box{background:#2c2c2e!important}.d-b2{background:transparent!important;color:#fff!important;border-color:#E8A317!important}
.d-card a.d-link,.d-card .d-gold{color:#E8A317!important}
}
</style></head>
<body class="d-bg" style="margin:0;background:#f2f2f2;font-family:Inter,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="d-bg" style="background:#f2f2f2"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" class="d-card" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td bgcolor="#0b0b0b" style="padding:24px 32px 22px;background:#0b0b0b;border-bottom:3px solid #E8A317"><img src="${LOGO_URL}" width="120" height="33" alt="halora" style="display:block;border:0;width:120px;height:auto;color:#ffffff;font:400 26px Arial,sans-serif"></td></tr>
<tr><td style="padding:28px 32px;font-size:15px;line-height:1.6">${inner}</td></tr>
<tr><td bgcolor="#0b0b0b" style="padding:18px 32px;background:#0b0b0b;color:#bbbbbb;font-size:12.5px;line-height:1.6">${esc(firma.name)} · ${esc(firma.strasse)} · ${esc(firma.plz)} ${esc(firma.ort)}<br>${firma.telefon ? `<a href="${telHref()}" style="color:#bbbbbb;text-decoration:none">${esc(firma.telefon)}</a> · ` : ''}<a href="mailto:${esc(firma.mail)}" style="color:#bbbbbb;text-decoration:none">${esc(firma.mail)}</a> · <a href="https://www.halora.ch/" style="color:#bbbbbb;text-decoration:none">halora.ch</a></td></tr>
</table></td></tr></table></body></html>`;

// Bausteine für die Mails
export const knopf = (href: string, text: string, gold = false) => gold
  ? `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;background:#E8A317;color:#111111;text-decoration:none;padding:11px 18px;border:1.5px solid #E8A317;border-radius:999px;font-weight:600;font-size:14px">${esc(text)}</a>`
  : `<a href="${esc(href)}" class="d-b2" style="display:inline-block;margin:0 8px 8px 0;background:#ffffff;color:#111111;text-decoration:none;padding:11px 18px;border:1.5px solid #111111;border-radius:999px;font-weight:600;font-size:14px">${esc(text)}</a>`;
const tabelle = (rows: [string, string][]) => `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14.5px;border-collapse:collapse">${rows.filter(([, v]) => v).map(([k, v]) => `<tr class="d-row"><td class="d-m" style="padding:7px 14px 7px 0;color:#666;vertical-align:top;white-space:nowrap;border-bottom:1px solid #eee">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #eee">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>`;
const zwischentitel = (t: string) => `<p style="margin:24px 0 8px;font-weight:600">${esc(t)}</p>`;
/** tel:-Link aus einer Schweizer Nummer (079 …, +41 …, 0041 …); leer, wenn es keine Nummer ist */
export const telLink = (t: string) => { const n = String(t || '').replace(/[^\d+]/g, '').replace(/^00/, '+'); return n.length >= 9 ? 'tel:' + (n.startsWith('+') ? n : '+41' + n.replace(/^0/, '')) : ''; };
/** Kartenlink zur Adresse (Google Maps, öffnet am Handy die Karten-App) */
export const kartenLink = (adr: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(adr);
/** Dach auf map.geo.admin.ch mit der Ebene «Eignung Dächer» (sonnendach) */
export const dachLink = (adr: string) => 'https://map.geo.admin.ch/?lang=de&topic=energie&layers=ch.bfe.solarenergie-eignung-daecher&swisssearch=' + encodeURIComponent(adr);
export const adresseVon = (d: Record<string, any>) => [d.Adresse, [d.PLZ, d.Ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
export const pdfName = (id: string) => `Halora-Anfrage-${id}.pdf`;

/** Angaben der Kundin/des Kunden für Kundenmail und PDF (ohne Herkunft, Quelle und interne Felder) */
export const kundenZeilen = (d: Record<string, any>): [string, string][] => [
  ['Name', d.Name], ['Firma', d.Firma], ['E-Mail', d['E-Mail']], ['Telefon', d.Telefon], ['Adresse', adresseVon(d)],
  ['Leistung', d.Leistung], ['Kundenart', d.Kunde], ...(d.Neubau === 'ja' ? [['Gebäude', 'Neubau'] as [string, string]] : []), ['Erreichbar', d.Erreichbar],
];

export function internMail(id: string, d: Record<string, any>, dateien: { name: string; angehaengt: boolean }[], pdfs: string[]) {
  const adr = adresseVon(d), tel = telLink(d.Telefon);
  const knoepfe = [tel && knopf(tel, 'Anrufen ' + d.Telefon, true), d['E-Mail'] && knopf(`mailto:${d['E-Mail']}?subject=${encodeURIComponent('Ihre Anfrage ' + id + ' bei Halora Energie')}`, 'Antworten'), adr && knopf(kartenLink(adr), 'Adresse auf der Karte')].filter(Boolean).join('');
  const rows: [string, string][] = [
    ['Name', d.Name], ['Firma', d.Firma], ['Telefon', d.Telefon], ['E-Mail', d['E-Mail']], ['Adresse', adr], ['Leistung', d.Leistung], ['Kundenart', d.Kunde], ...(d.Neubau === 'ja' ? [['Gebäude', 'Neubau'] as [string, string]] : []), ['Erreichbar', d.Erreichbar],
  ];
  const fehlt = dateien.filter((f) => !f.angehaengt);
  return wrapMail(`<p class="d-gold" style="margin:0 0 6px;color:#B07A00;font-weight:600">Neue Anfrage ${esc(id)}</p>
<h1 style="margin:0 0 16px;font:500 24px Outfit,Arial,sans-serif">${esc(d.Name || '')}${d.Leistung ? ', ' + esc(d.Leistung) : ''}</h1>
${knoepfe ? `<p style="margin:0 0 14px">${knoepfe}</p>` : ''}
${tabelle(rows)}
${d.Details ? zwischentitel('Vorhaben (Assistent und Rechner)') + tabelle(String(d.Details).split('\n').filter(Boolean).map((z) => { const i = z.indexOf(': '); return (i > 0 && i < 70 ? [z.slice(0, i), z.slice(i + 2)] : ['', z]) as [string, string]; })) : ''}
${d.Nachricht ? zwischentitel('Nachricht') + `<p style="margin:0;padding:12px 14px;background:#f6f6f7;border-radius:10px" class="d-box">${esc(d.Nachricht).replace(/\n/g, '<br>')}</p>` : ''}
${zwischentitel('Anhänge')}<ul style="margin:0;padding-left:18px;font-size:14px">${pdfs.map((n) => `<li>${esc(n)} <span class="d-m" style="color:#666">(gleich wie beim Kunden)</span></li>`).join('')}${dateien.map((f) => `<li>${esc(f.name)}${f.angehaengt ? '' : ' <span style="color:#A87400">(zu gross fürs Mail, liegt im Dashboard)</span>'}</li>`).join('')}${!pdfs.length && !dateien.length ? '<li style="color:#666">keine</li>' : ''}</ul>
${fehlt.length ? `<p style="margin:8px 0 0;font-size:13.5px"><a href="https://www.halora.ch/intern/" class="d-link" style="color:#A87400">Dashboard öffnen</a></p>` : ''}
${zwischentitel('Woher kommt die Anfrage')}${tabelle([['Herkunft', d.Herkunft || 'direkt / unbekannt'], ['Formular', d.Quelle]])}`);
}

export function kundenMail(id: string, d: Record<string, any>, dateien: string[], pdfs: string[]) {
  const vorname = String(d.Name || '').split(' ')[0];
  const kurz: [string, string][] = [['Anfrage-Nr.', id], ['Leistung', d.Leistung], ['Adresse', adresseVon(d)], ['Telefon', d.Telefon], ['Dateien', dateien.length ? `${dateien.length} ${dateien.length === 1 ? 'Datei' : 'Dateien'} erhalten` : '']];
  return wrapMail(`<h1 style="margin:0 0 14px;font:500 26px Outfit,Arial,sans-serif">Danke${vorname ? ', ' + esc(vorname) : ''}!</h1>
<p style="margin:0 0 16px">Wir haben Ihre Anfrage${d.Leistung ? ' zu <b>' + esc(d.Leistung) + '</b>' : ''} erhalten und melden uns <b>innert eines Arbeitstags</b> persönlich bei Ihnen.</p>
${tabelle(kurz)}
${pdfs.length ? `<p class="d-m" style="margin:14px 0 0;font-size:14px;color:#555">${pdfs.length > 1 ? 'Im Anhang finden Sie alle Ihre Angaben und Ihren Bericht aus dem Rechner als PDF.' : 'Alle Ihre Angaben finden Sie im PDF im Anhang.'} Fehlt etwas oder hat sich etwas geändert? Antworten Sie einfach auf dieses Mail.</p>` : ''}
${zwischentitel('So geht es weiter')}
<ol style="margin:0 0 18px;padding-left:20px"><li>Wir rufen Sie an oder schreiben Ihnen und vereinbaren einen Termin.</li><li>Kostenlose Erstberatung bei Ihnen vor Ort.</li><li>Sie erhalten eine Offerte zum Fixpreis. Die Förderung beantragen wir für Sie.</li></ol>
${firma.telefon ? `<p style="margin:0 0 18px">Lieber gleich sprechen? Rufen Sie uns an: <a href="${telHref()}" class="d-link" style="color:#111;font-weight:600">${esc(firma.telefon)}</a><br><span class="d-m" style="color:#666;font-size:13.5px">${esc(oeffnungszeiten())}</span></p>` : ''}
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
