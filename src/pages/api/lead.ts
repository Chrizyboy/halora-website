import type { APIRoute } from 'astro';
import { anCrm, crmDaten, rechnerDaten } from '../../lib/crm';
import { saveLead, sendMail, internMail, kundenMail, hasMail, saveDatei, kundenZeilen, pdfName, type Att } from '../../lib/lead';
import { anfragePdf } from '../../lib/anfragePdf';
// @ts-ignore (JS-Modul ohne Typen)
import { reportPdf } from '../../lib/rechnerPdf.mjs';

import { env, nachher } from '../../lib/db';
import { herkunftAus, herkunftText } from '../../lib/herkunft';

export const prerender = false;

const MAX_FILES = 8, MAX_FILE = 10 * 1024 * 1024, MAX_ATT = 3 * 1024 * 1024;
const OK_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const hits = new Map<string, number[]>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const LABEL: Record<string, string> = { photovoltaik: 'Photovoltaik', waermepumpe: 'Wärmepumpe', dachsanierung: 'Dachsanierung', klimaanlage: 'Klimaanlage', service: 'Service und Wartung', kontakt: 'Kontakt' };

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // einfache Drosselung: max. 5 Anfragen pro 10 Minuten und IP
  const ip = request.headers.get('cf-connecting-ip') || clientAddress || '?';
  const now = Date.now(); const h = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  if (h.length >= 5) return json({ ok: false, error: 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.' }, 429);
  hits.set(ip, [...h, now]);

  // Ohne Mail-Zugang (MS_*) wird die Anfrage trotzdem gespeichert (Dashboard /intern/) und ans CRM gesendet.
  const mailAn = hasMail() || env('LEAD_ALLOW_OUTBOX') === 'true';

  let fd: FormData;
  try { fd = await request.formData(); } catch { return json({ ok: false, error: 'Ungültige Anfrage.' }, 400); }
  if (String(fd.get('website') || '')) return json({ ok: true, id: 'OK' }); // Honigtopf
  const g = (k: string) => String(fd.get(k) || '').trim().slice(0, 4000);
  const calcRoh = String(fd.get('calcReport') || '').slice(0, 200_000);
  const name = g('name') || [g('vorname'), g('nachname')].filter(Boolean).join(' '), mail = g('email');
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return json({ ok: false, error: 'Bitte Vorname, Nachname und eine gültige E-Mail-Adresse angeben.' }, 422);
  if (fd.get('datenschutz') !== 'ja') return json({ ok: false, error: 'Bitte bestätigen Sie die Datenschutzerklärung.' }, 422);

  const leistungen = fd.getAll('leistung').map(String).filter(Boolean);
  const d: Record<string, any> = {
    Name: name, Firma: g('firmenname').slice(0, 120), 'E-Mail': mail, Telefon: g('telefon'), Adresse: g('adresse'), PLZ: g('plz'), Ort: g('ort'),
    Leistung: leistungen.map((l) => LABEL[l] || l).join(', '), Kunde: g('kunde'), Nachricht: g('nachricht'),
    Erreichbar: g('erreichbar'), Details: g('details'), Quelle: g('quelle') || request.headers.get('referer') || '',
    Anliegen: ['kauf', 'contracting'].includes(g('anliegen')) ? g('anliegen') : '',
    Neubau: g('neubau') === '1' ? 'ja' : '', // Energierechner: Neubau (CRM neubau: true)
    Bestand: ['erweiterung', 'speicher'].includes(g('bestand')) ? g('bestand') : '', // CRM bestehende_anlage_weg: nur «erweiterung» | «speicher» | leer; lesbarer Text steht in Details
  };
  // Version der Rechner-Annahmen, mit der die mitgeschickte Berechnung gemacht wurde
  try { if (calcRoh) { const c = JSON.parse(calcRoh); const r = rechnerDaten(c?.daten ?? c?.data?.daten); if (Object.keys(r).length) d._rechner = r; } } catch {}
  try { const v = calcRoh ? String(JSON.parse(calcRoh)?.annahmen || JSON.parse(calcRoh)?.data?.annahmen || '') : ''; if (/^\d{4}-\d{2}-\d{2}(\.\d+)?$/.test(v)) d.Annahmen = v; } catch {}
  // Herkunft (gclid, UTM, Einstiegsseite, Referrer): leere Werte fallen weg
  const herkunft = herkunftAus(fd.get('herkunft'));
  if (Object.keys(herkunft).length) { d.Herkunft = herkunftText(herkunft); d._herkunft = herkunft; }

  const id = await saveLead(d);
  const files = fd.getAll('fotos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_FILES);
  // PDFs: «Ihre Anfrage» und, wenn vom Rechner gekommen, der Solarrechner-Bericht. Dasselbe für Kundin/Kunde und Team.
  const pdfs: Att[] = [];
  try {
    const bytes = await anfragePdf({ id, zeilen: kundenZeilen(d), details: d.Details, nachricht: d.Nachricht, dateien: files.map((f) => f.name) });
    pdfs.push({ name: pdfName(id), type: 'application/pdf', data: Buffer.from(bytes) });
  } catch (e) { console.error('[lead] PDF fehlgeschlagen', id, e); }
  if (calcRoh) {
    try {
      const rp = await reportPdf(JSON.parse(calcRoh), id);
      if (rp) pdfs.push({ name: rp.filename, type: 'application/pdf', data: Buffer.from(rp.content) });
    } catch (e) { console.error('[lead] Rechner-PDF fehlgeschlagen', id, e); }
  }
  for (const p of pdfs) await saveDatei(id, p.name, p.type, p.data).catch((e) => console.error('[lead] PDF speichern', id, e));

  const att: Att[] = []; const names: string[] = []; const liste: { name: string; angehaengt: boolean }[] = []; let total = pdfs.reduce((n, p) => n + p.data.length, 0);
  if (files.length) {
    for (const f of files) {
      if (f.size > MAX_FILE || !OK_TYPES.test(f.type)) continue;
      const buf = Buffer.from(await f.arrayBuffer());
      await saveDatei(id, f.name, f.type, buf).catch((e) => console.error('[lead] Datei speichern', id, e));
      names.push(f.name);
      const passt = total + buf.length <= MAX_ATT;
      if (passt) { att.push({ name: f.name, type: f.type, data: buf }); total += buf.length; }
      liste.push({ name: f.name, angehaengt: passt });
    }
  }
  await anCrm(crmDaten(id, d, names));
  if (!mailAn) { console.error('[lead] Kein Mailversand eingerichtet (MS_* fehlt), Anfrage nur gespeichert', id); return json({ ok: true, id }); }

  try {
    await sendMail({ to: env('LEAD_TO', 'info@halora.ch'), subject: `Anfrage ${id}: ${d.Leistung || 'Kontakt'}, ${name}${d.Ort ? ', ' + d.Ort : ''}`, html: internMail(id, d, liste, pdfs.map((p) => p.name)), replyTo: mail, att: [...pdfs, ...att] });
  } catch (e) {
    // Anfrage ist gespeichert und im CRM: für die Kundin/den Kunden gilt sie als angekommen
    console.error('[lead] internes Mail fehlgeschlagen, Anfrage gespeichert', id, e);
    return json({ ok: true, id });
  }
  nachher(sendMail({ to: mail, subject: `Ihre Anfrage ${id} bei Halora Energie`, html: kundenMail(id, d, names, pdfs.map((p) => p.name)), att: pdfs }).catch((e) => console.error('[lead] Bestätigung fehlgeschlagen', id, e)));
  return json({ ok: true, id });
};
