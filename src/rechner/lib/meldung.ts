// Meldet eine fertige Berechnung an Halora (/api/rechnung/): einmal pro Adresse und Rechner und Sitzung,
// erst wenn das Ergebnis ein paar Sekunden steht (Dachflächen an-/abwählen löst keine Flut aus).
import { useEffect, useRef } from 'preact/hooks';
import { herkunftLesen } from '../../lib/herkunft';

export interface Meldung { tool: 'energierechner' | 'solarrechner' | 'startseite'; adresse: string; egid?: string; leistungen: string[]; items: [string, string][] }

export function melde(m: Meldung) {
  const key = 'halora-rechnung:' + m.tool + ':' + m.adresse.toLowerCase();
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* ohne Speicher trotzdem senden */ }
  fetch('/api/rechnung/', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...m, herkunft: herkunftLesen() }) }).catch(() => {});
}

/** Sendet, sobald `bereit` 4 s lang wahr ist; `daten` wird erst dann gelesen (aktueller Stand). */
export function useMeldung(bereit: boolean, daten: () => Meldung | null) {
  const f = useRef(daten); f.current = daten;
  useEffect(() => {
    if (!bereit) return;
    const t = window.setTimeout(() => { const m = f.current(); if (m && m.adresse) melde(m); }, 4000);
    return () => clearTimeout(t);
  }, [bereit]);
}
