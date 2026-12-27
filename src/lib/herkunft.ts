// Herkunft einer Anfrage (Google Ads, UTM-Kampagne, Einstiegsseite, verweisende Seite).
// Browser: beim ersten Seitenaufruf aus der Adresse lesen und für die Sitzung merken (sessionStorage, kein Cookie).
// Ein neuer Anzeigen-Klick (neue gclid/gbraid/wbraid/fbclid oder neue UTM-Werte) ersetzt die ältere Herkunft.
// Server: herkunftAus() prüft die mitgeschickten Werte und lässt nur bekannte, nicht leere Felder durch.

export const HERKUNFT_FELDER = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'einstieg', 'referrer'] as const;
export type Herkunft = Partial<Record<(typeof HERKUNFT_FELDER)[number], string>>;

const URL_FELDER = HERKUNFT_FELDER.filter((k) => k !== 'einstieg' && k !== 'referrer');
const KEY = 'halora-herkunft';
const kurz = (v: unknown, n = 300) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n);

/** Nur bekannte Felder, leere Werte weglassen, Längen begrenzen. */
export function herkunftAus(roh: unknown): Herkunft {
  let o: any = roh;
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { return {}; } }
  if (!o || typeof o !== 'object') return {};
  const h: Herkunft = {};
  for (const k of HERKUNFT_FELDER) { const v = kurz(o[k], k === 'referrer' || k === 'einstieg' ? 500 : 300); if (v) h[k] = v; }
  return h;
}

/** Kurze Zeile für Mail und Dashboard, z. B. «Google Ads · Kampagne 123 · Suchbegriff solaranlage aargau». */
export function herkunftText(h: Herkunft) {
  const art = h.gclid || h.gbraid || h.wbraid ? 'Google Ads' : h.fbclid ? 'Meta Ads' : h.utm_source ? [h.utm_source, h.utm_medium].filter(Boolean).join(' / ') : h.referrer ? 'Verweis' : 'Direkt';
  return [art, h.utm_campaign && 'Kampagne ' + h.utm_campaign, h.utm_term && 'Suchbegriff ' + h.utm_term, h.utm_content && 'Anzeige ' + h.utm_content, h.einstieg && 'Einstieg ' + h.einstieg, !h.gclid && !h.utm_source && h.referrer && 'von ' + h.referrer].filter(Boolean).join(' · ');
}

/** Browser: beim Seitenaufruf aufrufen. Gibt die gemerkte Herkunft zurück. */
export function herkunftMerken(): Herkunft {
  try {
    const q = new URLSearchParams(location.search);
    const neu: Herkunft = {};
    for (const k of URL_FELDER) { const v = kurz(q.get(k)); if (v) neu[k] = v; }
    const alt = herkunftLesen();
    const istNeu = Object.keys(neu).length > 0 && URL_FELDER.some((k) => neu[k] && neu[k] !== alt[k]);
    if (istNeu || !alt.einstieg) {
      const h: Herkunft = istNeu ? neu : alt;
      h.einstieg = location.pathname;
      let ref = '';
      try { if (document.referrer && new URL(document.referrer).host !== location.host) ref = document.referrer.split('?')[0]; } catch {}
      if (ref) h.referrer = kurz(ref, 500); else if (istNeu) delete h.referrer;
      sessionStorage.setItem(KEY, JSON.stringify(h));
      return h;
    }
    return alt;
  } catch { return {}; }
}

export function herkunftLesen(): Herkunft {
  try { return herkunftAus(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
