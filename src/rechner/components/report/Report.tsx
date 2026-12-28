// A4-Bericht: Blöcke → automatisch auf A4-Seiten verteilt (gemessen im Browser), mit Kopf-/Fusszeile und Seitenzahlen.
// Gleiches Markup für Vorschau (skaliert) und Druck/PDF (1:1, @page A4).
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { company, tel } from '../../data/site';
import { roofBbox, wmsUrl } from './geo';
import type { AssumptionItem, ReportBlock, ReportChartInput, ReportData, ReportLang, RoofImageInput } from './types';

export const contactLocation = (_lang: ReportLang, _canton?: string) => company.locations[0];

const RT = {
  de: {
    page: (i: number, n: number) => `Seite ${i} von ${n}`,
    assumptions: 'So wurde gerechnet', assumptionsSub: 'Alle Annahmen mit Wert, Quelle und Stichtag',
    colLabel: 'Annahme', colValue: 'Wert', colSource: 'Quelle · Stand',
    notices: 'Wichtige Hinweise',
    contact: 'Ihr Kontakt', contactText: 'Wir besprechen das Ergebnis gerne mit Ihnen, am Telefon oder bei Ihnen vor Ort.',
    location: '', other: 'Weiterer Standort: ',
    next: 'Nächster Schritt',
    footer: 'Erste unverbindliche Einschätzung · kein verbindliches Angebot',
    date: 'Datum', addr: 'Objekt',
    roofLegend: ['Gewählte Dachfläche', 'Mögliche Modulbelegung', 'Weitere Dachfläche des Gebäudes'],
    imgCredit: 'Luftbild © swisstopo (SWISSIMAGE) · Dachdaten BFE (sonnendach.ch)',
    north: 'N',
    pageTitle: 'Ihre persönliche Einschätzung', askUs: 'Ihr Kontakt für Rückfragen', facts: 'Eckdaten',
    nonBinding: 'Erste unverbindliche Einschätzung', tel: 'Tel.',
    visitEyebrow: 'Kostenlos und unverbindlich', visitShort: 'Kostenlose Besichtigung vor Ort',
    visitShortText: 'Erst vor Ort sehen wir Dach, Zähler und Heizung. Danach erhalten Sie eine Offerte zum Fixpreis.',
    visitTitle: 'Laden Sie uns zu sich ein.',
    visitText: 'Bei einem Termin vor Ort prüfen wir Ihr Dach, den Zähler und die Heizung und beantworten Ihre Fragen. Danach erhalten Sie eine Offerte zum Fixpreis. Die Fördergesuche übernehmen wir.',
    visitBtn: 'Termin vereinbaren', visitCall: 'oder anrufen:', stepsTitle: 'So geht es weiter',
    steps: [['Termin vereinbaren', 'Online oder per Telefon. Wir melden uns innert eines Arbeitstags.'], ['Besichtigung vor Ort', 'Kostenlos. Wir schauen uns alles an und klären Ihre Fragen direkt bei Ihnen.'], ['Offerte zum Fixpreis', 'Mit Förderung und klarem Ablauf. Die Gesuche übernehmen wir für Sie.']],
  },
  fr: {
    page: (i: number, n: number) => `Page ${i} sur ${n}`,
    assumptions: 'Comment nous avons calculé', assumptionsSub: 'Toutes les hypothèses avec valeur, source et date de référence',
    colLabel: 'Hypothèse', colValue: 'Valeur', colSource: 'Source · état',
    notices: 'Remarques importantes',
    contact: 'Votre contact', contactText: 'Nous discutons volontiers du résultat avec vous – par téléphone ou chez vous.',
    location: 'Site compétent : ', other: 'Autre site : ',
    next: 'Prochaine étape',
    footer: 'Première estimation sans engagement · pas une offre ferme',
    date: 'Date', addr: 'Objet',
    roofLegend: ['Pan de toit choisi', 'Disposition possible des modules', 'Autre pan du bâtiment'],
    imgCredit: 'Photo aérienne © swisstopo (SWISSIMAGE) · données de toiture OFEN (toitsolaire.ch)',
    north: 'N',
    pageTitle: 'Votre estimation personnelle', askUs: 'Votre contact pour vos questions', facts: 'Données clés',
    nonBinding: 'Première estimation sans engagement', tel: 'Tél.',
    visitEyebrow: 'Gratuit et sans engagement', visitShort: 'Visite gratuite sur place',
    visitShortText: 'Sur place, nous voyons le toit, le compteur et le chauffage. Ensuite, vous recevez une offre à prix fixe.',
    visitTitle: 'Invitez-nous chez vous.',
    visitText: "Lors d'une visite, nous contrôlons votre toit, le compteur et le chauffage et répondons à vos questions. Ensuite, vous recevez une offre à prix fixe. Nous nous occupons des demandes de subventions.",
    visitBtn: 'Fixer un rendez-vous', visitCall: 'ou appelez :', stepsTitle: 'La suite',
    steps: [['Fixer un rendez-vous', 'En ligne ou par téléphone. Nous répondons en un jour ouvrable.'], ['Visite sur place', 'Gratuite. Nous examinons tout et répondons à vos questions chez vous.'], ['Offre à prix fixe', 'Avec subventions et déroulement clair. Nous faisons les demandes pour vous.']],
  },
};

export const fmtDate = (d: Date, lang: ReportLang) =>
  d.toLocaleDateString(lang === 'de' ? 'de-CH' : 'fr-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Interne Blöcke (Anhang)
type Fact = { label: string; value: string; main?: boolean };
type Block = (ReportBlock & { tight?: boolean; keep?: boolean; facts?: Fact[]; factsNote?: string; photoKeys?: string[] })
  | { type: 'assume-head'; tight?: boolean; keep?: boolean }
  | { type: 'assume'; item: AssumptionItem; tight?: boolean; keep?: boolean }
  | { type: 'contact'; tight?: boolean; keep?: boolean }
  | { type: 'visit-short' | 'steps' | 'visit'; tight?: boolean; keep?: boolean };

/** Kategorie für den Seitenkopf (Auswahl aus der Titelzeile, z. B. «Solaranlage, Wärmepumpe») */
// Titelbild: ein Bild pro Auswahl, gewählte Leistungen in fester Reihenfolge (Dateien /img/bericht/cover-*.jpg)
const COVER_ORDER = ['solaranlage', 'waermepumpe', 'ladestation'];
const coverKeyOf = (keys: string[] = []) => COVER_ORDER.filter((k) => keys.includes(k)).join('-') || 'solaranlage';

const categoryOf = (d: ReportData) => {
  const c = d.blocks.find((b) => b.type === 'cover') as any;
  return String(c?.eyebrow ?? '').split('·').slice(1).join('·').trim() || d.title;
};

/** Aufbau wie die Offerte: Titelseite mit Foto, Kontakt und Eckdaten, darunter die ersten Kennzahl-Karten */
function offerLayout(src: ReportBlock[]): Block[] {
  const out: Block[] = src.slice();
  const ci = out.findIndex((b) => b.type === 'cover');
  if (ci < 0) return out;
  // Titelbild je nach Bereich: ein Bild für die ganze Auswahl
  const keys: string[] = [];
  if (out.some((b) => b.type === 'roof') || /Solar/i.test(String((out[ci] as any).eyebrow ?? ''))) keys.push('solaranlage');
  for (const b of out as any[]) if (b.type === 'photo' && !keys.includes(b.key)) keys.push(b.key);
  const sel = String((out[ci] as any).eyebrow ?? '');
  if (/Wärmepumpe|pompe à chaleur/i.test(sel) && !keys.includes('waermepumpe')) keys.push('waermepumpe');
  if (/Ladestation|borne/i.test(sel) && !keys.includes('ladestation')) keys.push('ladestation');
  if (!keys.length) keys.push('solaranlage');
  const key = keys.length === 1 ? keys[0] : null;
  const cv: any = { ...out[ci], photoKeys: keys };
  const hl: any = out[ci + 1]?.type === 'highlight' ? out[ci + 1] : null;
  if (hl) {
    cv.facts = [{ label: hl.label, value: hl.value, main: true }, ...(hl.aside ?? []).map((a: any) => ({ label: a.label, value: a.value }))];
    cv.factsNote = hl.sub;
    out.splice(ci + 1, 1);
  }
  out[ci] = cv;
  const ki = out.findIndex((b, i) => i > ci && b.type === 'kpis');
  if (ki > ci + 1) {
    const k: any = out[ki], cols = k.columns ?? 3;
    const first = { ...k, items: k.items.slice(0, cols) };
    if (k.items.length > cols) out[ki] = { ...k, items: k.items.slice(cols) };
    else out.splice(out[ki - 1]?.type === 'heading' ? ki - 1 : ki, out[ki - 1]?.type === 'heading' ? 2 : 1);
    out.splice(ci + 1, 0, first);
  }
  out.splice(out[ci + 1]?.type === 'kpis' ? ci + 2 : ci + 1, 0, { type: 'visit-short' } as any);
  return out.map((b: any) => (b.type === 'photo' && b.key === key && b.title ? { type: 'heading', text: b.title, sub: b.sub ?? '' } : b));
}

function buildBlocks(d: ReportData): Block[] {
  const t = RT[d.lang];
  const out: Block[] = offerLayout(d.blocks).map((b) => (b.type === 'heading' ? { ...b, keep: true } : b));
  // Hinweise nahe beim Hauptergebnis: nach dem Luftbild, sonst nach dem Highlight, sonst am Ende
  if (d.notices?.length) {
    const notice: Block = { type: 'notice', title: t.notices, items: d.notices, tone: 'warn' };
    const roofAt = out.findIndex((b) => b.type === 'roof');
    const at = roofAt >= 0 ? roofAt : Math.max(out.findIndex((b) => b.type === 'highlight'), out.findIndex((b) => b.type === 'cover'));
    if (at >= 0) out.splice(at + 1, 0, notice); else out.push(notice);
  }
  if (d.assumptions?.length) {
    out.push({ type: 'heading', text: t.assumptions, sub: t.assumptionsSub, keep: true });
    out.push({ type: 'assume-head', keep: true });
    d.assumptions.forEach((a) => out.push({ type: 'assume', item: a, tight: true }));
  }
  out.push({ type: 'steps', keep: true });
  out.push({ type: 'visit' });
  return out;
}

/** Greedy-Seitenumbruch: Überschriften bleiben beim Folgeblock, enge Blöcke ohne Abstand. */
export function paginate(blocks: { tight?: boolean; keep?: boolean }[], heights: number[], avail: number, gap: number): number[][] {
  const pages: number[][] = [[]];
  let used = 0;
  for (let i = 0; i < blocks.length; i++) {
    const page = pages[pages.length - 1];
    const sp = page.length ? (blocks[i].tight ? 0 : gap) : 0;
    let need = sp + heights[i];
    if (blocks[i].keep && i + 1 < blocks.length) need += (blocks[i + 1].tight ? 0 : gap) + heights[i + 1];
    if (page.length && used + need > avail + 0.5) {
      pages.push([i]);
      used = heights[i];
    } else {
      page.push(i);
      used += sp + heights[i];
    }
  }
  return pages.filter((p) => p.length);
}

// ---------- Blöcke ----------

export function RoofImage({ roof, lang, legend }: { roof: RoofImageInput; lang: ReportLang; legend?: string[] }) {
  const aspect = 1.8, W = 1620, H = W / aspect;
  const [minE, minN, maxE, maxN] = roofBbox(roof, aspect);
  const w = maxE - minE, h = maxN - minN;
  const pt = ([e, n]: [number, number]) => `${(e - minE).toFixed(2)},${(maxN - n).toFixed(2)}`;
  const path = (rings: [number, number][][]) => rings.map((r) => 'M' + r.map(pt).join('L') + 'Z').join('');
  const scale = w > 120 ? 50 : w > 60 ? 20 : 10; // Massstabsbalken in m
  const t = RT[lang];
  const s = w / 600; // Strichstärke relativ zur Bildbreite
  return (
    <figure class="rp-roof">
      <div class="rp-roof__img">
        <img src={wmsUrl([minE, minN, maxE, maxN], W, H)} alt="" width={W} height={H} decoding="sync" loading="eager" />
        <svg viewBox={`0 0 ${w.toFixed(2)} ${h.toFixed(2)}`} preserveAspectRatio="none" aria-hidden="true">
          {roof.faces.filter((f) => !f.selected).map((f) => (
            <path d={path(f.rings)} fill="rgba(255,255,255,.12)" stroke="#fff" stroke-width={s * 1.6} stroke-dasharray={`${s * 6} ${s * 4}`} />
          ))}
          {roof.faces.filter((f) => f.selected).map((f) => (
            <path d={path(f.rings)} fill="rgba(232,163,23,.22)" stroke="#E8A317" stroke-width={s * 3} stroke-linejoin="round" />
          ))}
          <path d={path(roof.modules)} fill="#1d1d1f" fill-opacity=".86" stroke="#E8A317" stroke-width={s * 0.7} />
        </svg>
        <span class="rp-roof__north" aria-hidden="true"><svg viewBox="0 0 20 28" width="14" height="20"><path d="M10 0 18 24 10 19 2 24Z" fill="#fff" /></svg>{t.north}</span>
        <span class="rp-roof__scale" aria-hidden="true"><i style={{ width: `${(scale / w) * 100}%` }} /><em>{scale} m</em></span>
      </div>
      <figcaption>
        <ul class="rp-roof__legend">
          <li><i class="is-sel" />{(legend ?? t.roofLegend)[0]}</li>
          <li><i class="is-mod" />{(legend ?? t.roofLegend)[1]}</li>
          {roof.faces.some((f) => !f.selected) && <li><i class="is-own" />{(legend ?? t.roofLegend)[2]}</li>}
        </ul>
        <span>{t.imgCredit}</span>
      </figcaption>
    </figure>
  );
}

const niceStep = (x: number) => {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, x)))), m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};

export function ReportChart({ c, lang }: { c: ReportChartInput; lang: ReportLang }) {
  const W = 680, H = 250, P = { l: 58, r: 14, t: 14, b: 28 };
  const all = [...c.main, ...(c.low ?? []), ...(c.high ?? []), 0];
  const min = Math.min(...all), max = Math.max(...all), span = max - min || 1;
  const n = Math.max(2, c.main.length);
  const X = (i: number) => P.l + (i / (n - 1)) * (W - P.l - P.r);
  const Y = (v: number) => P.t + (1 - (v - min) / span) * (H - P.t - P.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(v);
  const sep = (s: string) => s.replace(/[’'  ]/g, lang === 'de' ? '’' : ' ');
  const k = (v: number) => sep(Math.abs(v) >= 1000 ? (v / 1000).toLocaleString(lang === 'de' ? 'de-CH' : 'fr-CH', { maximumFractionDigits: 0 }) + 'k' : String(Math.round(v)));
  const line = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const band = c.low && c.high
    ? `${line(c.high)} ${c.low.map((v, i) => `L${X(c.low!.length - 1 - i).toFixed(1)} ${Y(c.low![c.low!.length - 1 - i]).toFixed(1)}`).join(' ')} Z`
    : '';
  const xt = c.xTicks ?? [0, 5, 10, 15, 20, 25].filter((x) => x < n);
  return (
    <figure class="rp-chart">
      <figcaption><b>{c.title}</b>{c.unit && <span> ({c.unit})</span>}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={c.alt}>
        {ticks.map((v) => (
          <g>
            <line x1={P.l} x2={W - P.r} y1={Y(v)} y2={Y(v)} stroke={Math.abs(v) < 1e-9 ? '#1d1d1f' : '#e3e3e6'} stroke-width={Math.abs(v) < 1e-9 ? 1.4 : 1} />
            <text x={P.l - 8} y={Y(v) + 4} text-anchor="end" class="rp-chart__lbl">{k(v)}</text>
          </g>
        ))}
        {xt.map((x) => <text x={X(x)} y={H - 8} text-anchor="middle" class="rp-chart__lbl">{x}</text>)}
        {band && <path d={band} fill="rgba(232,163,23,.16)" stroke="none" />}
        {c.low && <path d={line(c.low)} fill="none" stroke="#E8A317" stroke-width="1" stroke-dasharray="3 3" opacity=".7" />}
        {c.high && <path d={line(c.high)} fill="none" stroke="#E8A317" stroke-width="1" stroke-dasharray="3 3" opacity=".7" />}
        <path d={line(c.main)} fill="none" stroke="#1d1d1f" stroke-width="2.6" stroke-linejoin="round" />
        {c.marker && c.marker.x >= 0 && c.marker.x <= n - 1 && (
          <g>
            <line x1={X(c.marker.x)} x2={X(c.marker.x)} y1={P.t} y2={H - P.b} stroke="#1d1d1f" stroke-width="1.2" stroke-dasharray="4 4" />
            <circle cx={X(c.marker.x)} cy={Y(0)} r="5" fill="#fff" stroke="#E8A317" stroke-width="2.5" />
            <text x={Math.min(X(c.marker.x) + 8, W - 170)} y={P.t + 12} class="rp-chart__mk">{c.marker.label}</text>
          </g>
        )}
      </svg>
      {c.legend && (
        <ul class="rp-chart__legend">
          <li><i class="is-main" />{c.legend.main}</li>
          {c.legend.band && <li><i class="is-band" />{c.legend.band}</li>}
        </ul>
      )}
    </figure>
  );
}

const ctaAbs = (d: ReportData) => {
  const u = d.cta?.url ?? '/offerte/';
  return u.startsWith('http') ? u : (typeof location !== 'undefined' ? location.origin : 'https://www.halora.ch') + u;
};

function BlockView({ b, d }: { b: Block; d: ReportData }) {
  const t = RT[d.lang];
  switch (b.type) {
    case 'cover': {
      const parts = String(d.address ?? '').split(/,\s*/);
      const loc = contactLocation(d.lang, d.canton);
      return (
        <div class="rp-cover">
          <div class="rp-cover__img">
            <img src={`/img/bericht/cover-${coverKeyOf(b.photoKeys)}.jpg`} alt="" width="1440" height="864" />
            <div class="rp-cover__card">
              <p class="rp-cover__street">{parts[0] || b.title}</p>
              {parts.length > 1 && <p>{parts.slice(1).join(', ')}</p>}
              <p class="rp-cover__nb">{t.nonBinding}</p>
            </div>
          </div>
          <div class="rp-cover__low">
            <div class="rp-card rp-cover__who">
              <h3>{t.askUs}</h3>
              <p>{company.name}<br />{loc.street}<br />{loc.zip} {loc.city}{loc.phone && <><br />{t.tel} <a href={tel(loc.phone)}>{loc.phone}</a></>}<br /><a href={`mailto:${company.email}`}>{company.email}</a></p>
            </div>
            <div class="rp-cover__facts">
              <h3>{t.facts}</h3>
              {b.facts?.length
                ? <dl>{b.facts.map((f) => <div class={f.main ? 'is-main' : ''}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
                : b.meta?.map((m) => <p>{m}</p>)}
              {b.factsNote && <p class="rp-cover__note">{b.factsNote}</p>}
            </div>
          </div>
        </div>
      );
    }
    case 'heading':
      return <div class="rp-h"><h2>{b.text}</h2>{b.sub && <p>{b.sub}</p>}</div>;
    case 'text':
      return <p class={'rp-text' + (b.small ? ' rp-text--small' : '')}>{b.text}</p>;
    case 'highlight':
      return (
        <div class="rp-hl">
          <div class="rp-hl__main">
            <p class="rp-hl__label">{b.label}</p>
            <p class="rp-hl__value"><span class="rp-pill rp-pill--gold">{b.value}</span></p>
            {b.sub && <p class="rp-hl__sub">{b.sub}</p>}
          </div>
          {b.aside && <dl class="rp-hl__aside">{b.aside.map((k) => <div><dt>{k.label}</dt><dd>{k.value}</dd>{k.sub && <p>{k.sub}</p>}</div>)}</dl>}
        </div>
      );
    case 'kpis':
      return (
        <dl class={`rp-kpis rp-kpis--${b.columns ?? 3}`}>
          {b.items.map((k) => <div class="rp-kpi rp-card"><dt>{k.label}</dt><dd><span class="rp-pill">{k.value}</span></dd>{k.sub && <p>{k.sub}</p>}</div>)}
        </dl>
      );
    case 'table':
      return (
        <div class="rp-table">
          <table>
            {b.caption && <caption>{b.caption}</caption>}
            <thead><tr>{b.head.map((h) => <th scope="col">{h}</th>)}</tr></thead>
            <tbody>{b.rows.map((r) => <tr class={r.highlight ? 'is-hi' : ''}>{r.cells.map((c, i) => (i === 0 ? <th scope="row">{c}</th> : <td>{c}</td>))}</tr>)}</tbody>
          </table>
          {b.note && <p class="rp-table__note">{b.note}</p>}
        </div>
      );
    case 'chart':
      return <ReportChart c={b.chart} lang={d.lang} />;
    case 'roof':
      return <div>{b.caption && <p class="rp-text rp-text--small">{b.caption}</p>}<RoofImage roof={b.roof} lang={d.lang} legend={b.legend} /></div>;
    case 'photo':
      return (
        <figure class="rp-photo">
          <div class="rp-photo__img"><img src={`/img/bericht/${b.key}.jpg`} alt="" width="1440" height="600" />
            {b.title && <div class="rp-photo__t"><i aria-hidden="true" /><h2>{b.title}</h2>{b.sub && <p>{b.sub}</p>}</div>}</div>
          {b.caption && <figcaption>{b.caption}</figcaption>}
        </figure>
      );
    case 'list':
      return <ul class="rp-list">{b.items.map((i) => <li>{i}</li>)}</ul>;
    case 'notice':
      return <div class={'rp-notice' + (b.tone === 'warn' ? ' rp-notice--warn' : '')}><h3>{b.title}</h3><ul>{b.items.map((i) => <li>{i}</li>)}</ul></div>;
    case 'assume-head':
      return <div class="rp-as rp-as--head"><span>{t.colLabel}</span><span>{t.colValue}</span><span>{t.colSource}</span></div>;
    case 'assume':
      return (
        <div class="rp-as">
          <span>{b.item.label}</span>
          <span>{b.item.value}</span>
          <span>{b.item.source}{b.item.url && <> · <a href={b.item.url}>{b.item.url.replace(/^https?:\/\/(www\.)?/, '')}</a></>}{b.item.date && <> · {b.item.date}</>}</span>
        </div>
      );
    case 'visit-short':
      return (
        <div class="rp-visit rp-visit--short">
          <div><p class="rp-visit__t">{t.visitShort}</p><p class="rp-visit__p">{t.visitShortText}</p></div>
          <div class="rp-visit__act"><a class="rp-visit__btn" href={ctaAbs(d)}>{t.visitBtn}</a>{company.locations[0]?.phone && <small>{t.visitCall} <a href={tel(company.locations[0].phone)}>{company.locations[0].phone}</a></small>}</div>
        </div>
      );
    case 'steps':
      return (
        <div class="rp-steps"><h2>{t.stepsTitle}</h2>
          <ol>{t.steps.map(([h, p], i) => <li class="rp-card"><b>{String(i + 1).padStart(2, '0')}</b><h3>{h}</h3><p>{p}</p></li>)}</ol>
        </div>
      );
    case 'visit': {
      const loc = contactLocation(d.lang, d.canton);
      return (
        <div class="rp-visit">
          <div>
            <p class="rp-eyebrow">{t.visitEyebrow}</p>
            <p class="rp-visit__h">{t.visitTitle}</p>
            <p class="rp-visit__p">{t.visitText}</p>
            <p class="rp-visit__addr">{company.name} · {loc.street}, {loc.zip} {loc.city} · {company.email}</p>
          </div>
          <div class="rp-visit__act">
            <span class="rp-visit__faces"><img src="/img/team/chris-rosenberg-rund.webp" alt="" /><img src="/img/team/loris-pisciotta-rund.webp" alt="" /></span>
            <a class="rp-visit__btn" href={ctaAbs(d)}>{t.visitBtn}</a>
            {loc.phone && <><small>{t.visitCall}</small><a class="rp-visit__tel" href={tel(loc.phone)}>{loc.phone}</a></>}
          </div>
        </div>
      );
    }
    case 'contact': {
      const loc = contactLocation(d.lang, d.canton);
      const abs = d.cta ? (d.cta.url.startsWith('http') ? d.cta.url : (typeof location !== 'undefined' ? location.origin : 'https://www.halora.ch') + d.cta.url) : '';
      const shown = abs.replace(/^https?:\/\//, '').split('?')[0];
      return (
        <div class="rp-contact">
          {d.cta && (
            <div class="rp-contact__cta">
              <p class="rp-eyebrow">{t.next}</p>
              <p class="rp-contact__label">{d.cta.label}</p>
              {d.cta.text && <p class="rp-text rp-text--small">{d.cta.text}</p>}
              <a class="rp-contact__link" href={abs}>{shown} →</a>
            </div>
          )}
          <div class="rp-contact__who">
            <p class="rp-eyebrow">{t.contact}</p>
            <p class="rp-text rp-text--small">{t.contactText}</p>
            <p class="rp-contact__loc"><b>{t.location}{company.name} · {loc.city}</b><br />{loc.street}, {loc.zip} {loc.city}<br />{loc.phone && <><a href={tel(loc.phone)}>{loc.phone}</a> · </>}<a href={`mailto:${company.email}`}>{company.email}</a></p>
          </div>
        </div>
      );
    }
  }
}

function PageFrame({ d, i, n, children, body }: { d: ReportData; i: number; n: number; children?: ComponentChildren; body?: any }) {
  const t = RT[d.lang];
  return (
    <section class="rp-page" aria-label={t.page(i, n)}>
      <header class="rp-page__head">
        <div><p>{categoryOf(d)}</p><h1>{i === 1 ? t.pageTitle : d.title}</h1></div>
        <img src="/img/halora-logo.png" alt="Halora Energie" width="600" height="166" />
      </header>
      <div class="rp-page__body" ref={body}>{children}</div>
      <footer class="rp-page__foot">
        <span>{fmtDate(d.date ?? new Date(), d.lang)}</span>
        <span>{company.name}{company.locations[0]?.phone ? ` · ${company.locations[0].phone}` : ''} · halora.ch</span>
        <span>{t.page(i, n)}</span>
      </footer>
    </section>
  );
}

/** Vollständiger Bericht (alle A4-Seiten). onLayout meldet die Seitenzahl, sobald die Aufteilung steht. */
export function ReportDocument({ data, onLayout }: { data: ReportData; onLayout?: (pages: number) => void }) {
  const blocks = useMemo(() => buildBlocks(data), [data]);
  const [pages, setPages] = useState<number[][] | null>(null);
  const measure = useRef<HTMLDivElement>(null);
  const avail = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let off = false;
    setPages(null);
    (async () => {
      try { await (document as any).fonts?.ready; } catch { /* egal */ }
      await new Promise((r) => requestAnimationFrame(r));
      if (off || !measure.current || !avail.current) return;
      const a = avail.current.clientHeight - 6; // Reserve: Druckseite ist 0.4 mm kürzer (gegen Leerseiten)
      const probe = measure.current.querySelector('.rp-gapprobe') as HTMLElement;
      const gap = probe ? probe.getBoundingClientRect().height : 16;
      const hs = [...measure.current.querySelectorAll<HTMLElement>('[data-b]')].map((e) => e.getBoundingClientRect().height);
      const p = paginate(blocks, hs, a, gap);
      setPages(p);
      onLayout?.(p.length);
    })();
    return () => { off = true; };
  }, [blocks]);

  return (
    <div class="rp-doc" lang={data.lang}>
      {/* Messbereich: unsichtbar, gleiche Breite wie eine Seite */}
      {!pages && (
        <div class="rp-measure" aria-hidden="true">
          <PageFrame d={data} i={1} n={1} body={avail} />
          <div class="rp-page rp-page--measure">
            <div class="rp-page__body" ref={measure}>
              <div class="rp-gapprobe" />
              {blocks.map((b) => <div data-b class="rp-b"><BlockView b={b} d={data} /></div>)}
            </div>
          </div>
        </div>
      )}
      {pages && pages.map((idx, pi) => (
        <div class="rp-sheet">
          <PageFrame d={data} i={pi + 1} n={pages.length}>
            {idx.map((bi, k) => (
              <div class={'rp-b' + (k > 0 ? (blocks[bi].tight ? '' : ' rp-gap') : '')}><BlockView b={blocks[bi]} d={data} /></div>
            ))}
          </PageFrame>
        </div>
      ))}
    </div>
  );
}
