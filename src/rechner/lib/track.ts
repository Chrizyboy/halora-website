// Halora: Rechner-Ereignisse an die eigene Besucherzählung (ohne Cookies, siehe src/lib/stats.ts).
// Nur Ereignisname, nie Adressen oder andere Personendaten.
export type TrackEvent = string;
type Props = Record<string, string | number | boolean | undefined>;

const MAP: Record<string, string> = { calc_start: 'rechner_start', report_pdf: 'rechner_pdf' };

export function track(event: TrackEvent, _props: Props = {}) {
  try {
    const e = MAP[event];
    const z = (window as any).haloraZaehlen;
    if (e && typeof z === 'function') z(e);
  } catch { /* Messung darf nie die Seite stören */ }
}

/** Grobe Leistungsklasse statt exaktem Wert (kein Rückschluss auf ein Gebäude). */
export const kwpBand = (kwp: number) => (kwp < 10 ? '<10' : kwp < 30 ? '10-30' : kwp < 100 ? '30-100' : '>100');
