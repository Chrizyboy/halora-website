// Solarrechner direkt im Startbild: gleiche Rechenlogik wie SolarCalc, aber kompakt (Dach links, Ergebnis rechts),
// damit das Ergebnis ohne Seitenwechsel und ohne Scrollen sichtbar ist. Start über das Ereignis «halora:dach» (EnergieStart).
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ASSUMPTIONS, recommendKwp, type Household } from '../../../lib/energy';
import { offerUrl, type Interest, type LeadParams } from '../../../lib/lead';
import { analyseRoof, defaultSelection, type RoofResult } from '../../../lib/roof';
import { summarizeRoof, planRoof, KWP_PER_MODULE } from '../../../lib/roofLayout';
import { chfSpan, numSpan, paybackText, solarAssumptions, solarNotices, solarRange, grossText, indikativText, SOLAR } from '../../../lib/solarScenarios';
import { buildSolarReport } from '../../report/solarReport';
import { roofImageFromAnalysis, planModules } from '../../report/geo';
import { track } from '../../../lib/track';
import { useRoofScan } from '../../../lib/roofImage';
import BestandBox from './BestandBox';
import RoofMap from './RoofMap';
import { useMeldung } from '../../../lib/meldung';
import { Kpi, NumField, Seg, num, searchAddress, type Hit } from './shared';

const BATT = ['0', '5', '10', '15'] as const;
// Nur Schutz gegen Datenfehler: der Ertrag aus sonnendach.ch gilt unverändert (auch Bergdächer), gleiche Zahl in Vorschau und Ergebnis
const YIELD_CLAMP: [number, number] = [600, 1500];

export default function HeroSolar() {
  const L = 'de' as const;
  const [hit, setHit] = useState<Hit | null>(null);
  const [analysis, setAnalysis] = useState<RoofResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'none' | 'ok'>('idle');
  const [cons, setCons] = useState(4500);
  const [bat, setBat] = useState<(typeof BATT)[number]>('0');

  async function laden(label: string) {
    setState('loading'); setAnalysis(null); setSelected(new Set()); setHit(null);
    track('calc_start', { tool: 'solarrechner-start', lang: L });
    try {
      const h = (await searchAddress(label))[0];
      if (!h) { setState('none'); return; }
      setHit(h);
      const r = await analyseRoof(h.x, h.y, h.egid, L);
      const found = !r.outdated && r.faces.some((f) => f.ownBuilding && f.kwp > 0); // veraltete Bundesdaten ohne 3D-Modell: kein falsches Dach
      setAnalysis(r); setSelected(defaultSelection(r.faces)); setState(found ? 'ok' : 'none');
    } catch { setState('error'); }
  }

  useEffect(() => {
    const on = (e: Event) => laden(String((e as CustomEvent).detail || ''));
    addEventListener('halora:dach', on);
    const offen = (window as any).haloraDachOffen; if (offen) laden(offen);
    return () => removeEventListener('halora:dach', on);
  }, []);

  const scan = useRoofScan(analysis?.faces);
  useEffect(() => {
    const t = scan.mask?.terraces ?? [], c = scan.mask?.canopies ?? [], ids = [...t, ...c];
    if (!ids.length || !analysis) return;
    for (const f of analysis.faces) if (ids.includes(f.id) && !f.exclude) f.exclude = c.includes(f.id) ? 'canopy' : 'terrace';
    setSelected((prev) => { const n = new Set(prev); ids.forEach((id) => n.delete(id)); return n; });
  }, [scan.mask]);
  const sum = useMemo(() => (analysis ? summarizeRoof(analysis.faces, selected, { blocked: scan.mask?.blocked, imageShift: scan.mask?.shift }) : null), [analysis, selected, scan.mask]);
  const toggleFace = (id: string) => setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const battery = Number(bat);
  const h: Household = { consumption: cons, heating: 'oel', hasHeatPump: false, ev: false };
  // nie anheben (Prüfung 29.12.2026): tiefer Ertrag bleibt tief; nur nach oben gegen Datenfehler begrenzt
  const clampY = (y: number) => Math.min(YIELD_CLAMP[1], y > 0 ? y : ASSUMPTIONS.yieldDefault);
  // Anlagengrösse nach Verbrauch wie Solarrechner und Energierechner (Entscheid Chris 28.12.2026): ganze Module auf den
  // ertragreichsten gewählten Flächen; das ganze Dach zeigt die Startseite nur als «Platz auf dem Dach»
  const plan = useMemo(() => {
    if (!sum || sum.kwp <= 0) return null;
    const nNeed = Math.max(1, Math.round(recommendKwp(null, cons, clampY(sum.yieldPerKwp)).target / KWP_PER_MODULE));
    return { mid: planRoof(sum, Math.min(nNeed, sum.modules)), low: planRoof(sum, Math.min(nNeed, sum.modulesLow)) };
  }, [sum, cons]);
  const r = useMemo(() => {
    if (!sum || !plan || plan.mid.kwp <= 0) return null;
    const yieldMid = clampY(plan.mid.yieldPerKwp), yieldLow = clampY(plan.low.yieldPerKwp || plan.mid.yieldPerKwp);
    return solarRange({ kwpLow: plan.low.kwp, kwp: plan.mid.kwp, yieldPerKwp: yieldMid, yieldLow, household: h, battery, price: SOLAR.price, feedIn: SOLAR.feedIn, existingBuilding: true });
  }, [sum, plan, cons, battery]);
  const nPlan = plan ? plan.mid.modules : 0;

  const zurueck = () => { setState('idle'); dispatchEvent(new CustomEvent('halora:zurueck')); };
  const kopf = (
    <div class="hs-top">
      <p class="hs-addr"><svg width="18" height="18" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M16 29s9-8.5 9-15a9 9 0 0 0-18 0c0 6.5 9 15 9 15z" /><circle cx="16" cy="14" r="3" /></svg>{hit?.label ?? 'Ihr Dach'}</p>
      <button type="button" class="hs-back" onClick={zurueck}>Andere Adresse</button>
    </div>
  );

  useMeldung(state === 'ok' && !!r && !!hit, () => hit && r && sum ? { tool: 'startseite', adresse: hit.label, egid: hit.egid, leistungen: ['Solaranlage'], items: [
    ['Anlage', `${num(r.mid.kwp, L, 1)} kWp, auf Verbrauch ausgelegt`], ['Platz auf dem Dach', `${num(sum.kwpLow, L, 1)}–${num(sum.kwp, L, 1)} kWp`], ['Strom pro Jahr', `${num(Math.round(r.mid.prod / 100) * 100, L)} kWh`],
    ['Nettokosten nach Förderung und Steuern', chfSpan(r.net, L)], ['Amortisation', paybackText(r.payback, L).short + ' Jahre'], ['Verbrauch', `${num(cons, L)} kWh`], ['Speicher', battery ? `${battery} kWh` : 'ohne'],
  ] } : null);
  // Vorschau-Artefakt: dort sind geo.admin-Abfragen gesperrt (nicht halora.ch, Testseite oder lokal)
  const vorschau = typeof location !== 'undefined' && !/(^|\.)halora\.ch$|github\.io$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  if (state === 'idle') return null;
  if (state === 'loading') return <div class="hs">{kopf}<p class="hs-msg" role="status"><span class="tl-spin" />Wir laden Ihr Dach aus den Daten des Bundes …</p></div>;
  if (state !== 'ok' || !analysis) {
    return (
      <div class="hs">{kopf}
        {state === 'error' && vorschau ? (
          <>
            <p class="hs-msg" role="alert">In dieser Vorschau sind die Daten des Bundes gesperrt, deshalb lädt das Dach hier nicht. Auf der Testseite und später auf halora.ch funktioniert es.</p>
            <p><a class="btn btn-gold" href="https://chrizyboy.github.io/halora-website/" target="_blank" rel="noopener">Testseite öffnen</a></p>
          </>
        ) : (
          <>
            <p class="hs-msg" role="alert">{state === 'error' ? 'Die Dachdaten des Bundes sind gerade nicht erreichbar.' : 'Für diese Adresse haben wir keine Dachdaten gefunden.'} Im Solarrechner können Sie mit eigenen Angaben rechnen.</p>
            <p><a class="btn btn-gold" href="/solarrechner/">Zum Solarrechner</a></p>
          </>
        )}
      </div>
    );
  }

  const pt = r ? paybackText(r.payback, L) : null;
  const interest: Interest[] = battery > 0 ? ['pv', 'speicher'] : ['pv'];
  const params: LeadParams = {
    interest, adresse: hit?.label, egid: hit?.egid, flaeche: sum ? Math.round(sum.roofArea) : undefined,
    kwp: r ? Math.round(r.mid.kwp * 10) / 10 : undefined, ertrag: r ? Math.round(r.mid.prod) : undefined,
    verbrauch: cons, speicher: battery || undefined, quelle: 'startseite',
  };
  // Klick auf «Offerte anfragen»: Bericht merken, das Offertformular schickt ihn mit (PDF für Kunde und Team)
  const merkeBericht = () => {
    if (!r || !sum || !analysis) return;
    try {
      const yieldMid = clampY(sum.yieldPerKwp);
      const data = buildSolarReport({
        lang: L, tool: 'solarrechner', range: r, offerUrl: offerUrl(L, params), address: hit?.label, canton: hit?.canton,
        assumptions: solarAssumptions({ lang: L, price: r.mid.price, business: r.flags.business, feedIn: SOLAR.feedIn, priceEdited: false, feedInEdited: false, yieldPerKwp: r.mid.yieldPerKwp, yieldSource: 'roof', roof: true, kwp: r.mid.kwp, battery, existingBuilding: true, hp: false, ev: false }),
        notices: solarNotices(L, true, r.mid.yieldPerKwp),
        roof: roofImageFromAnalysis(analysis.faces, selected, scan.mask?.uncertain ? [] : sum.moduleRects, sum.imageShift, nPlan, sum.moduleGroups),
        roofText: (scan.mask?.uncertain ? 'Grobe Schätzung (Lage auf dem Luftbild nicht eindeutig): ' : '') + `${num(nPlan, L)} Module · ${num(r.mid.kwp, L, 1)} kWp, auf Ihren Verbrauch ausgelegt · Platz auf dem Dach für bis zu ${num(sum.modules, L)} Module`,
        bestandText: analysis.bestand ? `Laut Bundesregister ist an dieser Adresse schon eine Solaranlage mit ${num(analysis.bestand.kw, L, 1)} kW in Betrieb${analysis.bestand.seit ? ` (seit ${analysis.bestand.seit})` : ''}. Die Berechnung zeigt eine zusätzliche Anlage auf den gewählten Flächen. Ob dafür Platz ist und was die bestehende Anlage an Ihrem Verbrauch schon deckt, klären wir vor Ort.` : undefined,
        consumption: cons, battery,
        daten: { egid: hit?.egid, haushalt_kwh: cons, speicher_kwh: battery, module: nPlan, auslegung: 'need', dachflaeche_m2: Math.round(sum.roofArea), ertragsquelle: 'dach' },
      });
      localStorage.setItem('ds-calc-report', JSON.stringify({ savedAt: Date.now(), data: { ...data, date: new Date().toISOString() } }));
    } catch { /* ignorieren */ }
  };
  // gewählte Dachflächen mitgeben, damit der Solarrechner dieselbe Auswahl zeigt (Befund 31.12.2026)
  const details = '/solarrechner/?' + new URLSearchParams({ adresse: hit?.label ?? '', verbrauch: String(cons), ...(battery ? { speicher: bat } : {}), ...(selected.size ? { flaechen: [...selected].join(',') } : {}) }).toString();

  return (
    <div class="hs is-ok">
      {kopf}
      <div class="hs-grid">
        <div class="hs-map">
          <RoofMap lang={L} faces={analysis.faces} selected={selected} onToggle={toggleFace} modules={analysis.bestand || !sum ? [] : planModules(sum.moduleRects, sum.moduleGroups, nPlan)} scan={scan} blocked={scan?.mask?.blocked} perFace={sum?.perFace} />
        </div>
        <div class="hs-out" aria-live="polite">
          {analysis.bestand ? (
            // Prüfung 30.12.2026: bestehende Anlage → keine neue Vollbelegung
            <BestandBox lang={L} kw={num(analysis.bestand.kw, L, 1)} kwNum={analysis.bestand.kw} seit={analysis.bestand.seit} adresse={hit?.label} egid={hit?.egid} quelle="startseite" />
          ) : r && pt && sum ? (
            <>
              <p class="hs-kwp"><b>{num(r.mid.kwp, L, 1)} kWp</b> · {num(nPlan, L)} Module, auf Ihren Verbrauch ausgelegt{scan.mask?.uncertain ? ' (grobe Schätzung)' : ''} · {numSpan(r.prod, L, 100)} kWh im Jahr</p>
              <p class="hs-platz">Platz auf dem Dach: {num(sum.modulesLow, L)}–{num(sum.modules, L)} Module ({num(sum.kwpLow, L, 1)}–{num(sum.kwp, L, 1)} kWp)</p>
              {analysis.bestand && <p class="hs-msg">{`Laut Bundesregister ist hier schon eine Solaranlage mit ${num(analysis.bestand.kw, L, 1)} kW in Betrieb${analysis.bestand.seit ? ` (seit ${analysis.bestand.seit})` : ''}. Die Zahlen zeigen eine zusätzliche Anlage; ob dafür Platz ist, klären wir vor Ort.`}</p>}
              {r.flags.gross ? <p class="hs-msg"><b>{grossText(L).title}.</b> {grossText(L).text}</p> : <dl class="hs-kpis">
                <Kpi big label="Amortisation" value={r.payback.low === null ? `> ${ASSUMPTIONS.lifetime}` : pt.short} unit="Jahre" />
                <Kpi big label="Nettokosten nach Förderung und Steuern" value={chfSpan(r.net, L)} />
                {!r.flags.business && <Kpi big label={`Gewinn nach ${ASSUMPTIONS.lifetime} Jahren`} value={chfSpan(r.gain, L)} />}
              </dl>}
              {r.flags.indikativ && !r.flags.gross && <p class="hs-msg"><b>{indikativText(L, r.mid.kwp).title}.</b> {indikativText(L, r.mid.kwp).text}</p>}
              <div class="hs-in">
                <NumField id="hs-cons" label="Stromverbrauch pro Jahr" value={cons} onChange={setCons} unit="kWh" min={0} max={500000} />
                <Seg name="hs-bat" label="Batteriespeicher" value={bat} options={BATT.map((b) => [b, b === '0' ? 'Ohne' : `${b} kWh`] as [typeof b, string])} onChange={setBat} />
              </div>
              <div class="hs-cta">
                <a class="btn btn-gold" href={offerUrl(L, params)} onClick={merkeBericht}>Offerte anfragen</a>
                <a class="hs-more" href={details}>Alle Details</a>
              </div>
            </>
          ) : <p class="hs-msg">Tippen Sie mindestens eine Dachfläche an.</p>}
        </div>
      </div>
    </div>
  );
}
