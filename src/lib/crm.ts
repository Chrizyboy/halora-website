// Anfragen direkt ins CRM übertragen (zusätzlich zum Mail an info@).
// CRM_WEBHOOK_URL  = Eingangs-Adresse des CRM (z. B. Supabase-Funktion …/functions/v1/website-eingang)
// CRM_WEBHOOK_TOKEN = gemeinsamer Schlüssel, geht als «Authorization: Bearer …» mit.
// Ohne CRM_WEBHOOK_URL passiert nichts. Fehlgeschlagene Übertragungen landen in der Tabelle crm_offen
// und werden beim nächsten Eingang erneut versucht.
import { db, env } from './db';
import type { Herkunft } from './herkunft';

const url = () => env('CRM_WEBHOOK_URL');

async function senden(daten: Record<string, any>) {
  const r = await fetch(url(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(env('CRM_WEBHOOK_TOKEN') ? { Authorization: 'Bearer ' + env('CRM_WEBHOOK_TOKEN') } : {}) },
    body: JSON.stringify(daten),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error('CRM ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

export function crmDaten(id: string, d: Record<string, any>, dateien: string[] = []) {
  return {
    firma: 'Halora', quelle: 'website', nummer: id, eingang: new Date().toISOString(),
    // Firmenname der Kundin/des Kunden (nicht «firma», das ist der Absender Halora)
    name: d.Name || '', firmenname: d.Firma || '', email: d['E-Mail'] || '', telefon: d.Telefon || '',
    adresse: d.Adresse || '', plz: d.PLZ || '', ort: d.Ort || '',
    leistungen: String(d.Leistung || '').split(',').map((s) => s.trim()).filter(Boolean),
    kundenart: d.Kunde || '', erreichbar: d.Erreichbar || '', nachricht: d.Nachricht || '', details: d.Details || '',
    seite: d.Quelle || '', dateien,
    // Gewerbe aus dem Solarrechner: «Kauf prüfen» / «Contracting prüfen» → im CRM als Grossprojekt führen
    grossprojekt: !!d.Anliegen, anliegen: d.Anliegen || '', annahmen_version: d.Annahmen || '',
    // Herkunft der Anfrage: gclid, gbraid, wbraid, fbclid, utm_source, utm_medium, utm_campaign, utm_term, utm_content,
    // einstieg (erste Seite der Sitzung), referrer. Nur Felder mit Wert; ohne Herkunft ein leeres Objekt.
    herkunft: (d._herkunft || {}) as Herkunft,
  };
}

export async function anCrm(daten: ReturnType<typeof crmDaten>) {
  if (!url()) return;
  try { await senden(daten); }
  catch (e) {
    console.error('[crm] Übertragung fehlgeschlagen, wird später wiederholt', daten.nummer, e);
    await (await db()).prepare('INSERT OR REPLACE INTO crm_offen (nummer, daten) VALUES (?, ?)').bind(daten.nummer, JSON.stringify(daten)).run();
    return;
  }
  await nachholen().catch(() => {});
}

let laeuft = false;
export async function nachholen() {
  if (!url() || laeuft) return; laeuft = true;
  try {
    const d = await db();
    const { results } = await d.prepare('SELECT nummer, daten FROM crm_offen LIMIT 20').all();
    for (const r of (results || []) as { nummer: string; daten: string }[]) {
      try { await senden(JSON.parse(r.daten)); await d.prepare('DELETE FROM crm_offen WHERE nummer = ?').bind(r.nummer).run(); }
      catch { break; }
    }
  } finally { laeuft = false; }
}
