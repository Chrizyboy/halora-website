// CSV-Export für das interne Dashboard. Nur mit gültiger Anmeldung (Cookie wie /intern/).
// /intern/export?art=anfragen|tage|aufrufe&t=1|7|30|90  → CSV (Semikolon, UTF-8 mit BOM, öffnet direkt in Excel)
import type { APIRoute } from 'astro';
import { lesen, tagVon } from '../../lib/stats';
import { COOKIE, gueltig, anfragen } from '../../lib/intern';

export const prerender = false;

const zelle = (v: unknown) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[";]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; };
const csv = (kopf: string[], zeilen: unknown[][]) => '﻿' + [kopf, ...zeilen].map((z) => z.map(zelle).join(';')).join('\r\n') + '\r\n';
const zeit = (t: number | string) => new Date(t).toLocaleString('de-CH', { timeZone: 'Europe/Zurich' });

export const GET: APIRoute = async ({ url, cookies }) => {
  if (!gueltig(cookies.get(COOKIE)?.value)) return new Response('Nicht angemeldet', { status: 401 });
  const t = [1, 7, 30, 90].includes(+url.searchParams.get('t')!) ? +url.searchParams.get('t')! : 30;
  const art = url.searchParams.get('art') || 'anfragen';
  const tage = Array.from({ length: t }, (_, i) => tagVon(Date.now() - (t - 1 - i) * 864e5));
  const von = tage[0];
  let body = '';

  if (art === 'anfragen') {
    const ls = (await anfragen(Date.parse(von + 'T00:00:00+01:00'))) as Record<string, any>[];
    const felder = ['Name', 'E-Mail', 'Telefon', 'Adresse', 'PLZ', 'Ort', 'Leistung', 'Kunde', 'Erreichbar', 'Nachricht', 'Details', 'Quelle', 'Herkunft'];
    const hk = ['gclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'einstieg', 'referrer'];
    body = csv(['Nummer', 'Eingang', ...felder, ...hk], ls.map((l) => [l.id, zeit(l.zeit), ...felder.map((f) => l[f]), ...hk.map((k) => l._herkunft?.[k])]));
  } else {
    const hs = (await lesen(t)).filter((h) => tagVon(h.t) >= von);
    if (art === 'aufrufe') {
      const NAME: Record<string, string> = { view: 'Seitenaufruf', rechner_offen: 'Rechner geöffnet', rechner_start: 'Rechner genutzt', rechner_ergebnis: 'Rechner-Ergebnis', rechner_pdf: 'PDF-Bericht', rechner_bericht: 'Bericht per Mail', rechner_abbruch: 'Rechner abgebrochen', beratung_klick: 'Klick auf Beratung', offerte_schritt: 'Offertformular-Schritt', anfrage_gesendet: 'Anfrage gesendet' };
      // Besucher-Nr.: gleiche Nummer = gleiche Person am selben Tag (wechselt täglich, keine Rückschlüsse auf Personen)
      const nr = new Map<string, number>(); const besucher = (h: (typeof hs)[number]) => { const k = tagVon(h.t) + h.v; if (!nr.has(k)) nr.set(k, nr.size + 1); return nr.get(k); };
      body = csv(['Zeit', 'Besucher-Nr.', 'Ereignis', 'Seite', 'Schritt', 'Herkunft', 'Kampagne', 'Gerät'], hs.map((h) => [zeit(h.t), besucher(h), NAME[h.e] || h.e, h.p.split('#')[0], h.p.split('#')[1] || '', h.r || '', h.s || '', h.d || '']));
    } else {
      const ls = await anfragen(Date.parse(von + 'T00:00:00+01:00'));
      body = csv(['Tag', 'Besucher', 'Seitenaufrufe', 'Solarrechner', 'PDF-Berichte', 'Beratung geklickt', 'Offertformular geöffnet', 'Anfragen'], tage.map((tag) => {
        const h = hs.filter((x) => tagVon(x.t) === tag); const v = h.filter((x) => x.e === 'view');
        const uniq = (xs: typeof h) => new Set(xs.map((x) => x.v)).size;
        return [tag, uniq(v), v.length, uniq(h.filter((x) => (x.e === 'view' && x.p.startsWith('/solarrechner')) || x.e === 'rechner_start')), uniq(h.filter((x) => x.e === 'rechner_pdf')), h.filter((x) => x.e === 'beratung_klick').length, uniq(h.filter((x) => x.e === 'offerte_schritt')), ls.filter((l) => tagVon(Date.parse(l.zeit)) === tag).length];
      }));
    }
  }
  const name = `halora-${art === 'tage' ? 'besucher-pro-tag' : art}-${tagVon()}-${t}tage.csv`;
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
};
