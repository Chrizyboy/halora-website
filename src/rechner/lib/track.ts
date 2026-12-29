// Halora: Rechner-Ereignisse an die eigene Besucherzählung (ohne Cookies, siehe src/lib/stats.ts).
// Nur Ereignisname, nie Adressen oder andere Personendaten.
export type TrackEvent = string;
type Props = Record<string, string | number | boolean | undefined>;

const MAP: Record<string, string> = { calc_open: 'rechner_offen', calc_start: 'rechner_start', calc_done: 'rechner_ergebnis', report_pdf: 'rechner_pdf', report_mail: 'rechner_bericht' };

export function track(event: TrackEvent, _props: Props = {}) {
  try {
    const e = MAP[event];
    const z = (window as any).haloraZaehlen;
    if (e && typeof z === 'function') z(e, typeof _props.teil === 'string' ? _props.teil : '');
  } catch { /* Messung darf nie die Seite stören */ }
}

/** Grobe Leistungsklasse statt exaktem Wert (kein Rückschluss auf ein Gebäude). */
export const kwpBand = (kwp: number) => (kwp < 10 ? '<10' : kwp < 30 ? '10-30' : kwp < 100 ? '30-100' : '>100');

/**
 * Rechner-Trichter für die Werbesteuerung (Zählung ohne Personendaten):
 * geöffnet → Ergebnis → Bericht → Anfrage. Wer vor dem Ergebnis geht, wird mit dem letzten Schritt als «Abbruch» gezählt.
 * Aufruf: const f = funnel('solarrechner'); f.step('dach'); f.done();
 */
export function funnel(tool: string) {
  let last = 'start', done = false, sent = false;
  track('calc_open', { teil: tool });
  const bye = () => {
    if (done || sent || document.visibilityState !== 'hidden') return;
    sent = true;
    try { (window as any).haloraZaehlen?.('rechner_abbruch', `${tool}-${last}`); } catch {}
  };
  try { document.addEventListener('visibilitychange', bye); addEventListener('pagehide', bye); } catch {}
  return {
    step(s: string) { last = s; sent = false; },
    done() { done = true; },
  };
}
