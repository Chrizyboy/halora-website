import type { APIRoute } from 'astro';
import { anCrm, crmDaten } from '../../lib/crm';
import { saveLead, sendMail, internMail, kundenMail, hasMail, saveDatei, type Att } from '../../lib/lead';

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
  const name = g('name') || [g('vorname'), g('nachname')].filter(Boolean).join(' '), mail = g('email');
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return json({ ok: false, error: 'Bitte Vorname, Nachname und eine gültige E-Mail-Adresse angeben.' }, 422);
  if (fd.get('datenschutz') !== 'ja') return json({ ok: false, error: 'Bitte bestätigen Sie die Datenschutzerklärung.' }, 422);

  const leistungen = fd.getAll('leistung').map(String).filter(Boolean);
  const d: Record<string, any> = {
    Name: name, 'E-Mail': mail, Telefon: g('telefon'), Adresse: g('adresse'), PLZ: g('plz'), Ort: g('ort'),
    Leistung: leistungen.map((l) => LABEL[l] || l).join(', '), Kunde: g('kunde'), Nachricht: g('nachricht'),
    Erreichbar: g('erreichbar'), Details: g('details'), Quelle: g('quelle') || request.headers.get('referer') || '',
  };
  // Herkunft (gclid, UTM, Einstiegsseite, Referrer): leere Werte fallen weg
  const herkunft = herkunftAus(fd.get('herkunft'));
  if (Object.keys(herkunft).length) { d.Herkunft = herkunftText(herkunft); d._herkunft = herkunft; }

  const id = await saveLead(d);
  const files = fd.getAll('fotos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_FILES);
  const att: Att[] = []; const names: string[] = []; let total = 0;
  if (files.length) {
    for (const f of files) {
      if (f.size > MAX_FILE || !OK_TYPES.test(f.type)) continue;
      const buf = Buffer.from(await f.arrayBuffer());
      await saveDatei(id, f.name, f.type, buf).catch((e) => console.error('[lead] Datei speichern', id, e));
      names.push(f.name);
      if (total + buf.length <= MAX_ATT) { att.push({ name: f.name, type: f.type, data: buf }); total += buf.length; }
    }
  }
  await anCrm(crmDaten(id, d, names));
  if (!mailAn) { console.error('[lead] Kein Mailversand eingerichtet (MS_* fehlt), Anfrage nur gespeichert', id); return json({ ok: true, id }); }
  try {
    await sendMail({ to: env('LEAD_TO', 'info@halora.ch'), subject: `Anfrage ${id}: ${d.Leistung || 'Kontakt'}, ${name}${d.Ort ? ', ' + d.Ort : ''}`, html: internMail(id, d, names.length > att.length ? names.map((n, i) => (i < att.length ? n : n + ' (nicht angehängt, im Dashboard)')) : names), replyTo: mail, att });
  } catch (e) {
    // Anfrage ist gespeichert und im CRM: für die Kundin/den Kunden gilt sie als angekommen
    console.error('[lead] internes Mail fehlgeschlagen, Anfrage gespeichert', id, e);
    return json({ ok: true, id });
  }
  nachher(sendMail({ to: mail, subject: 'Ihre Anfrage bei Halora Energie', html: kundenMail(name, d.Leistung) }).catch((e) => console.error('[lead] Bestätigung fehlgeschlagen', id, e)));
  return json({ ok: true, id });
};
