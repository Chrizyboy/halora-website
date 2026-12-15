// „Bericht als PDF“: Button → Vollbild-Vorschau der A4-Seiten → „PDF speichern / drucken“ (druckt nur den Bericht).
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { track } from '../../lib/track';
import { ReportDocument } from './Report';
import type { ReportData, ReportLang } from './types';
import './report.css';

const BT = {
  de: { open: 'Bericht als PDF', print: 'PDF speichern / drucken', close: 'Schliessen', preview: 'Vorschau Ihres Berichts', pages: (n: number) => `${n} Seite${n === 1 ? '' : 'n'} A4`, hint: 'Im Druckdialog «Als PDF speichern» wählen.', loading: 'Bericht wird aufbereitet …' },
  fr: { open: 'Rapport en PDF', print: 'Enregistrer en PDF / imprimer', close: 'Fermer', preview: 'Aperçu de votre rapport', pages: (n: number) => `${n} page${n === 1 ? '' : 's'} A4`, hint: 'Dans la boîte d’impression, choisissez « Enregistrer au format PDF ».', loading: 'Préparation du rapport …' },
};

const A4_PX = 210 * 96 / 25.4; // 793.7 px

const fileName = (d: ReportData) => {
  const date = (d.date ?? new Date()).toISOString().slice(0, 10);
  const t = d.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `Halora_${t}_${date}`;
};

/** Vorschau-Dialog; kann auch ohne Button genutzt werden (z. B. von B2). */
export function ReportPreview({ data, onClose }: { data: ReportData; onClose: () => void }) {
  const t = BT[data.lang];
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(1);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const stack = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - (window.innerWidth < 640 ? 24 : 64)) / A4_PX));
    fit();
    window.addEventListener('resize', fit);
    const prevFocus = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    html.classList.add('rp-open');
    const prevTitle = document.title;
    document.title = fileName(data); // Standard-Dateiname beim Speichern als PDF
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('keydown', onKey);
      html.classList.remove('rp-open');
      document.title = prevTitle;
      prevFocus?.focus?.();
    };
  }, []);

  async function print() {
    const imgs = [...(stack.current?.querySelectorAll('img') ?? [])];
    await Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : i.decode().catch(() => {}))));
    window.print();
  }

  return createPortal(
    <div class="rp-modal" role="dialog" aria-modal="true" aria-label={t.preview}>
      <div class="rp-modal__bar">
        <p class="rp-modal__title"><b>{t.preview}</b>{pages > 0 && <span> · {t.pages(pages)}</span>}<small>{t.hint}</small></p>
        <div class="rp-modal__act">
          <button type="button" class="btn rp-modal__print" onClick={print} disabled={!pages}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" /></svg>
            {t.print}
          </button>
          <button type="button" class="rp-modal__close" ref={closeBtn} onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            {t.close}
          </button>
        </div>
      </div>
      <div class="rp-modal__scroll">
        {!pages && <p class="rp-modal__loading">{t.loading}</p>}
        <div class="rp-stack" ref={stack} style={{ '--rp-s': String(scale) } as any}>
          <ReportDocument data={data} onLayout={setPages} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Button + Vorschau. `build` erzeugt die Berichtsdaten erst beim Klick (aktueller Stand). */
export function ReportButton({ lang, build, label, className }: { lang: ReportLang; build: () => ReportData; label?: string; className?: string }) {
  // Für die Offerte: der aktuelle Rechner-Stand wird beim Klick auf «Offerte» mitgenommen (siehe Hook unten)
  if (typeof window !== 'undefined') (window as any).__dsReport = build;
  const [data, setData] = useState<ReportData | null>(null);
  return (
    <>
      <button type="button" class={className ?? 'rp-open-btn'} onClick={() => {
        const d = { ...build(), date: new Date() };
        setData(d);
        track('report_pdf', { tool: d.tool, lang: d.lang, kwpBand: d.kwpBand });
      }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 2h9l5 5v15H6z" /><path d="M14 2v6h6M9 13h8M9 17h8M9 9h3" /></svg>
        {label ?? BT[lang].open}
      </button>
      {data && <ReportPreview data={data} onClose={() => setData(null)} />}
    </>
  );
}

// Klick auf einen Link zur Offerte (/de/offerte/, /fr/devis/): Rechner-Bericht für das Offerte-Formular merken
// (localStorage «ds-calc-report», 24 h). Der OfferWizard schickt ihn als calcReport mit (PDF in der Mail).
if (typeof document !== 'undefined' && !(window as any).__dsReportHook) {
  (window as any).__dsReportHook = 1;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || typeof (window as any).__dsReport !== 'function') return;
    let u: URL;
    try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== location.origin || !/^\/offerte\/?$/.test(u.pathname)) return;
    try {
      const data = { ...(window as any).__dsReport(), date: new Date().toISOString() };
      localStorage.setItem('ds-calc-report', JSON.stringify({ savedAt: Date.now(), data }));
    } catch { /* ignorieren */ }
  }, true);
}
