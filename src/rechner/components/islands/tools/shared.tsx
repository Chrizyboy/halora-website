// Gemeinsame Bausteine der Energie-Tools: Adresssuche (geo.admin / sonnendach), Eingaben, Gauge, Chart, CTA.
// Alle Klassen mit Präfix "tl-" (Styles in src/styles/tools.css).
import type { ComponentChildren } from 'preact';
import { PRONOVO } from '../../../../lib/foerder';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ASSUMPTIONS, TOOL_ASSUMPTIONS, chf, num as rawNum } from '../../../lib/energy';
import { offerUrl, type LeadParams } from '../../../lib/lead';
import { company, href, tel } from '../../../data/site';
import { SOLAR, type AssumptionItem } from '../../../lib/solarScenarios';
import { sendReportEmail, type ReportPayload } from '../../../lib/leadClient';
import type { ReportData } from '../../report/types';

export type Lang = 'de' | 'fr';
export { chf };
/** num() mit einheitlichem Tausendertrennzeichen wie chf() (DE ’, FR schmales Leerzeichen) – unabhängig von der ICU-Version. */
export const num = (n: number, lang: Lang = 'de', d = 0) => rawNum(n, lang, d).replace(/[’'  ]/g, lang === 'de' ? '’' : ' ');

const API = 'https://api3.geo.admin.ch/rest/services/api';

// ---------- Adresse & Dachdaten (gleiche API-Logik wie RoofCheck) ----------
export interface Hit { label: string; egid: string; x: number; y: number; canton?: string; zip?: string }
export interface Face { flaeche: number; klasse: number; stromertrag: number; neigung: number; ausrichtung: number }
export interface Roof { faces: Face[]; area: number; kwh: number }

export async function searchAddress(q: string): Promise<Hit[]> {
  const url = `${API}/SearchServer?type=locations&origins=address&sr=2056&limit=6&searchText=${encodeURIComponent(q)}`;
  const res = await fetch(url).then((r) => r.json());
  return res.results.map((r: any) => {
    const label = String(r.attrs.label).replace(/<[^>]+>/g, '').replace(/\s*#\s*/, ', ').replace(/([^,])\s+(\d{4}\s)/, '$1, $2');
    const detail = String(r.attrs.detail || '').trim().split(/\s+/);
    const zip = label.match(/\b(\d{4})\b/)?.[1];
    return {
      label,
      egid: String(r.attrs.featureId).split('_')[0],
      x: r.attrs.y, y: r.attrs.x, // geo.admin liefert x/y vertauscht (LV95: y = Ost)
      canton: detail.length ? detail[detail.length - 1].toUpperCase() : undefined,
      zip,
    };
  });
}

export async function loadRoof(h: { x: number; y: number; egid: string }, lang: Lang): Promise<Roof> {
  // 100 × 100 px über 100 m → 1 px = 1 m; Toleranz 25 px = 25 m Umkreis um den Adresspunkt
  const e = 50;
  const url = `${API}/MapServer/identify?geometryType=esriGeometryPoint&geometry=${h.x},${h.y}&geometryFormat=geojson`
    + `&imageDisplay=100,100,96&mapExtent=${h.x - e},${h.y - e},${h.x + e},${h.y + e}&tolerance=25`
    + `&layers=all:ch.bfe.solarenergie-eignung-daecher&sr=2056&returnGeometry=false&lang=${lang}`;
  const res = await fetch(url).then((r) => r.json());
  const faces: Face[] = res.results.map((r: any) => r.properties).filter((p: any) => String(p.gwr_egid) === String(h.egid))
    .map((p: any) => ({ flaeche: p.flaeche, klasse: p.klasse, stromertrag: p.stromertrag, neigung: p.neigung, ausrichtung: p.ausrichtung }));
  const good = faces.filter((f) => f.klasse >= 3);
  return { faces, area: good.reduce((s, f) => s + f.flaeche, 0), kwh: good.reduce((s, f) => s + f.stromertrag, 0) };
}

/** Postleitzahl → Ort + Kanton (swisstopo: PLZ-Suche, dann Kantonsfläche am PLZ-Mittelpunkt). */
export async function cantonFromZip(zip: string): Promise<{ zip: string; place: string; canton: string; cantonName: string } | null> {
  const s = await fetch(`${API}/SearchServer?type=locations&origins=zipcode&sr=2056&limit=1&searchText=${zip}`).then((r) => r.json());
  const r = s.results?.[0];
  if (!r) return null;
  const label = String(r.attrs.label).replace(/<[^>]+>/g, '').replace(/\s*#\s*/, ', ').replace(/([^,])\s+(\d{4}\s)/, '$1, $2');
  const x = r.attrs.y, y = r.attrs.x;
  const id = await fetch(`${API}/MapServer/identify?geometryType=esriGeometryPoint&geometry=${x},${y}&imageDisplay=100,100,96`
    + `&mapExtent=${x - 50},${y - 50},${x + 50},${y + 50}&tolerance=0&layers=all:ch.swisstopo.swissboundaries3d-kanton-flaeche.fill&sr=2056&returnGeometry=false`).then((r) => r.json());
  const k = id.results?.[0]?.attributes;
  if (!k) return null;
  return { zip, place: label.replace(/^\d{4}\s*-\s*/, ''), canton: k.ak, cantonName: k.name };
}

// Adresse aus einem Link (?adresse=…) nur automatisch übernehmen, wenn Strasse, Hausnummer und PLZ genau passen
// (Prüfung 30.12.2026: «Rue de Genève 20, Morges» wählte still «Rue de Lausanne 20»). Sonst zeigt das Feld die Vorschläge.
function adrTeile(s: string) {
  const t = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/str\.(?=\s|\d|$)/g, 'strasse').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  const i = t.findIndex((w) => /^\d{1,3}[a-z]?$/.test(w) || (/^\d+[a-z]?$/.test(w) && !/^\d{4}$/.test(w)));
  return { strasse: (i > 0 ? t.slice(0, i) : []).join(''), nr: i >= 0 ? t[i] : '', plz: t.find((w, k) => k > i && /^\d{4}$/.test(w)) ?? '' };
}
export function exactHit(q: string, hits: Hit[]): Hit | undefined {
  const a = adrTeile(q);
  if (!a.strasse || !a.nr) return undefined;
  return hits.find((h) => { const b = adrTeile(h.label); return b.strasse === a.strasse && b.nr === a.nr && (!a.plz || b.plz === a.plz); });
}

const AL = {
  de: { label: 'Adresse Ihres Gebäudes', ph: 'z. B. Aarauerstrasse 7, Muri' },
  fr: { label: 'Adresse de votre bâtiment', ph: 'p. ex. Ch. des Crêts 4, Bulle' },
};

export function AddressSearch({ lang, id, onPick, label, initial, prefill }: { lang: Lang; id: string; onPick: (h: Hit) => void; label?: string; initial?: string; prefill?: string }) {
  const [q, setQ] = useState('');
  // Adresse aus einem Link ohne genauen Treffer: ins Feld schreiben, die Vorschläge zeigen sich von selbst
  useEffect(() => { if (prefill) setQ(prefill); }, [prefill]);
  // Halora: übernommene Adresse (Einstieg Startseite) im Feld anzeigen
  useEffect(() => { if (initial) { setQ(initial); setPicked(initial); } }, [initial]);
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [picked, setPicked] = useState('');
  const timer = useRef<number>();

  useEffect(() => {
    if (q.trim().length < 3 || q === picked) { setHits([]); return; }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try { setHits(await searchAddress(q)); setOpen(true); setActive(-1); } catch { setHits([]); }
    }, 220);
  }, [q]);

  function pick(h: Hit) { setPicked(h.label); setQ(h.label); setOpen(false); onPick(h); }
  function onKey(e: KeyboardEvent) {
    if (!open || !hits.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % hits.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + hits.length) % hits.length); }
    if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(hits[active]); }
    if (e.key === 'Escape') setOpen(false);
  }
  return (
    <div class="tl-addr">
      <label class="tl-label" for={id}>{label ?? AL[lang].label}</label>
      <div class="tl-addr__field">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
        <input id={id} type="text" autocomplete="street-address" spellcheck={false} placeholder={AL[lang].ph} value={q}
          role="combobox" aria-expanded={open} aria-controls={id + '-list'} aria-autocomplete="list"
          onInput={(e) => setQ((e.target as HTMLInputElement).value)} onKeyDown={onKey} onFocus={() => hits.length && setOpen(true)} />
      </div>
      {open && hits.length > 0 && (
        <ul id={id + '-list'} class="tl-addr__list" role="listbox">
          {hits.map((h, i) => (
            <li role="option" aria-selected={i === active} class={i === active ? 'is-active' : ''} onMouseDown={() => pick(h)}>{h.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Eingaben ----------
export function Seg<T extends string>({ label, value, options, onChange, name }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; name: string }) {
  return (
    <fieldset class="tl-seg">
      <legend class="tl-label">{label}</legend>
      <div class="tl-seg__row">
        {options.map(([v, l]) => (
          <label class={'tl-seg__opt' + (v === value ? ' is-on' : '')}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} />
            <span>{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function NumField({ id, label, value, onChange, unit, min, max, step = 1, hint, onEmpty, placeholder }: {
  id: string; label: string; value: number | null; onChange: (n: number) => void; unit?: string; min?: number; max?: number; step?: number; hint?: string;
  /** leeres Feld melden (z. B. Verbrauch muss eingetragen werden); value null = Feld leer */
  onEmpty?: () => void; placeholder?: string;
}) {
  const [raw, setRaw] = useState(value == null ? '' : String(value));
  useEffect(() => { if (value == null) { if (raw !== '') setRaw(''); } else if (raw === '' || Number(raw.replace(',', '.')) !== value) setRaw(String(value)); }, [value]);
  const n = Number(raw.replace(',', '.'));
  const bad = raw !== '' && (isNaN(n) || (min !== undefined && n < min) || (max !== undefined && n > max));
  return (
    <div class={'tl-num' + (bad ? ' is-bad' : '')}>
      <label class="tl-label" for={id}>{label}</label>
      <div class="tl-num__field">
        <input id={id} type="text" inputmode="decimal" value={raw} placeholder={placeholder} aria-invalid={bad} aria-describedby={hint || bad ? id + '-h' : undefined}
          onInput={(e) => {
            const v = (e.target as HTMLInputElement).value; setRaw(v);
            if (v.trim() === '' && onEmpty) onEmpty();
            const x = Number(v.replace(',', '.'));
            if (v !== '' && !isNaN(x) && (min === undefined || x >= min) && (max === undefined || x <= max)) onChange(x);
          }} />
        {unit && <span class="tl-num__unit">{unit}</span>}
      </div>
      {(hint || bad) && <p class="tl-hint" id={id + '-h'}>{bad && min !== undefined && max !== undefined ? `${min}–${max}${unit ? ' ' + unit : ''}` : hint}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (b: boolean) => void }) {
  return (
    <label class="tl-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <span class="tl-toggle__sw" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

// ---------- Anzeige ----------
export function useCountUp(target: number, ms = 1100) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || document.hidden) { setV(target); from.current = target; return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 3);
      const x = a + (target - a) * e; setV(x);
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target]);
  return v;
}

/** Halbkreis-Gauge 0–100 (SVG, animiert). */
export function Gauge({ value, label, size = 260 }: { value: number; label: string; size?: number }) {
  const v = useCountUp(value);
  const r = 100, c = Math.PI * r; // Halbkreis
  const off = c * (1 - v / 100);
  return (
    <figure class="tl-gauge" style={{ maxWidth: size + 'px' }}>
      <svg viewBox="0 0 240 140" role="img" aria-label={`${label}: ${Math.round(value)} / 100`}>
        <defs>
          <linearGradient id="tl-g-grad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stop-color="#f6c35a" /><stop offset="1" stop-color="#E8A317" />
          </linearGradient>
        </defs>
        <path d="M20 125 A100 100 0 0 1 220 125" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="16" stroke-linecap="round" class="tl-gauge__track" />
        <path d="M20 125 A100 100 0 0 1 220 125" fill="none" stroke="url(#tl-g-grad)" stroke-width="16" stroke-linecap="round"
          stroke-dasharray={c} stroke-dashoffset={off} />
        {[0, 25, 50, 75, 100].map((t) => {
          const a = Math.PI * (1 - t / 100);
          return <line x1={120 + Math.cos(a) * 82} y1={125 - Math.sin(a) * 82} x2={120 + Math.cos(a) * 76} y2={125 - Math.sin(a) * 76} class="tl-gauge__tick" />;
        })}
        <text x="120" y="112" text-anchor="middle" class="tl-gauge__val">{Math.round(v)}</text>
        <text x="120" y="134" text-anchor="middle" class="tl-gauge__max">/ 100</text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/** Kumulierter Cashflow über 25 Jahre, Break-even-Marker. */
export function CashChart({ series, net, payback, lang, title, band, bandLabel }: {
  series: number[]; net: number; payback: number | null; lang: Lang; title: string;
  /** optionales Band (z. B. konservativ / optimistisch), je mit Startwert (−Nettokosten) */
  band?: { low: number[]; high: number[] }; bandLabel?: string;
}) {
  const pts = [-net, ...series];
  const W = 640, H = 300, P = { l: 64, r: 16, t: 20, b: 34 };
  const extra = band ? [...band.low, ...band.high] : [];
  const min = Math.min(0, ...pts, ...extra), max = Math.max(0, ...pts, ...extra);
  const span = max - min || 1;
  const X = (i: number) => P.l + (i / (pts.length - 1)) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - min) / span) * (H - P.t - P.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${X(pts.length - 1)} ${Y(0)} L${X(0)} ${Y(0)} Z`;
  const k = (n: number) => (Math.abs(n) >= 1000 ? num(n / 1000, lang) + 'k' : num(n, lang));
  return (
    <figure class="tl-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        <defs>
          <clipPath id="tl-c-pos"><rect x="0" y="0" width={W} height={Y(0)} /></clipPath>
          <clipPath id="tl-c-neg"><rect x="0" y={Y(0)} width={W} height={H} /></clipPath>
        </defs>
        {ticks.map((t) => (
          <g>
            <line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} class={t === 0 ? 'tl-chart__zero' : 'tl-chart__grid'} />
            <text x={P.l - 8} y={Y(t) + 4} text-anchor="end" class="tl-chart__lbl">{k(t)}</text>
          </g>
        ))}
        {[0, 5, 10, 15, 20, 25].map((y) => <text x={X(y)} y={H - 10} text-anchor="middle" class="tl-chart__lbl">{y}</text>)}
        {band && band.low.length === pts.length && (
          <path class="tl-chart__band" d={`${band.high.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ')} ${band.low.map((_, i) => { const j = band.low.length - 1 - i; return `L${X(j).toFixed(1)} ${Y(band.low[j]).toFixed(1)}`; }).join(' ')} Z`} />
        )}
        <path d={area} class="tl-chart__pos" clip-path="url(#tl-c-pos)" />
        <path d={area} class="tl-chart__neg" clip-path="url(#tl-c-neg)" />
        <path d={line} class="tl-chart__line" />
        {payback !== null && payback <= 25 && (
          <g>
            <line x1={X(payback)} x2={X(payback)} y1={P.t} y2={H - P.b} class="tl-chart__be" />
            <circle cx={X(payback)} cy={Y(0)} r="6" class="tl-chart__dot" />
            <text x={Math.min(X(payback) + 10, W - 120)} y={P.t + 14} class="tl-chart__beLbl">
              {lang === 'de' ? 'Break-even' : 'Seuil de rentabilité'} · {num(payback, lang, 1)} {lang === 'de' ? 'J.' : 'ans'}
            </text>
          </g>
        )}
      </svg>
      <figcaption>{title} <span>({lang === 'de' ? 'Jahre' : 'années'} · CHF)</span>{band && bandLabel && <small class="tl-chart__bandLbl"><i aria-hidden="true" />{bandLabel}</small>}</figcaption>
    </figure>
  );
}
function niceStep(x: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, x))));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

export function Bars({ rows, lang }: { rows: { label: string; value: number; display: string; hi?: boolean; neg?: boolean }[]; lang: Lang }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul class="tl-bars" lang={lang}>
      {rows.map((r) => (
        <li class={(r.hi ? 'is-hi ' : '') + (r.neg ? 'is-neg' : '')}>
          <span class="tl-bars__l">{r.label}</span>
          <span class="tl-bars__t"><i style={{ width: `${Math.max(2, (Math.abs(r.value) / max) * 100)}%` }} /></span>
          <span class="tl-bars__v">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

export function Kpi({ label, value, unit, sub, big }: { label: string; value: string; unit?: string; sub?: string; big?: boolean }) {
  return (
    <div class={'tl-kpi' + (big ? ' tl-kpi--big' : '')}>
      <dt>{label}</dt>
      <dd><b>{value}</b>{unit && <span> {unit}</span>}</dd>
      {sub && <p>{sub}</p>}
    </div>
  );
}

// ---------- Abschluss jedes Resultats ----------
const CL = {
  de: { or: 'Lieber persönlich?', call: 'Rufen Sie uns an:', note: 'Unverbindlich. Wir melden uns innert eines Arbeitstages.' },
  fr: { or: 'Vous préférez en parler ?', call: 'Appelez-nous :', note: 'Sans engagement. Réponse sous 24 heures (jours ouvrables).' },
};
export function OfferCta({ lang, params, label, children }: { lang: Lang; params: LeadParams; label: string; children?: ComponentChildren }) {
  const t = CL[lang];
  const locs = lang === 'de' ? company.locations : [...company.locations].reverse();
  return (
    <div class="tl-cta fase">
      <a class="btn tl-cta__main" href={offerUrl(lang, params)}>
        {label}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
      </a>
      {children}
      <p class="tl-cta__note">{t.note}</p>
      {locs.some((l) => l.phone) ? (
        <p class="tl-cta__phone">
          {t.or} {t.call}{' '}
          {locs.filter((l) => l.phone).map((l, i) => (
            <span>{i > 0 && ' · '}<a href={tel(l.phone)}>{l.phone}</a></span>
          ))}
        </p>
      ) : (
        <p class="tl-cta__phone">{t.or} {lang === 'de' ? 'Schreiben Sie uns:' : 'Écrivez-nous :'} <a href={`mailto:${company.email}`}>{company.email}</a></p>
      )}
    </div>
  );
}

/** Transparente Annahmen (aufklappbar) */
export function Assumptions({ lang, extra = [] }: { lang: Lang; extra?: string[] }) {
  const A = ASSUMPTIONS;
  const de = lang === 'de';
  const pct = (x: number, d = 1) => num(x * 100, lang, d) + ' %';
  const items = [
    de ? `Strompreis (Bezug): tief ${num(A.priceScenarios.tief, lang, 2)} · mittel ${num(A.priceScenarios.mittel, lang, 2)} · hoch ${num(A.priceScenarios.hoch, lang, 2)} CHF/kWh`
      : `Prix de l’électricité (achat) : bas ${num(A.priceScenarios.tief, lang, 2)} · moyen ${num(A.priceScenarios.mittel, lang, 2)} · élevé ${num(A.priceScenarios.hoch, lang, 2)} CHF/kWh`,
    de ? `Rückvergütung für eingespeisten Strom: ${num(A.feedIn, lang, 2)} CHF/kWh (Marktpreis-Niveau seit 2026, je nach Netzbetreiber)`
      : `Rétribution de l’électricité injectée : ${num(A.feedIn, lang, 2)} CHF/kWh (niveau prix du marché dès 2026, selon le gestionnaire de réseau)`,
    de ? `Spezifischer Ertrag ohne Adresse: ${num(A.yieldDefault, lang)} kWh/kWp (Mittelland); mit Adresse aus sonnendach.ch`
      : `Production spécifique sans adresse : ${num(A.yieldDefault, lang)} kWh/kWc (Plateau) ; avec adresse selon toitsolaire.ch`,
    de ? `Anlagenpreis: ${chf(A.pvPricePoints[2][1], lang)}/kWp bei 10 kWp, gestaffelt nach Grösse, zzgl. ${pct(A.vat)} MWST (aus realen Offerten 2026)`
      : `Prix de l’installation : ${chf(A.pvPricePoints[2][1], lang)}/kWc pour 10 kWc, dégressif selon la taille, plus ${pct(A.vat)} TVA (offres réelles 2026)`,
    de ? `Pronovo-Einmalvergütung ab 2 kWp: ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross} CHF/kWp bei Inbetriebnahme bis 31.3.2027, ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWp ab 1.4.2027 (bis 30 / 30–100 / ab 100 kWp)`
      : `Rétribution unique Pronovo dès 2 kWc : ${PRONOVO.bis.auf} / ${PRONOVO.bis.gross} / ${PRONOVO.bis.sehrGross} CHF/kWc pour une mise en service jusqu’au 31.3.2027, ${PRONOVO.ab.auf} / ${PRONOVO.ab.gross} / ${PRONOVO.ab.sehrGross} CHF/kWc dès le 1.4.2027`,
    de ? `Batteriespeicher: ${chf(A.batteryPerKwh, lang)}/kWh + ${chf(A.batteryFixed, lang)} Grundkosten inkl. Montage und MWST; Ersatz nach 15 Jahren (70 % der Kosten)`
      : `Batterie : ${chf(A.batteryPerKwh, lang)}/kWh + ${chf(A.batteryFixed, lang)} de frais fixes, pose et TVA comprises ; remplacement après 15 ans (70 % du coût)`,
    de ? `Steuerabzug bei bestehenden Gebäuden: Grenzsteuersatz ${pct(A.taxRate, 0)} (je nach Kanton und Einkommen verschieden)`
      : `Déduction fiscale pour bâtiments existants : taux marginal ${pct(A.taxRate, 0)} (variable selon canton et revenu)`,
    de ? `Lebensdauer ${A.lifetime} Jahre · Strompreisteuerung ${pct(A.priceInflation)} p. a. · Leistungsverlust ${pct(A.degradation)} p. a. · Unterhalt ${pct(A.maintenanceShare, 0)} der Investition p. a.`
      : `Durée de vie ${A.lifetime} ans · hausse du prix de l’électricité ${pct(A.priceInflation)} par an · perte de rendement ${pct(A.degradation)} par an · entretien ${pct(A.maintenanceShare, 0)} de l’investissement par an`,
    de ? `CO₂: ${num(A.co2.grid * 1000, lang)} g/kWh Netzstrom-Mix, ${num(A.co2.oilPerLiter, lang, 2)} kg/l Heizöl, ${num(A.co2.gasPerKwh * 1000, lang)} g/kWh Erdgas`
      : `CO₂ : ${num(A.co2.grid * 1000, lang)} g/kWh pour le mix réseau, ${num(A.co2.oilPerLiter, lang, 2)} kg/l de mazout, ${num(A.co2.gasPerKwh * 1000, lang)} g/kWh de gaz naturel`,
    ...extra,
  ];
  return (
    <details class="tl-assume">
      <summary>{de ? 'Annahmen & Quellen' : 'Hypothèses & sources'} <small>({de ? 'Stand' : 'état'} {de ? A.stand : 'octobre 2026'})</small></summary>
      <ul>{items.map((i) => <li>{i}</li>)}</ul>
      <p class="tl-assume__src">
        {de ? 'Quellen: ' : 'Sources : '}
        {de ? 'Offerten 2026, ' : 'offres 2026, '}
        {TOOL_ASSUMPTIONS.sources.map((s, i) => <span>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noopener">{lang === 'fr' && s.url.includes('sonnendach') ? 'toitsolaire.ch, Office fédéral de l’énergie' : s.label}</a></span>)}.
        {' '}{de ? 'Alle Werte sind Richtwerte und ersetzen keine Offerte.' : 'Toutes les valeurs sont indicatives et ne remplacent pas un devis.'}
      </p>
    </details>
  );
}

export const phonePrimary = (lang: Lang) => (lang === 'de' ? company.locations[0] : company.locations[1]);

// ---------- Bandbreiten-Ergebnisse: Tarife, „So wurde gerechnet“, Hinweise, E-Mail, passende Projekte ----------

const TF = {
  de: {
    title: 'Ihre Tarife', lead: 'Passen Sie die Werte an Ihre Stromrechnung an. Alle Ergebnisse rechnen sofort neu.',
    price: 'Strompreis (Netzbezug)', priceHint: (d: string, b?: boolean) => `Standard ${d} Rp./kWh ${b ? 'exkl. MWST (Betrieb' : 'inkl. MWST (Haushalt'}, ElCom-Median 2027 ohne Messkosten, geschätzt). Ihren Tarif finden Sie auf der Stromrechnung oder bei der ElCom.`,
    feed: 'Rückvergütung (Einspeisung)', feedHint: (d: string) => `Standard ${d} Rp./kWh (Stand ${SOLAR.stand.de}). Die Vergütung hängt von Ihrem Netzbetreiber ab. Tarife auf pvtarif.ch.`,
    unit: 'Rp./kWh', reset: 'Standardwerte',
  },
  fr: {
    title: 'Vos tarifs', lead: 'Adaptez les valeurs à votre facture d’électricité – tous les résultats sont recalculés aussitôt.',
    price: 'Prix de l’électricité (réseau)', priceHint: (d: string, b?: boolean) => `Par défaut ${d} ct./kWh ${b ? 'hors TVA (entreprise' : 'TVA comprise (ménage'}, médiane ElCom 2027 sans frais de mesure, estimation). Votre tarif figure sur votre facture ou auprès de l’ElCom.`,
    feed: 'Rétribution (injection)', feedHint: (d: string) => `Par défaut ${d} ct./kWh (état ${SOLAR.stand.fr}). La rétribution dépend de votre gestionnaire de réseau – tarifs sur pvtarif.ch.`,
    unit: 'ct./kWh', reset: 'Valeurs par défaut',
  },
};

/** Strompreis und Rückvergütung (in Rp./kWh) – editierbar mit Standardwert, Quelle und Stichtag. */
export function TariffFields({ lang, idPrefix, price, feedIn, onPrice, onFeedIn, std = SOLAR.price, business = false }: {
  lang: Lang; idPrefix: string; price: number; feedIn: number; onPrice: (chf: number) => void; onFeedIn: (chf: number) => void;
  /** Standardpreis: Haushalt inkl. MWST, Betrieb exkl. MWST (ElCom-Median 2027) */
  std?: number; business?: boolean;
}) {
  const t = TF[lang];
  const r = (x: number) => Math.round(x * 1000 + 1e-6) / 10; // 24,35 Rp. → 24,4 wie in der Tabelle (Gleitkomma)
  const edited = r(price) !== r(std) || r(feedIn) !== r(SOLAR.feedIn);
  return (
    <fieldset class="tl-tariff">
      <legend class="tl-label">{t.title}</legend>
      <p class="tl-hint tl-tariff__lead">{t.lead}</p>
      <NumField id={idPrefix + '-price'} label={t.price} value={r(price)} onChange={(v) => onPrice(v / 100)} unit={t.unit} min={0} max={200} step={0.1}
        hint={t.priceHint(num(r(std), lang, 1), business)} />
      <NumField id={idPrefix + '-feed'} label={t.feed} value={r(feedIn)} onChange={(v) => onFeedIn(v / 100)} unit={t.unit} min={0} max={100} step={0.1}
        hint={t.feedHint(num(r(SOLAR.feedIn), lang, 1))} />
      <p class="tl-tariff__links">
        <a href="https://www.strompreis.elcom.admin.ch" target="_blank" rel="noopener">ElCom ↗</a>
        <a href="https://www.pvtarif.ch" target="_blank" rel="noopener">pvtarif.ch ↗</a>
        {edited && <button type="button" class="ec-skip" onClick={() => { onPrice(std); onFeedIn(SOLAR.feedIn); }}>{t.reset}</button>}
      </p>
    </fieldset>
  );
}

/** Aufklappbares „So wurde gerechnet“ direkt beim Ergebnis: jede Annahme mit Wert, Quelle und Stichtag. */
export function HowCalculated({ lang, items, open }: { lang: Lang; items: AssumptionItem[]; open?: boolean }) {
  const de = lang === 'de';
  return (
    <details class="tl-how" open={open}>
      <summary>
        <span>{de ? 'So wurde gerechnet' : 'Comment nous avons calculé'}</span>
        <small>{de ? `${items.length} Annahmen mit Quelle · Stand ${SOLAR.stand.de}` : `${items.length} hypothèses avec source · état ${SOLAR.stand.fr}`}</small>
      </summary>
      <div class="tl-how__body">
        <table class="tl-how__t">
          <thead><tr><th scope="col">{de ? 'Annahme' : 'Hypothèse'}</th><th scope="col">{de ? 'Wert' : 'Valeur'}</th><th scope="col">{de ? 'Quelle · Stand' : 'Source · état'}</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr>
                <th scope="row">{i.label}</th>
                <td>{i.value}</td>
                <td>{i.url ? <a href={i.url} target="_blank" rel="noopener">{i.source}</a> : i.source}{i.date && <span class="tl-how__date"> · {i.date}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p class="tl-how__note">{de
          ? 'Berechnung: Ertrag × (Eigenverbrauch × Strompreis + Einspeisung × Rückvergütung), jährlich mit Teuerung und Leistungsverlust, abzüglich Unterhalt, Wechselrichter- und allfälligem Speicherersatz; Start bei Investition minus Förderung und Steuerersparnis.'
          : 'Calcul : production × (autoconsommation × prix de l’électricité + injection × rétribution), chaque année avec hausse des prix et perte de rendement, moins entretien, remplacement de l’onduleur et, le cas échéant, de la batterie ; point de départ : investissement moins subvention et économie d’impôts.'}</p>
      </div>
    </details>
  );
}

/** Pflicht-Hinweise beim Ergebnis (erste Analyse, Dach, Zusatzkosten, Pronovo). */
export function ResultNotices({ lang, items }: { lang: Lang; items: string[] }) {
  return (
    <aside class="tl-note tl-notices" aria-label={lang === 'de' ? 'Wichtige Hinweise' : 'Remarques importantes'}>
      <h3>{lang === 'de' ? 'Wichtig zu dieser Einschätzung' : 'Important concernant cette estimation'}</h3>
      <ul>{items.map((i) => <li>{i}</li>)}</ul>
    </aside>
  );
}

// E-Mail-Versand des Ergebnisses: sendReportEmail() aus src/lib/leadClient.ts (Agent A) – mit Einwilligung.
/** ReportData → kompakte E-Mail-Fassung (Zeilen als Bandbreiten, Annahmen in Klartext). */
export function reportPayloadFromData(d: ReportData): ReportPayload {
  const items: [string, string][] = [];
  if (d.address) items.push([d.lang === 'de' ? 'Objekt' : 'Objet', d.address]);
  for (const b of d.blocks) {
    if (b.type === 'highlight') { items.push([b.label, b.sub ? `${b.value} (${b.sub})` : b.value]); b.aside?.forEach((k) => items.push([k.label, k.value])); }
    if (b.type === 'kpis') b.items.forEach((k) => items.push([k.label, k.sub ? `${k.value} (${k.sub})` : k.value]));
  }
  const seen = new Set<string>();
  return {
    title: d.title,
    items: items.filter(([l]) => (seen.has(l) ? false : (seen.add(l), true))),
    assumptions: [...(d.assumptions ?? []).map((a) => `${a.label}: ${a.value}, ${a.source ?? ''}${a.date ? ' (' + a.date + ')' : ''}`), ...(d.notices ?? [])],
    source: d.lang === 'de' ? 'sonnendach.ch (BFE), Offerten 2026, Pronovo' : 'toitsolaire.ch (OFEN), offres 2026, Pronovo',
    date: SOLAR.stand[d.lang],
    data: { tool: d.tool, kwpBand: d.kwpBand ?? '' },
  };
}

const MT = {
  de: {
    title: 'Ergebnis per E-Mail erhalten', label: 'Ihre E-Mail-Adresse', btn: 'Senden', ok: 'Danke! Ihr Bericht ist als PDF unterwegs an diese Adresse.',
    bad: 'Bitte eine gültige E-Mail-Adresse eingeben.', noConsent: 'Bitte bestätigen Sie die Einwilligung.',
    consent: 'Ich bin einverstanden, dass Halora Energie meine E-Mail-Adresse und das Ergebnis speichert, um mir den Bericht zu senden.',
    followup: 'Bitte kontaktieren Sie mich für eine persönliche Einschätzung (freiwillig).', privacy: 'Datenschutzerklärung',
    tel: 'Telefon für den Rückruf (freiwillig)', telPh: 'z. B. 079 123 45 67',
  },
  fr: {
    title: 'Recevoir le résultat par e-mail', label: 'Votre adresse e-mail', btn: 'Envoyer', ok: 'Merci ! Votre rapport en PDF est en route vers cette adresse.',
    bad: 'Veuillez saisir une adresse e-mail valide.', noConsent: 'Veuillez confirmer votre consentement.',
    consent: 'J’accepte que Halora Energie enregistre mon adresse e-mail et le résultat afin de m’envoyer le rapport.',
    followup: 'Veuillez me contacter pour une évaluation personnelle (facultatif).', privacy: 'Déclaration de protection des données',
    tel: 'Téléphone pour le rappel (facultatif)', telPh: 'p. ex. 079 123 45 67',
  },
};
export function MailForm({ lang, id, build }: { lang: Lang; id: string; build: () => ReportData }) {
  const t = MT[lang];
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [followup, setFollowup] = useState(false);
  const [tel, setTel] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'ok' | 'bad' | 'consent' | 'fail'>('idle');
  const [failMsg, setFailMsg] = useState('');
  const startedAt = useRef(Date.now());
  const hp = useRef<HTMLInputElement>(null);
  async function submit(ev: Event) {
    ev.preventDefault();
    if (state === 'sending') return; // keine Doppelsendung
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setState('bad'); return; }
    if (!consent) { setState('consent'); return; }
    setState('sending');
    const d = build();
    const consentText = `${t.consent} ${t.privacy}: ${href('datenschutz', lang)}`;
    const r = await sendReportEmail({
      lang, email: email.trim(), tool: d.tool, report: reportPayloadFromData(d), calcReport: d, consent, consentText, followup, telefon: followup ? tel.trim() : '',
      startedAt: startedAt.current, honeypot: hp.current?.value ?? '',
    }).catch(() => ({ ok: false as const, code: 'network' as const, message: '', retryable: true }));
    if (r.ok) setState('ok'); else { setFailMsg(r.message); setState('fail'); }
  }
  if (state === 'ok') return <p class="ec-mail__ok" role="status">{t.ok}</p>;
  const err = state === 'bad' ? t.bad : state === 'consent' ? t.noConsent : state === 'fail' ? failMsg || MT[lang].bad : '';
  return (
    <form class="ec-mail" onSubmit={submit} noValidate>
      <label class="tl-label" for={id}>{t.title}</label>
      <div class="ec-mail__row">
        <input id={id} type="email" inputMode="email" autocomplete="email" placeholder={t.label} value={email}
          aria-invalid={state === 'bad'} aria-describedby={err ? id + '-err' : undefined}
          onInput={(e) => { setEmail((e.target as HTMLInputElement).value); if (state === 'bad') setState('idle'); }} />
        <button type="submit" class="btn btn--navy" disabled={state === 'sending'}>{state === 'sending' ? '…' : t.btn}</button>
      </div>
      {/* Honeypot – für Menschen unsichtbar */}
      <input ref={hp} type="text" name="website" tabIndex={-1} autocomplete="off" aria-hidden="true" class="tl-hp" />
      <label class="tl-check">
        <input type="checkbox" checked={consent} aria-invalid={state === 'consent'} onChange={(e) => { setConsent((e.target as HTMLInputElement).checked); if (state === 'consent') setState('idle'); }} />
        <span>{t.consent} <a href={href('datenschutz', lang)} target="_blank" rel="noopener">{t.privacy}</a></span>
      </label>
      <label class="tl-check">
        <input type="checkbox" checked={followup} onChange={(e) => setFollowup((e.target as HTMLInputElement).checked)} />
        <span>{t.followup}</span>
      </label>
      {followup && (
        <label class="tl-check ec-mail__tel">
          <span>{t.tel}</span>
          <input type="tel" inputMode="tel" autocomplete="tel" placeholder={t.telPh} value={tel} onInput={(e) => setTel((e.target as HTMLInputElement).value)} />
        </label>
      )}
      {err && <p class="tl-err" id={id + '-err'} role="alert">{err}</p>}
    </form>
  );
}

