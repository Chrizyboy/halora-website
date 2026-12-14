// Anfragen direkt ins CRM übertragen (zusätzlich zum Mail an info@).
// CRM_WEBHOOK_URL  = Eingangs-Adresse des CRM (z. B. Supabase-Funktion …/functions/v1/website-eingang)
// CRM_WEBHOOK_TOKEN = gemeinsamer Schlüssel, geht als «Authorization: Bearer …» mit.
// Ohne CRM_WEBHOOK_URL passiert nichts. Fehlgeschlagene Übertragungen landen in LEAD_DIR/crm-offen/
// und werden beim nächsten Eingang erneut versucht.
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LEAD_DIR } from './lead';

const url = () => process.env.CRM_WEBHOOK_URL || '';
const offen = () => join(LEAD_DIR(), 'crm-offen');

async function senden(daten: Record<string, any>) {
  const r = await fetch(url(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(process.env.CRM_WEBHOOK_TOKEN ? { Authorization: 'Bearer ' + process.env.CRM_WEBHOOK_TOKEN } : {}) },
    body: JSON.stringify(daten),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error('CRM ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

export function crmDaten(id: string, d: Record<string, any>, dateien: string[] = []) {
  return {
    firma: 'Halora', quelle: 'website', nummer: id, eingang: new Date().toISOString(),
    name: d.Name || '', email: d['E-Mail'] || '', telefon: d.Telefon || '',
    adresse: d.Adresse || '', plz: d.PLZ || '', ort: d.Ort || '',
    leistungen: String(d.Leistung || '').split(',').map((s) => s.trim()).filter(Boolean),
    kundenart: d.Kunde || '', erreichbar: d.Erreichbar || '', nachricht: d.Nachricht || '', details: d.Details || '',
    seite: d.Quelle || '', dateien,
  };
}

export async function anCrm(daten: ReturnType<typeof crmDaten>) {
  if (!url()) return;
  try { await senden(daten); }
  catch (e) {
    console.error('[crm] Übertragung fehlgeschlagen, wird später wiederholt', daten.nummer, e);
    await mkdir(offen(), { recursive: true });
    await writeFile(join(offen(), daten.nummer + '.json'), JSON.stringify(daten));
  }
  nachholen().catch(() => {});
}

let laeuft = false;
export async function nachholen() {
  if (!url() || laeuft) return; laeuft = true;
  try {
    const fs = (await readdir(offen()).catch(() => [] as string[])).filter((f) => f.endsWith('.json'));
    for (const f of fs) {
      try { await senden(JSON.parse(await readFile(join(offen(), f), 'utf8'))); await unlink(join(offen(), f)); }
      catch { break; }
    }
  } finally { laeuft = false; }
}
