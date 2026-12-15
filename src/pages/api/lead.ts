import type { APIRoute } from 'astro';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { anCrm, crmDaten } from '../../lib/crm';
import { saveLead, sendMail, internMail, kundenMail, hasMail, UPLOAD_DIR, type Att } from '../../lib/lead';

export const prerender = false;

const MAX_FILES = 8, MAX_FILE = 10 * 1024 * 1024, MAX_ATT = 3 * 1024 * 1024;
const OK_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const hits = new Map<string, number[]>();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const LABEL: Record<string, string> = { photovoltaik: 'Photovoltaik', waermepumpe: 'Wärmepumpe', dachsanierung: 'Dachsanierung', klimaanlage: 'Klimaanlage', service: 'Service und Wartung', kontakt: 'Kontakt' };

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // einfache Drosselung: max. 5 Anfragen pro 10 Minuten und IP
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || clientAddress || '?';
  const now = Date.now(); const h = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  if (h.length >= 5) return json({ ok: false, error: 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.' }, 429);
  hits.set(ip, [...h, now]);

  if (!hasMail() && process.env.LEAD_ALLOW_OUTBOX !== 'true') return json({ ok: false, error: 'Das Formular ist im Moment nicht verfügbar. Bitte schreiben Sie uns an info@halora.ch.' }, 503);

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

  const id = await saveLead(d);
  const files = fd.getAll('fotos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_FILES);
  const att: Att[] = []; const names: string[] = []; let total = 0;
  if (files.length) {
    const dir = join(UPLOAD_DIR(), id); await mkdir(dir, { recursive: true });
    for (const f of files) {
      if (f.size > MAX_FILE || !OK_TYPES.test(f.type)) continue;
      const buf = Buffer.from(await f.arrayBuffer());
      await writeFile(join(dir, randomBytes(6).toString('hex') + (extname(f.name).toLowerCase().slice(0, 6) || '')), buf);
      names.push(f.name);
      if (total + buf.length <= MAX_ATT) { att.push({ name: f.name, type: f.type, data: buf }); total += buf.length; }
    }
  }
  await anCrm(crmDaten(id, d, names));
  try {
    await sendMail({ to: process.env.LEAD_TO || 'info@halora.ch', subject: `Anfrage ${id}: ${d.Leistung || 'Kontakt'}, ${name}${d.Ort ? ', ' + d.Ort : ''}`, html: internMail(id, d, names.length > att.length ? names.map((n, i) => (i < att.length ? n : n + ' (nicht angehängt, auf dem Server)')) : names), replyTo: mail, att });
  } catch (e) {
    console.error('[lead] internes Mail fehlgeschlagen', id, e);
    return json({ ok: false, error: 'Ihre Anfrage ist gespeichert, aber das Mail konnte nicht gesendet werden. Bitte schreiben Sie uns zusätzlich an info@halora.ch.' }, 502);
  }
  sendMail({ to: mail, subject: 'Ihre Anfrage bei Halora Energie', html: kundenMail(name, d.Leistung) }).catch((e) => console.error('[lead] Bestätigung fehlgeschlagen', id, e));
  return json({ ok: true, id });
};
