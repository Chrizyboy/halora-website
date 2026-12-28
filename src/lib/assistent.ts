// Klick-Assistent (Rechner und Anfrage): eine Frage pro Bildschirm, Einzelauswahl springt automatisch weiter.
// Markup: <form data-as> mit <fieldset class="ow-p" data-k="…" [data-auto]> je Frage, Knöpfe [data-back] [data-next],
// Fortschritt [data-n] [data-t] .ow-prog i. Am Ende ruft der Assistent fertig(werte) auf.
export type Werte = Record<string, string[]>;

export function starteAssistent(f: HTMLFormElement, o: { fertig: (w: Werte) => void; pruefe?: (k: string, w: Werte) => string | null; weiterText?: (k: string) => string | null }) {
  const ps = [...f.querySelectorAll<HTMLElement>('.ow-p')];
  const back = f.querySelector('[data-back]') as HTMLButtonElement, next = f.querySelector('[data-next]') as HTMLButtonElement;
  const msg = f.querySelector('.lf-msg') as HTMLElement;
  const nEl = document.querySelector('[data-n]') as HTMLElement, tEl = document.querySelector('[data-t]') as HTMLElement, bar = document.querySelector('.ow-prog i') as HTMLElement;
  let step = 0, auto: number | undefined;
  const werte = (): Werte => { const w: Werte = {}; new FormData(f).forEach((v, k) => { if (typeof v === 'string' && v) (w[k] ||= []).push(v); }); return w; };
  const show = (n: number) => {
    step = Math.max(0, Math.min(n, ps.length - 1)); const p = ps[step];
    ps.forEach((x) => (x.hidden = x !== p));
    back.hidden = step === 0; (nEl.closest('.ow-step') as HTMLElement).hidden = false;
    const skip = p.hasAttribute('data-auto') && !p.querySelector('input:checked');
    const last = step === ps.length - 1;
    next.textContent = o.weiterText?.(p.dataset.k!) ?? (last ? 'Ergebnis anzeigen' : skip ? 'Überspringen' : 'Weiter');
    next.classList.toggle('btn-gold', !skip || last); next.classList.toggle('btn-line', skip && !last);
    nEl.textContent = String(step + 1); tEl.textContent = String(ps.length + 1); bar.style.width = ((step + 1) / (ps.length + 1)) * 100 + '%';
    msg.textContent = ''; msg.className = 'lf-msg';
    const h = p.querySelector('legend') as HTMLElement; h.tabIndex = -1; if (step > 0) h.focus({ preventScroll: true });
    const top = (f.closest('section') as HTMLElement).offsetTop - 20; if (scrollY > top) scrollTo({ top, behavior: 'smooth' });
  };
  const weiter = () => {
    const k = ps[step].dataset.k!, fehler = o.pruefe?.(k, werte());
    if (fehler) { msg.textContent = fehler; msg.className = 'lf-msg err'; return; }
    if (step === ps.length - 1) { o.fertig(werte()); return; }
    show(step + 1);
  };
  next.addEventListener('click', weiter);
  back.addEventListener('click', () => show(step - 1));
  f.addEventListener('submit', (e) => { e.preventDefault(); weiter(); });
  f.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement, p = ps[step];
    if (t.type === 'radio' && p.hasAttribute('data-auto') && p.contains(t)) { clearTimeout(auto); auto = window.setTimeout(weiter, 280); }
    else if (p.contains(t) && t.type !== 'text') { next.textContent = step === ps.length - 1 ? 'Ergebnis anzeigen' : 'Weiter'; next.classList.add('btn-gold'); next.classList.remove('btn-line'); }
  });
  show(0);
  return { show, werte, fertigStand: () => { (nEl.closest('.ow-step') as HTMLElement).hidden = true; bar.style.width = '100%'; } };
}

export const chf = (n: number) => 'CHF ' + (Math.round(n / 100) * 100).toLocaleString('de-CH').replace(/[,']/g, '’');
export const chfR = (a: number, b: number) => { const x = Math.round(a / 500) * 500, y = Math.round(b / 500) * 500; return (x === y ? `CHF ${x.toLocaleString('de-CH')}` : `CHF ${x.toLocaleString('de-CH')}–${y.toLocaleString('de-CH')}`).replace(/[,']/g, '’'); };
export const zahl = (n: number, d = 0) => n.toLocaleString('de-CH', { maximumFractionDigits: d, minimumFractionDigits: d }).replace(/[,']/g, '’');
