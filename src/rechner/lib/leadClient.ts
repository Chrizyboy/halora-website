// Halora: vereinfachter Browser-Client. Nur «Ergebnis per E-Mail» → /api/bericht/ (Server: src/pages/api/bericht.ts).
import { herkunftLesen } from '../../lib/herkunft';
export type LeadLang = 'de' | 'fr';
export type LeadResult = { ok: true; id: string } | { ok: false; code: string; message: string; retryable: boolean };

/* ---------- Für B1/B2: «Ergebnis per E-Mail» ---------- */

export interface ReportPayload {
  /** Überschrift, z. B. «Solarrechner – Ihr Ergebnis» */
  title?: string;
  /** Zeilen [Bezeichnung, Wert] – Werte als Bandbreite formatieren (konservativ – optimistisch) */
  items: [string, string][];
  /** Annahmen in Klartext */
  assumptions?: string[];
  /** Quelle(n) und Stichtag */
  source?: string;
  date?: string;
  /** frei: Kennzahlen für die interne Auswertung (nur Zahlen/kurze Strings, keine Personendaten) */
  data?: Record<string, string | number | boolean>;
}

/**
 * Sendet ein Rechner-Ergebnis an die angegebene E-Mail-Adresse (und als Lead an Halora).
 * consentText = exakt der angezeigte Einwilligungstext; followup = Kunde wünscht Kontaktaufnahme.
 */
export async function sendReportEmail(args: {
  lang: LeadLang; email: string; name?: string; tool: string; report: ReportPayload;
  consent: boolean; consentText: string; consentVersion?: string; followup?: boolean; startedAt: number; honeypot?: string;
  calcReport?: unknown; telefon?: string;
}): Promise<LeadResult> {
  const fail = (m: string): LeadResult => ({ ok: false, code: 'server', message: m, retryable: true });
  try {
    const r = await fetch('/api/bericht/', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: args.email, tool: args.tool, report: args.report, consent: args.consent, consentText: args.consentText, followup: !!args.followup, telefon: args.telefon || '', calcReport: args.calcReport, website: args.honeypot ?? '', ms: Date.now() - args.startedAt, herkunft: herkunftLesen() }),
    });
    const b = await r.json().catch(() => null);
    if (r.ok && b?.ok) { try { (window as any).haloraZaehlen?.('rechner_bericht'); } catch {} return { ok: true, id: String(b.id) }; }
    return fail(b?.error || 'Das Senden hat nicht geklappt. Bitte versuchen Sie es nochmals oder schreiben Sie an info@halora.ch.');
  } catch { return fail('Keine Verbindung zum Server. Bitte versuchen Sie es gleich nochmals.'); }
}
