// Energierechner: zuerst wählen (Solaranlage, Wärmepumpe, Ladestation), dann nur die Fragen dazu, eine Frage pro Bildschirm.
// Am Ende ein gemeinsames Ergebnis: Gesamtübersicht oben, darunter je Anlage ein eigener Block. Wärmepumpe und Auto
// erhöhen den Stromverbrauch, den die Solaranlage teilweise deckt (Eigenverbrauch steigt).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { funnel } from '../../../lib/track';
import { ASSUMPTIONS, recommendKwp, type Household } from '../../../lib/energy';
import { analyseRoof, defaultSelection, orientationLabel, regionErtrag, type RoofResult } from '../../../lib/roof';
import { summarizeRoof, planRoof, KWP_PER_MODULE } from '../../../lib/roofLayout';
import { chfSpan, paybackText, solarRange, subsidyText, SOLAR } from '../../../lib/solarScenarios';
import { useRoofScan } from '../../../lib/roofImage';
import BestandBox from './BestandBox';
import RoofMap from './RoofMap';
import RoofFaces from './RoofFaces';
import { AddressSearch, MailForm, NumField, Seg, num, searchAddress, type Hit } from './shared';
import { ReportButton } from '../../report/ReportButton';
import { buildSolarReport, formatAddress, solarDaten } from '../../report/solarReport';
import { planModules, roofImageFromAnalysis } from '../../report/geo';
import type { ReportBlock, ReportData } from '../../report/types';
import { solarAssumptions, solarNotices, grossText, indikativText } from '../../../lib/solarScenarios';
import { useMeldung } from '../../../lib/meldung';
import { ladeGebaeude, wpRechne, ladeRechne, chf, chfR, zahl, STROM, type Gebaeude } from '../../../../lib/kombi';
import { ANNAHMEN } from '../../../../lib/annahmen';

type Teil = 'solar' | 'wp' | 'lade';
const TEILE: { k: Teil; t: string; d: string; img: string }[] = [
  { k: 'solar', t: 'Solaranlage', d: 'Strom vom eigenen Dach', img: 'pv' },
  { k: 'wp', t: 'Wärmepumpe', d: 'Heizen ohne Öl und Gas', img: 'wp-luft' },
  { k: 'lade', t: 'Ladestation', d: 'Das Auto zu Hause laden', img: 'pv-laden' },
];
type Typ = 'efh' | 'mfh' | 'betrieb';
interface Frage { k: string; teil?: Teil; nur?: Teil[]; f: string; h?: string; o: string[]; multi?: boolean; ohneAdresse?: boolean; typ?: Typ[]; zahl?: boolean; altbau?: boolean }
// Gebäudeart wie im Solarrechner (Prüfung 30.12.2026, Chris: «was ist wenn es ein Unternehmen oder Mehrfamilienhaus ist?»)
const GEB_TYP: Record<string, Typ> = { 'Einfamilienhaus': 'efh', 'Mehrfamilienhaus': 'mfh', 'Betrieb / Gewerbe': 'betrieb' };
// Neubau (Chris 30.12.2026): Standort freiwillig, keine Fragen zur alten Heizung, kein Dach aus den Bundesdaten
const BAU: Frage = { k: 'bau', nur: ['solar', 'wp'], f: 'Geht es um ein bestehendes Gebäude oder einen Neubau?', o: ['Bestehendes Gebäude', 'Neubau'] };
const FRAGEN: Frage[] = [
  { k: 'gebaeude', nur: ['solar', 'wp'], f: 'Um welches Gebäude geht es?', o: Object.keys(GEB_TYP) },
  { k: 'personen', nur: ['solar', 'wp'], typ: ['efh'], f: 'Wie viele Personen leben im Haushalt?', o: ['1 Person', '2 Personen', '3 Personen', '4 Personen', '5 und mehr'] },
  // Mehrfamilienhaus und Betrieb: Verbrauch laut Stromrechnung statt Personenzahl (Frage-Text je Gebäudeart unten)
  { k: 'verbrauch', nur: ['solar', 'wp'], typ: ['mfh', 'betrieb'], f: '', o: [], zahl: true },
  // nur ohne Adresse (Rechner-Prüfung Punkt 15): statt Gebäuderegister grob erfragt
  { k: 'flaeche', teil: 'wp', ohneAdresse: true, f: 'Wie gross ist die beheizte Fläche etwa?', h: 'Wohnfläche aller beheizten Räume.', o: ['bis 120 m²', '120 bis 180 m²', '180 bis 250 m²', 'über 250 m²'] },
  { k: 'baujahr', teil: 'wp', ohneAdresse: true, altbau: true, f: 'Wann wurde das Haus gebaut?', o: ['vor 1980', '1980 bis 2000', '2001 bis 2010', 'nach 2010'] },
  { k: 'heizung', teil: 'wp', altbau: true, f: 'Wie heizen Sie heute?', o: ['Öl', 'Gas', 'Elektro', 'Holz/Pellets', 'Andere'] },
  { k: 'verteilung', teil: 'wp', altbau: true, f: 'Wie wird die Wärme verteilt?', h: 'Das beeinflusst, wie effizient die Wärmepumpe arbeitet.', o: ['Radiatoren', 'Bodenheizung', 'Radiatoren und Bodenheizung'] },
  { k: 'renoviert', teil: 'wp', altbau: true, f: 'Was wurde in den letzten 20 Jahren erneuert?', h: 'Mehrfachauswahl möglich.', multi: true, o: ['Fenster', 'Fassade', 'Dach', 'Kellerdecke', 'Nichts davon'] },
  { k: 'anzahl', teil: 'lade', f: 'Wie viele Ladestationen brauchen Sie?', o: ['1', '2', '3 bis 5', '6 und mehr'] },
  { k: 'km', teil: 'lade', f: 'Wie viel fahren Sie pro Jahr und Auto?', o: ['bis 10’000 km', '10’000 bis 20’000 km', 'über 20’000 km'] },
  { k: 'distanz', teil: 'lade', f: 'Wie weit ist der Parkplatz vom Stromverteiler entfernt?', o: ['unter 10 m', '10 bis 25 m', 'über 25 m', 'Weiss nicht'] },
  { k: 'speicher', teil: 'solar', f: 'Möchten Sie einen Batteriespeicher?', h: 'Damit nutzen Sie den Sonnenstrom auch am Abend.', o: ['Ja', 'Nein', 'Weiss nicht'] },
];
const FLAECHE: Record<string, number> = { 'bis 120 m²': 110, '120 bis 180 m²': 150, '180 bis 250 m²': 210, 'über 250 m²': 280 };
const BAUJAHR: Record<string, number> = { 'vor 1980': 1965, '1980 bis 2000': 1990, '2001 bis 2010': 2005, 'nach 2010': 2015 };
const TEIL_NAME: Record<Teil, string> = { solar: 'Solaranlage', wp: 'Wärmepumpe', lade: 'Ladestation' };
const GRUND: Record<number, number> = { 1: 2000, 2: 3000, 3: 3800, 4: 4500, 5: 5200 }; // Haushaltsstrom ohne Heizung/Auto
// Nur Schutz gegen Datenfehler: der Ertrag aus sonnendach.ch gilt unverändert (gleiche Zahl wie in der Dachvorschau)
const YC: [number, number] = [600, 1500];

export default function Energierechner({ start = [] as Teil[] }) {
  const [teile, setTeile] = useState<Set<Teil>>(new Set(start));
  const [ant, setAnt] = useState<Record<string, string[]>>({});
  const [step, setStep] = useState(0);
  const [fertig, setFertig] = useState(false);
  const [msg, setMsg] = useState('');
  const [hit, setHit] = useState<Hit | null>(null);
  const [roof, setRoof] = useState<RoofResult | null>(null);
  const [roofState, setRoofState] = useState<'idle' | 'loading' | 'ok' | 'none'>('idle');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [geb, setGeb] = useState<Gebaeude | null>(null);
  const [flaecheIn, setFlaecheIn] = useState(0);
  const [verbrauch, setVerbrauch] = useState(0);
  const [groesse, setGroesse] = useState<'roof' | 'need'>('need');
  const [periode, setPeriode] = useState<'offen' | 'bis' | 'ab'>('offen');
  const [ohneAdr, setOhneAdr] = useState(false);
  const [region, setRegion] = useState<{ kwhKwp: number; n: number } | null>(null);

  // Von der Startseite: Auswahl und Adresse schon bekannt → direkt zur ersten Frage
  useEffect(() => {
    const p = new URLSearchParams(location.search); const m = p.get('mit'); const adr = p.get('adresse');
    const t = m ? (m.split(',').filter((x) => ['solar', 'wp', 'lade'].includes(x)) as Teil[]) : [];
    if (t.length) setTeile(new Set(t));
    const mitBau = t.some((x) => x !== 'lade') ? 1 : 0;
    if (t.length) setStep(1);
    // mit Adresse von der Startseite: bestehendes Gebäude (änderbar mit «Zurück»)
    if (t.length && adr) searchAddress(adr).then((r) => { if (r[0]) { if (mitBau) setAnt((a) => ({ ...a, bau: ['Bestehendes Gebäude'] })); waehleAdresse(r[0], new Set(t), false); setStep(2 + mitBau); } }).catch(() => {});
  }, []);

  // Bildschirme: Auswahl, Adresse, dann nur die Fragen der gewählten Anlagen
  const fn = useRef<ReturnType<typeof funnel> | null>(null);
  useEffect(() => { fn.current = funnel('energierechner'); }, []);
  const typ: Typ = GEB_TYP[ant.gebaeude?.[0] ?? ''] ?? 'efh';
  const neubau = ant.bau?.[0] === 'Neubau' && (teile.has('solar') || teile.has('wp'));
  const screens = useMemo(() => ['was', ...(teile.has('solar') || teile.has('wp') ? ['bau'] : []), 'adresse', ...FRAGEN.filter((q) => (!q.teil || teile.has(q.teil)) && (!q.nur || q.nur.some((t) => teile.has(t))) && (!q.ohneAdresse || ohneAdr || neubau) && (!q.altbau || !neubau) && (!q.typ || q.typ.includes(typ))).map((q) => q.k)], [teile, ohneAdr, typ, neubau]);
  const cur = screens[step];
  const total = screens.length + 1;

  async function waehleAdresse(h: Hit, tt: Set<Teil> = teile, nb = neubau) {
    setHit(h); setMsg('');
    // Neubau: Dach und Gebäuderegister gehören zum heutigen Gebäude (oder fehlen), darum nur der Ertrag der Umgebung
    if (nb) { setRoof(null); setRoofState('idle'); setGeb(null); setRegion(null); if (tt.has('solar')) regionErtrag(h.x, h.y).then(setRegion).catch(() => setRegion(null)); return; }
    if (tt.has('solar')) {
      setRoofState('loading'); setRoof(null);
      analyseRoof(h.x, h.y, h.egid, 'de').then((r) => { setRoof(r); setSel(defaultSelection(r.faces)); setRoofState(!r.outdated && r.faces.some((f) => f.ownBuilding && f.kwp > 0) ? 'ok' : 'none'); }).catch(() => setRoofState('none'));
    }
    ladeGebaeude(h.egid).then((g) => {
      setGeb(g); if (g?.flaeche) setFlaecheIn(g.flaeche);
      // mehr als 2 Wohnungen laut Gebäuderegister: Mehrfamilienhaus vorwählen (änderbar)
      if ((g?.wohnungen ?? 0) > 2) setAnt((a) => (a.gebaeude ? a : { ...a, gebaeude: ['Mehrfamilienhaus'] }));
    }).catch(() => setGeb(null));
  }

  const bauErst = useRef(true);
  useEffect(() => {
    if (bauErst.current) { bauErst.current = false; return; }
    setHit(null); setRoof(null); setRoofState('idle'); setGeb(null); setRegion(null); setOhneAdr(false); setFlaecheIn(0);
  }, [neubau]);

  const weiter = () => {
    if (cur === 'was' && !teile.size) { setMsg('Bitte wählen Sie mindestens eine Anlage.'); return; }
    if (cur === 'verbrauch' && !(verbrauch > 0)) { setMsg(typ === 'betrieb' ? 'Bitte tragen Sie den Jahresverbrauch Ihres Betriebs ein.' : 'Bitte tragen Sie den Jahresverbrauch des Hauses ein.'); return; }
    if (cur === 'adresse' && !hit && !ohneAdr && !neubau) { setMsg(teile.has('solar') ? 'Bitte wählen Sie Ihre Adresse aus der Liste.' : 'Bitte wählen Sie Ihre Adresse aus der Liste oder rechnen Sie ohne Adresse.'); return; }
    setMsg('');
    if (step >= screens.length - 1) { setFertig(true); fn.current?.done(); (window as any).haloraZaehlen?.('rechner_ergebnis'); return; }
    fn.current?.step(screens[step + 1]);
    setStep(step + 1);
  };
  useEffect(() => { document.querySelector('.ow')?.classList.toggle('is-res', fertig); }, [fertig]);
  useEffect(() => { const top = document.querySelector('.er')?.getBoundingClientRect().top ?? 0; if (top < 0) document.querySelector('.er')?.scrollIntoView({ behavior: 'smooth' }); }, [step, fertig]);

  const setA = (k: string, v: string, multi?: boolean) => {
    setAnt((a) => { const alt = a[k] || []; let neu = multi ? (alt.includes(v) ? alt.filter((x) => x !== v) : [...alt.filter((x) => (v === 'Nichts davon' ? false : x !== 'Nichts davon')), v]) : [v]; return { ...a, [k]: neu }; });
    if (!multi) window.setTimeout(() => { setStep((s) => (s < screens.length - 1 ? s + 1 : s)); if (step >= screens.length - 1) setFertig(true); }, 260);
  };
  const a1 = (k: string, d = '') => ant[k]?.[0] ?? d;

  // ---------- Rechnen ----------
  const personen = Math.max(1, parseInt(a1('personen', '3')) || 3);
  // Warmwasser der Wärmepumpe: im Mehrfamilienhaus Wohnungen × 2,2 Personen (BFS, mittlere Haushaltsgrösse), sonst Antwort bzw. 3
  const wwPersonen = typ === 'mfh' && (geb?.wohnungen ?? 0) >= 2 ? Math.round(geb!.wohnungen! * 2.2) : personen;
  // Ohne Adresse: Fläche und Baujahr aus den groben Antworten (Startwert, im Ergebnis änderbar)
  useEffect(() => { if ((neubau || (ohneAdr && !hit)) && ant.flaeche?.[0] && FLAECHE[ant.flaeche[0]]) setFlaecheIn(FLAECHE[ant.flaeche[0]]); }, [ohneAdr, hit, ant.flaeche, neubau]);
  const baujahr = geb?.baujahr || (ohneAdr ? BAUJAHR[a1('baujahr')] || 0 : 0);
  const wp = useMemo(() => teile.has('wp') && flaecheIn > 20
    ? (neubau ? wpRechne({ heizung: 'Neubau', verteilung: ANNAHMEN.neubau.verteilung, personen: wwPersonen, renoviert: [], flaeche: flaecheIn, baujahr: 0, neubau: true })
      : wpRechne({ heizung: a1('heizung', 'Öl'), verteilung: a1('verteilung', 'Radiatoren'), personen: wwPersonen, renoviert: ant.renoviert || [], flaeche: flaecheIn, baujahr }))
    : null, [teile, flaecheIn, geb, ant, baujahr, neubau]);
  // Die Wahl der Person gilt (Prüfung 1.1.2027): Einfamilienhaus wird nicht wegen der Wohnungszahl im Register zum Mehrfamilienhaus
  const mfh = typ === 'mfh';
  const lade = useMemo(() => teile.has('lade') ? ladeRechne({ anzahl: a1('anzahl', '1'), km: a1('km'), distanz: a1('distanz'), mfh }) : null, [teile, ant, mfh]);
  // Einfamilienhaus: Richtwert nach Personen; Mehrfamilienhaus und Betrieb: Angabe laut Stromrechnung
  const grund = typ === 'efh' ? GRUND[Math.min(personen, 5)] : verbrauch;

  const scan = useRoofScan(teile.has('solar') ? roof?.faces : undefined);
  const sum = useMemo(() => (roof ? summarizeRoof(roof.faces, sel, { blocked: scan.mask?.blocked, imageShift: scan.mask?.shift }) : null), [roof, sel, scan.mask]);
  const battery = a1('speicher') === 'Ja' ? 10 : 0;
  // Neubau: Ertrag der Umgebung (mit Standort) oder Median aus unseren Offerten, Anlage auf den Verbrauch ausgelegt, kein Steuerabzug
  const yNeu = Math.min(YC[1], region?.kwhKwp ?? ASSUMPTIONS.yieldDefault);
  const sol = useMemo(() => {
    if (teile.has('solar') && neubau) {
      const n = Math.max(1, Math.round(recommendKwp(null, grund + (wp ? wp.stromL : 0) + (lade && !mfh ? lade.kwh : 0), yNeu).target / KWP_PER_MODULE));
      const kwp = Math.round(n * KWP_PER_MODULE * 100) / 100;
      const h: Household = { consumption: grund, heating: wp ? 'wp' : 'oel', hasHeatPump: !!wp, heatingDemand: wp ? wp.stromL * ASSUMPTIONS.jaz.luft : undefined, ev: !!lade, evKm: lade ? lade.km * lade.autos : undefined };
      return grund > 0 ? solarRange({ kwpLow: kwp, kwp, yieldPerKwp: yNeu, yieldLow: yNeu, household: h, battery, price: SOLAR.price, feedIn: SOLAR.feedIn, existingBuilding: false, periode, business: typ === 'betrieb', typ }) : null;
    }
    if (!teile.has('solar') || !sum || sum.kwp <= 0 || roof?.bestand) return null; // bestehende Anlage: keine neue Vollbelegung (Prüfung 30.12.2026)
    const yc = (y: number) => Math.min(YC[1], y > 0 ? y : ASSUMPTIONS.yieldDefault); // nie anheben, nur nach oben begrenzt
    // Anlagengrösse: ganze gewählte Dachfläche oder auf den Verbrauch (Haushalt + Wärmepumpe + Auto) ausgelegt
    const bedarf = recommendKwp(null, grund + (wp ? wp.stromL : 0) + (lade && !mfh ? lade.kwh : 0), yc(sum.yieldPerKwp)).target;
    // Prüfung 30.12.2026 (A01): ganze Module, Ertrag der wirklich belegten Flächen
    let kwp = sum.kwp, kwpLow = sum.kwpLow, yMid = yc(sum.yieldPerKwp), yLow = yc(sum.kwpLow ? sum.kwhLow / sum.kwpLow : sum.yieldPerKwp);
    if (groesse === 'need') {
      const nNeed = Math.max(1, Math.round(bedarf / KWP_PER_MODULE));
      const pm = planRoof(sum, Math.min(nNeed, sum.modules)), pl = planRoof(sum, Math.min(nNeed, sum.modulesLow));
      kwp = pm.kwp; kwpLow = pl.kwp; yMid = yc(pm.yieldPerKwp); yLow = yc(pl.yieldPerKwp || pm.yieldPerKwp);
    }
    const h: Household = { consumption: grund, heating: wp ? 'wp' : 'oel', hasHeatPump: !!wp, heatingDemand: wp ? wp.stromL * ASSUMPTIONS.jaz.luft : undefined, ev: !!lade, evKm: lade ? lade.km * lade.autos : undefined };
    return solarRange({ kwpLow, kwp, yieldPerKwp: yMid, yieldLow: yLow, household: h, battery, price: SOLAR.price, feedIn: SOLAR.feedIn, existingBuilding: true, periode, business: typ === 'betrieb', typ });
  }, [teile, roof, sum, grund, wp, lade, battery, groesse, mfh, periode, typ, neubau, yNeu]);
  // ganze Module wie die geplante Anlage (gleiche Zahl wie «Auf Verbrauch ausgelegt»)
  const bedarfKwp = sum && sum.kwp > 0 ? planRoof(sum, Math.min(sum.modules, Math.max(1, Math.round(recommendKwp(null, grund + (wp ? wp.stromL : 0) + (lade && !mfh ? lade.kwh : 0), Math.min(YC[1], sum.yieldPerKwp > 0 ? sum.yieldPerKwp : ASSUMPTIONS.yieldDefault)).target / KWP_PER_MODULE)))).kwp : 0;

  // ---------- Gesamtzahlen (Ergebnis, Bericht, Meldung) ----------
  // über SOLAR.grossKwp (1'000 kWp) keine Preise: Solar zählt dann nicht in Investition und Ersparnis
  const gross = !!sol?.flags.gross;
  // ab 150 kWp Indikativpreis, von Halora zu prüfen (Entscheid Chris 30.12.2026)
  const ind = sol && !gross && sol.flags.indikativ ? indikativText('de', sol.mid.kwp) : null;
  const invLow = (sol && !gross ? sol.net.low : 0) + (wp ? wp.luft[0] : 0) + (lade ? lade.preis[0] : 0);
  const invHigh = (sol && !gross ? sol.net.high : 0) + (wp ? wp.luft[1] : 0) + (lade ? lade.preis[1] : 0);
  const sparSol = sol && !gross ? sol.year1.mid : 0, sparWp = wp ? wp.spar : 0, sparLade = lade && !mfh ? lade.benzin - lade.kosten : 0;
  const sparTot = sparSol + sparWp + sparLade;
  // Rechnungsbetrag zuerst (wie Offerte und Solarrechner-Details), Betrag nach Förderung und Steuern darunter (Prüfung 1.1.2027)
  const rechLow = (sol && !gross ? sol.invest.low : 0) + (wp ? wp.luft[0] : 0) + (lade ? lade.preis[0] : 0);
  const rechHigh = (sol && !gross ? sol.invest.high : 0) + (wp ? wp.luft[1] : 0) + (lade ? lade.preis[1] : 0);
  const mitAbzug = rechLow !== invLow || rechHigh !== invHigh;
  const rechLabel = sol?.flags.business ? 'Rechnungsbetrag exkl. MWST' : 'Rechnungsbetrag';
  const nettoLabel = sol && (sol.flags.business || neubau) ? 'nach Förderung' : 'nach Förderung und Steuern';
  // Ersparnis: bei mehreren Teilen aufgeteilt, damit klar ist, woher sie kommt
  const sparTeile = ([['Solaranlage', sparSol], ['Wärmepumpe', sparWp], ['E-Auto gegenüber Benzin', sparLade]] as [string, number][]).filter(([, v]) => v > 0);
  const sparText = sparTeile.length > 1 ? sparTeile.map(([k, v]) => `${k} ${chf(v)}`).join(', ') : '';
  const nurLade = teile.size === 1 && teile.has('lade');
  // Amortisation nur für die Solaranlage: eine Wärmepumpe oder Ladestation ersetzt eine Heizung bzw. Tankfüllungen und wird nicht «zurückverdient».
  // Gleiche Zahl wie Solarrechner und Bericht: mittleres Szenario mit Teuerung, Modulalterung und Ersatzkosten (nicht Investition ÷ Ersparnis im 1. Jahr).
  const amort = sol ? sol.payback.mid : null;
  const amortLabel = teile.size > 1 ? 'Solaranlage rechnet sich nach' : 'Rechnet sich nach';
  const amortTxt = amort !== null ? `ca. ${zahl(Math.round(amort))} Jahren` : `über ${ASSUMPTIONS.lifetime} Jahren`;
  const zusatz = (wp ? wp.stromL : 0) + (lade && !mfh ? lade.kwh : 0);
  const off = new URLSearchParams();
  if (teile.has('solar')) off.append('leistung', 'photovoltaik');
  if (teile.has('wp')) off.append('leistung', 'waermepumpe');
  if (teile.has('lade')) off.append('leistung', 'ladestation');
  if (hit) { off.set('adresse', hit.label); if (hit.egid && !neubau) off.set('egid', String(hit.egid)); }
  if (neubau) off.set('neubau', '1');
  // gleicher Verbrauch wie im Bericht: Haushalt plus neue Wärmepumpe und neues E-Auto
  if (teile.has('solar') || teile.has('wp')) { off.set('verbrauch', String(Math.round(grund + (wp ? wp.stromL : 0) + (lade && !mfh ? lade.kwh : 0)))); if (typ === 'efh') off.set('haushalt', String(grund)); if (wp) off.set('waermepumpe', 'neu'); if (lade) off.set('eauto', 'neu'); }
  if (wp) off.set('wohnflaeche', String(flaecheIn));
  off.set('quelle', 'energierechner');
  off.set('gebaeude', typ);
  if (wp && !neubau) off.set('heizung', a1('heizung', 'Öl'));
  if (sol && battery > 0) off.set('speicher', String(battery));
  if (sol) { off.set('kwp', String(Math.round(sol.mid.kwp * 10) / 10)); off.set('ertrag', String(Math.round(sol.mid.prod))); }

  const zeilen = (): [string, string][] => {
    const z: [string, string][] = [['Gewählt', [...teile].map((t) => TEIL_NAME[t]).join(', ')], ...(mitAbzug ? [[rechLabel, chfR(rechLow, rechHigh)] as [string, string]] : []), [sol ? ((sol.flags.business || neubau) ? 'Investition (Solar nach Förderung)' : 'Investition (Solar nach Förderung und Steuern)') : 'Investition', chfR(invLow, invHigh)], [nurLade ? 'Ersparnis gegenüber Benzin' : 'Ersparnis pro Jahr', sparTot > 0 ? chf(sparTot) + (sparText ? ` (${sparText})` : '') : 'keine'], ...(sol ? [[amortLabel, amortTxt] as [string, string]] : [])];
    if (teile.has('solar') || teile.has('wp')) z.push(['Bau', neubau ? 'Neubau' + (hit ? '' : ', Standort offen') : 'Bestehendes Gebäude']);
    if (teile.has('solar') || teile.has('wp')) z.push(typ === 'efh' ? ['Personen', String(personen)] : ['Gebäude', a1('gebaeude')], ['Stromverbrauch heute', `${zahl(grund)} kWh pro Jahr`]);
    if (sol && (sum || neubau)) z.push(['Solaranlage', `${sol.kwp.low === sol.kwp.high ? num(sol.kwp.high, 'de', 1) : `${num(sol.kwp.low, 'de', 1)}–${num(sol.kwp.high, 'de', 1)}`} kWp${groesse === 'need' ? ' (auf Verbrauch ausgelegt)' : ''}, ${zahl(Math.round(sol.mid.prod / 100) * 100)} kWh/Jahr`], [(sol.flags.business || neubau) ? 'Solar netto, nach Förderung' : 'Solar netto, nach Förderung und Steuern', chfSpan(sol.net, 'de')], ['Batteriespeicher', a1('speicher', 'keine Angabe')]);
    if (wp) z.push(...(neubau ? [['Wärmeverteilung', `${ANNAHMEN.neubau.verteilung} (Annahme Neubau)`] as [string, string]] : [['Heizung heute', a1('heizung', 'keine Angabe')], ['Wärmeverteilung', a1('verteilung', 'keine Angabe')], ['Erneuert', (ant.renoviert || []).join(', ') || 'keine Angabe']] as [string, string][]), ['Beheizte Fläche', `${zahl(flaecheIn)} m²`], ['Wärmepumpe', `${zahl(wp.kw, 1)} kW, Luft/Wasser ${chfR(...wp.luft)}`]);
    if (lade) z.push(['Ladestationen', `${a1('anzahl', '1')}, ${chfR(...lade.preis)}`], ['Fahrleistung', a1('km', 'keine Angabe')], ['Distanz Verteiler', a1('distanz', 'keine Angabe')]);
    return z;
  };
  useMeldung(fertig && (!!hit || neubau) && (!teile.has('solar') || roofState !== 'loading'), () => (hit || neubau) && ({ tool: 'energierechner', adresse: hit?.label ?? 'Neubau, Standort offen', egid: neubau ? undefined : hit?.egid, leistungen: [...teile].map((t) => TEIL_NAME[t]), items: zeilen() }));

  // Förderung Neubau (geprüft 30.12.2026): Pronovo-Einmalvergütung gilt auch für Neubauten; die Kantone fördern Wärmepumpen
  // über das Gebäudeprogramm nur als Ersatz einer Öl-, Gas- oder Elektroheizung (z. B. Aargau, Luzern: Neubau nicht förderberechtigt).
  const wpFoerderNeubau = 'Neubau: Die Kantone fördern Wärmepumpen in der Regel nur als Ersatz einer Öl-, Gas- oder Elektroheizung. Für Neubauten rechnen wir darum ohne Förderung; ob Ihre Gemeinde etwas beiträgt, prüfen wir.';
  const neubauText = `Neubau: Die Anlage ist auf Ihren Verbrauch ausgelegt. Den Platz auf dem Dach planen wir mit Ihren Bauplänen. ${region ? `Ertrag wie die Süddächer in der Umgebung (${zahl(region.n)} Dachflächen, sonnendach.ch)` : `Ohne Standort rechnen wir mit ${zahl(ASSUMPTIONS.yieldDefault)} kWh pro kWp (Median unserer Offerten)`}. Kein Steuerabzug, weil die Anlage zum Neubau gehört. Viele Kantone verlangen bei Neubauten eine eigene Stromerzeugung von mindestens 10 W pro m² Energiebezugsfläche (MuKEn 2014).`;
  const bericht = (): ReportData => {
    const adr = formatAddress(hit?.label);
    const blocks: ReportBlock[] = [
      { type: 'cover', eyebrow: 'Erste Einschätzung · ' + [...teile].map((t) => TEIL_NAME[t]).join(', '), title: (() => { const was = teile.size === 1 ? { solar: 'Ihre Solaranlage', wp: 'Ihre Wärmepumpe', lade: 'Ihre Ladestation' }[[...teile][0] as Teil] : 'Ihre Energie'; return neubau ? (adr ? `${was} für den Neubau in ${adr}` : `${was} für Ihren Neubau`) : adr ? `${was} für ${adr}` : `${was}: Einschätzung nach Ihren Angaben`; })(), meta: ['Energierechner Halora', ...(neubau ? ['Neubau'] : []), 'Richtwerte inklusive Montage'] },
      sol && gross ? { type: 'highlight', label: 'Solaranlage', value: grossText('de').title, sub: grossText('de').text, aside: teile.size > 1 ? [{ label: 'Investition ohne Solaranlage', value: chfR(invLow, invHigh) }] : [] }
      : sol ? { type: 'highlight', label: amortLabel, value: amortTxt.replace('Jahren', 'Jahre'), sub: sol ? `${paybackText(sol.payback, 'de').mid}; Spanne ${paybackText(sol.payback, 'de').short} Jahre (Strompreis tief bis hoch)` : '', aside: [
        { label: rechLabel, value: chfR(rechLow, rechHigh) },
        { label: teile.size > 1 ? `Investition gesamt, Solar ${nettoLabel}` : `Investition ${nettoLabel}`, value: chfR(invLow, invHigh) },
        { label: teile.size > 1 ? 'Ersparnis pro Jahr, alles zusammen' : 'Ersparnis pro Jahr', value: sparTot > 0 ? chf(sparTot) : 'keine', ...(sparText ? { sub: sparText } : {}) },
        ...(teile.size > 1 && zusatz > 0 ? [{ label: 'Eigenverbrauch Solarstrom', value: `rund ${zahl(Math.round(sol.mid.selfShare * 100))} %` }] : []),
      ] } : { type: 'highlight', label: 'Investition', value: chfR(invLow, invHigh), sub: wp ? 'Förderbeiträge von Kanton und Gemeinde noch nicht abgezogen' : 'Richtwert inklusive Montage', aside: [
        { label: nurLade ? 'Ersparnis gegenüber Benzin' : 'Ersparnis pro Jahr', value: sparTot > 0 ? chf(sparTot) : 'keine' },
        ...(wp && wp.heute > 0 ? [{ label: `Heizkosten heute (${a1('heizung', 'Öl')})`, value: `${chf(wp.heute)} pro Jahr` }] : []),
      ] },
    ];
    if (ind) blocks.push({ type: 'notice', title: ind.title, items: [ind.text], tone: 'warn' });
    let solarTeil: ReportData | null = null;
    const mz = (n: number) => `${num(n, 'de')} ${n === 1 ? 'Modul' : 'Module'}`;
    if (sol && neubau) {
      solarTeil = buildSolarReport({
        lang: 'de', tool: 'solarrechner', range: sol, offerUrl: `/offerte/?${off}`, address: hit?.label, canton: hit?.canton,
        assumptions: solarAssumptions({ lang: 'de', price: sol.mid.price, business: sol.flags.business, feedIn: SOLAR.feedIn, priceEdited: false, feedInEdited: false, yieldPerKwp: yNeu, yieldSource: region ? 'region' : 'default', roof: false, kwp: sol.kwp.high, battery, existingBuilding: false, hp: !!wp, ev: !!lade, periode } as any),
        notices: [neubauText, ...solarNotices('de', false, yNeu).filter((t) => !t.startsWith('Ohne Dachdaten'))],
        consumption: grund + zusatz, battery,
      });
      blocks.push({ type: 'heading', text: 'Solaranlage', sub: `${mz(Math.round(sol.kwp.high / KWP_PER_MODULE))}, ${num(sol.kwp.high, 'de', 1)} kWp, auf Ihren Verbrauch ausgelegt` }, ...solarTeil.blocks.filter((b) => b.type !== 'cover' && b.type !== 'highlight'));
    }
    if (sol && sum && roof && !neubau) {
      // Prüfung 30.12.2026 (A01): Annahmen und Hinweise mit der geplanten Anlage, nicht mit dem ganzen Dach
      const planY = sol.mid.yieldPerKwp;
      solarTeil = buildSolarReport({
        lang: 'de', tool: 'solarrechner', range: sol, offerUrl: `/offerte/?${off}`, address: hit?.label, canton: hit?.canton,
        assumptions: solarAssumptions({ lang: 'de', price: sol ? sol.mid.price : SOLAR.price, business: sol?.flags.business, feedIn: SOLAR.feedIn, priceEdited: false, feedInEdited: false, yieldPerKwp: planY, yieldSource: 'roof', roof: true, kwp: sol.kwp.high, battery, existingBuilding: true, hp: !!wp, ev: !!lade, periode } as any),
        notices: solarNotices('de', true, planY),
        roof: roofImageFromAnalysis(roof.faces, sel, scan.mask?.uncertain ? [] : sum.moduleRects, sum.imageShift, groesse === 'need' ? sol.kwp.high / KWP_PER_MODULE : undefined, sum.moduleGroups),
        roofText: (scan.mask?.uncertain ? 'Grobe Schätzung (Lage auf dem Luftbild nicht eindeutig): ' : '') + (groesse === 'need' ? `${mz(Math.round(sol.kwp.high / KWP_PER_MODULE))} · ${num(sol.kwp.high, 'de', 1)} kWp, auf Ihren Verbrauch ausgelegt · Platz auf dem Dach für bis zu ${mz(sum.modules)}` : `${num(sum.modulesLow, 'de')}–${num(sum.modules, 'de')} Module · ${num(sum.kwpLow, 'de', 1)}–${num(sum.kwp, 'de', 1)} kWp`),
        consumption: grund + zusatz, battery,
        bestandText: roof.bestand ? `Laut Bundesregister ist an dieser Adresse schon eine Solaranlage mit ${num(roof.bestand.kw, 'de', 1)} kW in Betrieb${roof.bestand.seit ? ` (seit ${roof.bestand.seit})` : ''}. Die Berechnung zeigt eine zusätzliche Anlage auf den gewählten Flächen. Ob dafür Platz ist und was die bestehende Anlage an Ihrem Verbrauch schon deckt, klären wir vor Ort.` : undefined,
      });
      const dachTitel = solarTeil.blocks.findIndex((b) => b.type === 'heading');
      blocks.push({ type: 'heading', text: 'Solaranlage', sub: groesse === 'need' ? `${mz(Math.round(sol.kwp.high / KWP_PER_MODULE))}, ${num(sol.kwp.high, 'de', 1)} kWp, auf Ihren Verbrauch ausgelegt` : `${mz(sum.modules)}, ${num(sum.kwp, 'de', 1)} kWp, ganze gewählte Dachfläche` }, ...solarTeil.blocks.filter((b, i) => b.type !== 'cover' && b.type !== 'highlight' && i !== dachTitel));
      const fl = roof.faces.filter((f) => f.ownBuilding && f.flaeche >= 4).sort((a, b) => b.kwh - a.kwh);
      if (fl.length) blocks.push({ type: 'table', caption: 'Ihre Dachflächen (Daten des Bundes)', head: ['Dachfläche', 'Eignung', 'Fläche', 'Neigung', 'Ausrichtung', groesse === 'need' ? 'Platz für' : 'Belegt'], rows: fl.map((f) => ({
        cells: [f.flat ? 'Flachdach' : orientationLabel(f.ausrichtung, 'de'), ['', 'gering', 'mittel', 'gut', 'sehr gut', 'hervorragend'][f.klasse] || '–', `${zahl(Math.round(f.flaeche))} m²`, f.flat ? 'flach' : `${Math.round(f.neigung)}°`, f.flat ? '–' : `${Math.round(f.ausrichtung)}°`, (sum.perFace.get(f.id)?.modules ?? 0) > 0 ? `${zahl(sum.perFace.get(f.id)!.kwp, 1)} kWp` : sel.has(f.id) ? 'kein Platz' : 'nicht gewählt'],
        highlight: (sum.perFace.get(f.id)?.modules ?? 0) > 0,
      })), note: 'Ausrichtung: 0° = Süd, −90° = Ost, 90° = West.' });
    }
    if (wp) {
      blocks.push({ type: 'photo', key: 'waermepumpe', title: 'Wärmepumpe', sub: `${zahl(flaecheIn)} m² beheizte Fläche · ${neubau ? 'Neubau' : `heute ${a1('heizung', 'Öl')}`}` });
      blocks.push({ type: 'table', head: ['', 'Richtwert'], rows: [
        { cells: ['Heizleistung', `${zahl(wp.kw, 1)} kW`] },
        { cells: ['Luft/Wasser-Wärmepumpe', chfR(...wp.luft)], highlight: true },
        { cells: ['Erdsonden-Wärmepumpe', chfR(...wp.sonde)] },
        ...(wp.heute > 0 ? [{ cells: [`Heizkosten heute (${a1('heizung', 'Öl')})`, `${chf(wp.heute)} pro Jahr`] }] : []),
        { cells: ['Stromkosten Wärmepumpe', `${chf(wp.kostenL)} pro Jahr`] },
        ...(wp.heute > 0 ? [{ cells: ['Ersparnis pro Jahr', wp.spar > 0 ? chf(wp.spar) : 'keine'], highlight: true }] : []),
        ...(wp.ersatz && wp.mehr ? [
          { cells: [`Vergleich: neue ${a1('heizung', 'Öl')}heizung`, chfR(...wp.ersatz)] },
          { cells: ['Mehrkosten Wärmepumpe', chfR(...wp.mehr)] },
          { cells: ['Mehrkosten sind bezahlt nach', wp.mehrJahre !== null && wp.mehrJahre <= 25 ? `etwa ${Math.round(wp.mehrJahre)} Jahren` : 'mehr als 25 Jahren'], highlight: true },
        ] : []),
      ], note: neubau ? wpFoerderNeubau : 'Förderbeiträge von Kanton und Gemeinde klären wir für Ihre Adresse.' });
    }
    if (lade) {
      blocks.push({ type: 'photo', key: 'ladestation', title: 'Ladestation', sub: lade.n === 1 ? 'Eine Ladestation mit 11 kW' : `${a1('anzahl')} Ladestationen mit 11 kW` });
      blocks.push({ type: 'table', head: ['', 'Richtwert'], rows: [
        { cells: [lade.n === 1 ? 'Eine Ladestation' : `${a1('anzahl')} Ladestationen`, chfR(...lade.preis)], highlight: true },
        { cells: ['100 km nachladen mit 11 kW', `${zahl(Math.floor(lade.stunden100))} h ${zahl(Math.round((lade.stunden100 % 1) * 60))} min`] },
        ...(!mfh ? [{ cells: ['Benzin pro Jahr', chf(lade.benzin)] }, { cells: ['Strom pro Jahr', chf(lade.kosten)] }, { cells: ['Ersparnis pro Jahr', chf(lade.benzin - lade.kosten)], highlight: true }] : []),
      ] });
    }
    const ann = [
      ...(sol || wp ? [{ label: typ === 'efh' ? 'Haushaltsstrom' : 'Stromverbrauch heute', value: typ === 'efh' ? `${zahl(grund)} kWh pro Jahr, ${personen} ${personen === 1 ? 'Person' : 'Personen'}` : `${zahl(grund)} kWh pro Jahr laut Ihrer Angabe (${a1('gebaeude')})` }] : []),
      { label: 'Netzstrom', value: `${zahl(STROM * 100, 1)} Rp./kWh`, source: ANNAHMEN.tarife.quelleStrom },
      ...(wp ? [{ label: 'Wärmepumpe', value: `${zahl(Math.round(wp.waerme / 100) * 100)} kWh Wärme pro Jahr, Jahresarbeitszahl ${zahl(wp.jazL, 1)}` }] : []),
      ...(wp && neubau ? [{ label: 'Neubau', value: `Heizwärme ${ANNAHMEN.neubau.heizKwhM2} kWh pro m² und Jahr, Heizleistung ${ANNAHMEN.neubau.heizWm2} W pro m² (Grenzwerte SIA 380/1, Neubauten liegen meist darunter), ${ANNAHMEN.neubau.verteilung}`, source: ANNAHMEN.neubau.quelle }] : []),
      ...(lade ? [{ label: 'Elektroauto', value: '18 kWh pro 100 km; Benziner 7 l pro 100 km zu CHF 1.80' }] : []),
      ...(solarTeil?.assumptions ?? []),
    ];
    return {
      lang: 'de', tool: 'energierechner', title: teile.size === 1 ? `${TEIL_NAME[[...teile][0]]}: Einschätzung` : 'Energie-Einschätzung', address: adr, canton: hit?.canton, blocks, assumptions: ann,
      notices: ['Alles Richtwerte inklusive Montage. Verbindlich ist die Offerte nach der kostenlosen Besichtigung.', ...(solarTeil?.notices ?? [])],
      cta: { label: teile.size > 1 ? 'Offerte für alles anfragen' : 'Offerte anfragen', url: `/offerte/?${off}`, text: 'Ihre Angaben sind im Formular bereits ausgefüllt. Wir antworten innert zwei Arbeitstagen.' },
      kwpBand: solarTeil?.kwpBand,
      annahmen: SOLAR.version,
      // gleiche Zahlen wie im Bericht als eigene Felder fürs CRM
      daten: Object.fromEntries(Object.entries({
        tool: 'energierechner', teile: [...teile].join(','), egid: hit?.egid && !neubau ? String(hit.egid) : undefined, neubau: neubau ? true : undefined, standort: neubau && hit ? hit.label : undefined, ertrag_quelle: sol && neubau ? (region ? 'umgebung' : 'mittelwert') : undefined, haushalt_kwh: grund, personen: typ === 'efh' ? personen : undefined, gebaeude: typ, indikativpreis: ind ? true : undefined,
        ...(sol ? solarDaten(sol) : {}),
        ...(sol && sum ? { module: Math.round(sol.mid.kwp / KWP_PER_MODULE), dachflaeche_m2: Math.round(sum.roofArea), auslegung: groesse, speicher_kwh: battery } : {}),
        ...(wp ? { waermepumpe: 'neu', wp_strom_kwh: Math.round(wp.stromL), wp_waerme_kwh: Math.round(wp.waerme), wp_kw: wp.kw, wohnflaeche_m2: flaecheIn, heizung_heute: neubau ? 'neubau' : a1('heizung', ''), investition_wp_chf_von: wp.luft[0], investition_wp_chf_bis: wp.luft[1] } : {}),
        ...(lade ? { eauto: 'neu', eauto_km: lade.km * lade.autos, eauto_kwh: Math.round(lade.kwh), ladestationen: lade.n } : {}),
      }).filter(([, v]) => v !== undefined && v !== '')) as Record<string, string | number | boolean>,
    };
  };

  // ---------- Bildschirme ----------
  if (!fertig) {
    const q = cur === 'bau' ? BAU : FRAGEN.find((x) => x.k === cur);
    return (
      <div class="er">
        <div class="ow-prog" aria-hidden="true"><i style={{ width: ((step + 1) / total) * 100 + '%' }} /></div>
        <p class="ow-step">Frage {step + 1} von {total - 1}</p>
        <div class="ow-form">
          {cur === 'was' && (
            <fieldset class="ow-p" key="was">
              <legend>Was möchten Sie berechnen?</legend>
              <p class="ow-h">Wählen Sie alles, was Sie interessiert. Wir rechnen es zusammen.</p>
              <div class="ow-tiles">
                {TEILE.map((t) => (
                  <label class="ow-tile"><input type="checkbox" checked={teile.has(t.k)} onChange={() => setTeile((s) => { const n = new Set(s); n.has(t.k) ? n.delete(t.k) : n.add(t.k); return n; })} />
                    <span><img class="ow-img" src={`/img/stock/${t.img}-420.webp`} alt="" width="420" height="315" loading="lazy" decoding="async" /><b>{t.t}</b></span></label>
                ))}
              </div>
              <p class="er-alt">Klimaanlage oder Dach? <a href="/offerte/">Beratung anfragen</a></p>
            </fieldset>
          )}
          {cur === 'adresse' && (
            <fieldset class="ow-p" key="adresse">
              {neubau ? <>
              <legend>Wo entsteht der Neubau?</legend>
              <p class="ow-h">Freiwillig. Adresse, Postleitzahl oder Ort genügt. {teile.has('solar') ? 'Wir rechnen dann mit dem Sonnenertrag der Umgebung.' : 'So kennen wir die Region.'}</p>
              <AddressSearch lang="de" id="er-addr" label="Standort (freiwillig)" orte placeholder="z. B. 5630 Muri AG" onPick={(h: Hit) => waehleAdresse(h)} initial={hit?.label} />
              {!hit && <p class="er-alt"><button type="button" class="ec-skip" onClick={() => { setMsg(''); fn.current?.step('neubau-ohne-standort'); weiter(); }}>Ohne Standort weiter</button></p>}
              </> : <>
              <legend>Wo steht Ihr Haus?</legend>
              <p class="ow-h">{[teile.has('solar') && 'Ihr Dach', teile.has('wp') && 'Baujahr und Grösse'].filter(Boolean).join(' sowie ') || 'Die Gebäudedaten'} laden wir aus den Daten des Bundes.</p>
              <AddressSearch lang="de" id="er-addr" label="Adresse" onPick={(h: Hit) => { setOhneAdr(false); waehleAdresse(h); }} initial={hit?.label} />
              {!teile.has('solar') && !hit && (
                <p class="er-alt"><button type="button" class="ec-skip" onClick={() => { setOhneAdr(true); setMsg(''); fn.current?.step('ohne-adresse'); setStep(step + 1); }}>Ohne Adresse rechnen</button> · Wir fragen dann Fläche und Baujahr kurz nach.</p>
              )}
              </>}
            </fieldset>
          )}
          {q && (
            <fieldset class="ow-p ow-q" key={q.k}>
              {q.teil && <p class="ow-dt">{TEIL_NAME[q.teil]}</p>}
              <legend>{q.k === 'verbrauch' ? (typ === 'betrieb' ? 'Wie viel Strom braucht Ihr Betrieb pro Jahr?' : 'Wie viel Strom braucht das ganze Haus pro Jahr?') : q.f}</legend>
              {q.k === 'verbrauch' && <p class="ow-h">Ohne neue Wärmepumpe und Elektroauto, die rechnen wir separat dazu.</p>}
              {q.h && <p class="ow-h">{q.h}</p>}
              {q.zahl ? (
                <NumField id="er-verbrauch" label="Stromverbrauch pro Jahr" value={verbrauch > 0 ? verbrauch : null} onChange={setVerbrauch} onEmpty={() => setVerbrauch(0)} unit="kWh" min={1} max={5000000} placeholder={typ === 'betrieb' ? 'z. B. 40’000' : 'z. B. 15’000'} hint={typ === 'betrieb' ? 'laut Stromrechnung des Betriebs' : 'alle Wohnungen und Allgemeinstrom zusammen, laut Stromrechnungen'} />
              ) : <div class="ow-tiles txt">
                {q.o.map((o) => (
                  <label class="ow-tile"><input type={q.multi ? 'checkbox' : 'radio'} name={q.k} checked={(ant[q.k] || []).includes(o)} onChange={() => q.multi && setA(q.k, o, true)} onClick={() => !q.multi && setA(q.k, o, false)} /><span><b>{o}</b></span></label>
                ))}
              </div>}
            </fieldset>
          )}
          {msg && <p class="lf-msg err" role="alert">{msg}</p>}
          <div class="ow-nav">
            {step > 0 && <button type="button" class="btn btn-line" data-back onClick={() => setStep(step - 1)}>Zurück</button>}
            <button type="button" class={'btn ' + (q && !q.multi && !q.zahl && !ant[q.k] ? 'btn-line' : 'btn-gold')} onClick={weiter}>{step >= screens.length - 1 ? 'Ergebnis anzeigen' : q && !q.multi && !q.zahl && !ant[q.k] ? 'Überspringen' : 'Weiter'}</button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Ergebnis ----------
  const pt = sol ? paybackText(sol.payback, 'de') : null;

  // Solar-Werte im Ergebnis (bestehendes Gebäude mit Dach und Neubau ohne Dach)
  const solBox = () => sol && pt && (
                <>
                {!neubau && <div class="er-in"><Seg name="er-groesse" label="Anlagengrösse" value={groesse} options={[['roof', 'Gewählte Dachfläche'], ['need', 'Auf Verbrauch ausgelegt']]} onChange={setGroesse} /></div>}
                <div class="er-in"><Seg name="er-periode" label="Wann geht die Anlage etwa in Betrieb?" value={periode} options={[['offen', 'Weiss noch nicht'], ['bis', 'Bis 31.3.2027'], ['ab', 'Ab 1.4.2027']]} onChange={setPeriode} /></div>
                {!neubau && sum && groesse === 'roof' && sum.kwp > 2 * bedarfKwp && <p class="tl-hint">Das gewählte Dach ist deutlich grösser als Ihr Bedarf ({num(bedarfKwp, 'de', 1)} kWp). Tipp: «Auf Verbrauch ausgelegt» vergleichen oder Flächen abwählen.</p>}
                <dl class="er-kv">
                  <div><dt>Anlage</dt><dd>{groesse === 'need' || !sum ? `${sol.kwp.low === sol.kwp.high ? num(sol.kwp.high, 'de', 1) : `${num(sol.kwp.low, 'de', 1)}–${num(sol.kwp.high, 'de', 1)}`} kWp, auf Ihren Verbrauch ausgelegt` : `${num(sum.kwpLow, 'de', 1)}–${num(sum.kwp, 'de', 1)} kWp · ${num(sum.modulesLow, 'de')}–${num(sum.modules, 'de')} Module`}</dd></div>
                  <div><dt>Strom pro Jahr</dt><dd>{zahl(Math.round(sol.mid.prod / 100) * 100)} kWh</dd></div>
                  {gross ? <div><dt>Preis</dt><dd><b>{grossText('de').title}</b><small class="er-kv__sub">{grossText('de').text}</small></dd></div> : <>
                  <div><dt>Kosten</dt><dd>{chfSpan(sol.invest, 'de')}</dd></div>
                  <div><dt>Förderung Bund</dt><dd>{subsidyText(sol, 'de').value}<small class="er-kv__sub">{subsidyText(sol, 'de').sub}</small></dd></div>
                  {sol.tax.high > 0 && <div><dt>Steuerersparnis (geschätzt)</dt><dd>− {chfSpan(sol.tax, 'de')}</dd></div>}
                  <div><dt>Netto</dt><dd><b>{chfSpan(sol.net, 'de')}</b></dd></div>
                  {battery > 0 && <div><dt>Batteriespeicher</dt><dd>10 kWh, eingerechnet</dd></div>}
                  <div><dt>Ersparnis im ersten Jahr</dt><dd><b>{chf(sol.year1.mid)}</b></dd></div>
                  <div><dt>Amortisation</dt><dd>{pt.short} Jahre</dd></div>
                  </>}
                </dl>
                {ind && <p class="hs-msg"><strong>{ind.title}.</strong> {ind.text}</p>}
                {(sol.flags.business || sol.mid.kwp >= SOLAR.businessKwp) && (() => {
                  // wie im Solarrechner: Betriebe und grosse Anlagen können Kauf oder Contracting prüfen lassen
                  const u = (w: 'kauf' | 'contracting') => { const o = new URLSearchParams(off); o.set('quelle', `energierechner-${sol.flags.business ? 'gewerbe' : 'gross'}-${w}`); o.set('anliegen', w); return `/offerte/?${o}`; };
                  return (
                    <div class="sc-biz">
                      <p class="tl-label">{sol.flags.business ? 'Für Ihren Betrieb' : 'Für grosse Anlagen'}</p>
                      <p>Wir prüfen beide Wege und rechnen sie für Sie durch.</p>
                      <div class="sc-biz__row">
                        <a class="btn" href={u('kauf')}><b>Kauf prüfen</b><small>Anlage gehört Ihnen, Förderung und Ertrag ebenfalls</small></a>
                        <a class="btn btn--ghost" href={u('contracting')}><b>Contracting prüfen</b><small>ohne Investition, Sie kaufen den Solarstrom günstig vom Dach</small></a>
                      </div>
                    </div>
                  );
                })()}
                </>
  );

  return (
    <div class="er er-res">
      <div class="wpr-card er-sum">
        <p class="wpr-k">{neubau ? `Neubau${hit ? ', ' + hit.label : ''}` : hit?.label} · {[...teile].map((t) => TEIL_NAME[t]).join(', ')}</p>
        <dl class="wpr-big">
          <div><dt>{mitAbzug ? rechLabel : 'Investition'}</dt><dd><b>{chfR(rechLow, rechHigh)}</b>{mitAbzug && <span class="er-big__sub">{teile.size > 1 ? (sol && (sol.flags.business || neubau) ? 'Mit Förderung der Solaranlage' : 'Mit Förderung und Steuerabzug der Solaranlage') : (sol && (sol.flags.business || neubau) ? 'Nach Förderung' : 'Nach Förderung und Steuern')}: {chfR(invLow, invHigh)}</span>}</dd></div>
          <div><dt>{nurLade ? 'Ersparnis gegenüber Benzin' : teile.size > 1 ? 'Ersparnis pro Jahr, alles zusammen' : 'Ersparnis pro Jahr'}</dt><dd><b>{sparTot > 0 ? chf(sparTot) : 'keine'}</b>{sparText && <span class="er-big__sub">{sparText}</span>}</dd></div>
          {sol && gross ? <div><dt>Solaranlage</dt><dd><b>Grossprojekt</b> prüfen wir persönlich</dd></div>
            : sol ? <div><dt>{amortLabel}</dt><dd><b>{amort !== null ? `ca. ${zahl(Math.round(amort))}` : `über ${ASSUMPTIONS.lifetime}`}</b> Jahren</dd></div>
            : wp && neubau ? <div><dt>Förderung</dt><dd><b>meist keine</b> für Neubauten</dd></div>
            : wp ? <div><dt>Förderung</dt><dd><b>klären wir</b> für Ihre Adresse</dd></div>
            : lade ? <div><dt>Strom fürs Auto</dt><dd><b>{chf(lade.kosten)}</b> pro Jahr</dd></div> : null}
        </dl>
        {teile.size > 1 && sol && zusatz > 0 && (
          <p class="er-zus">{wp && lade && !mfh ? 'Wärmepumpe und Elektroauto brauchen' : wp ? 'Die Wärmepumpe braucht' : 'Das Elektroauto braucht'} rund {zahl(Math.round(zusatz / 100) * 100)} kWh Strom pro Jahr. Ein grosser Teil davon kommt direkt vom eigenen Dach: Ihr Eigenverbrauch steigt auf rund {zahl(Math.round(sol.mid.selfShare * 100))} %.</p>
        )}
        <div class="wpr-cta"><a class="btn btn-gold" href={`/offerte/?${off}`}>{teile.size > 1 ? 'Offerte für alles anfragen' : 'Offerte anfragen'}</a><ReportButton lang="de" build={bericht} label="PDF erstellen" className="btn btn-line er-pdf" /><button type="button" class="wpr-neu" onClick={() => { setFertig(false); setStep(0); }}>Angaben ändern</button></div>
        <div class="er-mail"><MailForm lang="de" id="er-mail" build={bericht} /></div>
      </div>

      {teile.has('solar') && (
        <section class="wpr-card er-teil">
          <h2>Solaranlage</h2>
          {neubau && sol && <div class="er-sol"><p class="hs-msg">{neubauText}</p>{solBox()}</div>}
          {neubau && !sol && <p class="hs-msg">Bitte geben Sie den Stromverbrauch an, dann rechnen wir die Solaranlage für den Neubau.</p>}
          {roofState === 'loading' && <p class="hs-msg"><span class="tl-spin" />Ihr Dach wird geladen …</p>}
          {roofState === 'none' && <p class="hs-msg">Für diese Adresse haben wir keine Dachdaten. Wir rechnen die Solaranlage bei der Beratung.</p>}
          {roof?.bestand && roofState === 'ok' && <BestandBox lang="de" kw={num(roof.bestand.kw, 'de', 1)} kwNum={roof.bestand.kw} seit={roof.bestand.seit} adresse={hit?.label} egid={hit?.egid} quelle="energierechner" />}
          {roof && roofState === 'ok' && !roof.bestand && (
            <div class="er-sol">
              <div class="hs-map"><RoofMap lang="de" faces={roof.faces} selected={sel} onToggle={(id) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; })} modules={sum ? (groesse === 'need' && sol ? planModules(sum.moduleRects, sum.moduleGroups, sol.kwp.high / KWP_PER_MODULE) : sum.moduleRects) : []} scan={scan} blocked={scan.mask?.blocked} perFace={sum?.perFace} /></div>
              <RoofFaces faces={roof.faces} selected={sel} opts={{ blocked: scan.mask?.blocked }} perFace={sum?.perFace} grob={!!scan.mask?.uncertain} onToggle={(id) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; })} />
              {sol && sum && pt && solBox()}
            </div>
          )}
        </section>
      )}

      {teile.has('wp') && (
        <section class="wpr-card er-teil">
          <h2>Wärmepumpe</h2>
          <div class="er-in"><NumField id="er-fl" label={geb?.flaeche ? 'Beheizte Fläche (aus dem Gebäuderegister)' : 'Beheizte Fläche'} value={flaecheIn} onChange={setFlaecheIn} unit="m²" min={30} max={5000} /></div>
          {wp ? (
            <dl class="er-kv">
              <div><dt>Heizleistung</dt><dd>{zahl(wp.kw, wp.kw % 1 ? 1 : 0)} kW</dd></div>
              <div><dt>Luft/Wasser-Wärmepumpe{(() => { const z = [a1('heizung', 'Öl') === 'Öl' && !neubau && 'inkl. Rückbau Ölheizung und Tank', wp.kw > 10 && `für ${zahl(wp.kw, wp.kw % 1 ? 1 : 0)} kW Heizleistung`].filter(Boolean); return z.length ? <span class="er-kv__sub">{z.join(', ')}</span> : null; })()}</dt><dd>{chfR(...wp.luft)}</dd></div>
              <div><dt>Erdsonden-Wärmepumpe{(() => { const z = [a1('heizung', 'Öl') === 'Öl' && !neubau && 'inkl. Rückbau Ölheizung und Tank', wp.kw > 10 && `für ${zahl(wp.kw, wp.kw % 1 ? 1 : 0)} kW Heizleistung`].filter(Boolean); return z.length ? <span class="er-kv__sub">{z.join(', ')}</span> : null; })()}</dt><dd>{chfR(...wp.sonde)}</dd></div>
              {wp.heute > 0 && <div><dt>Heizkosten heute ({a1('heizung', 'Öl')})</dt><dd>{chf(wp.heute)} pro Jahr</dd></div>}
              <div><dt>Stromkosten Wärmepumpe</dt><dd>{chf(wp.kostenL)} pro Jahr{sol ? ', mit Sonnenstrom weniger' : ''}</dd></div>
              {wp.heute > 0 && <div><dt>Ersparnis pro Jahr</dt><dd><b>{wp.spar > 0 ? chf(wp.spar) : 'keine'}</b></dd></div>}
              {wp.ersatz && wp.mehr && <>
                <div><dt>Vergleich: neue {a1('heizung', 'Öl')}heizung<span class="er-kv__sub">die alte Heizung muss so oder so ersetzt werden</span></dt><dd>{chfR(...wp.ersatz)}</dd></div>
                <div><dt>Mehrkosten Wärmepumpe</dt><dd>{chfR(...wp.mehr)}</dd></div>
                <div><dt>Mehrkosten sind bezahlt nach</dt><dd><b>{wp.mehrJahre !== null && wp.mehrJahre <= 25 ? `etwa ${Math.round(wp.mehrJahre)} Jahren` : 'mehr als 25 Jahren'}</b></dd></div>
              </>}
            </dl>
          ) : <p class="hs-msg">Bitte geben Sie die beheizte Fläche ein.</p>}
          <p class="wpr-note">{wp && wp.kw > 20 ? 'Bei grösseren Gebäuden ist die Schätzung grober. ' : ''}{neubau ? wpFoerderNeubau : 'Förderbeiträge von Kanton und Gemeinde klären wir für Ihre Adresse.'}</p>
        </section>
      )}

      {lade && (
        <section class="wpr-card er-teil">
          <h2>Ladestation</h2>
          <dl class="er-kv">
            <div><dt>{lade.n === 1 ? 'Eine Ladestation' : `${a1('anzahl')} Ladestationen`}{mfh ? ' im Mehrfamilienhaus' : ''}</dt><dd>{chfR(...lade.preis)}</dd></div>
            <div><dt>100 km nachladen</dt><dd>{zahl(Math.floor(lade.stunden100))} h {zahl(Math.round((lade.stunden100 % 1) * 60))} min mit 11 kW</dd></div>
            {!mfh && <div><dt>Benzin pro Jahr</dt><dd>{chf(lade.benzin)}</dd></div>}
            {!mfh && <div><dt>Strom pro Jahr</dt><dd>{chf(lade.kosten)}{sol ? ', mit Sonnenstrom weniger' : ''}</dd></div>}
            {!mfh && <div><dt>Ersparnis gegenüber Benzin</dt><dd><b>{chf(lade.benzin - lade.kosten)}</b></dd></div>}
          </dl>
          {mfh && <p class="wpr-note">Mit Lastmanagement, damit der Hausanschluss nicht überlastet wird, und Abrechnung pro Parkplatz.</p>}
        </section>
      )}

      <details class="wpr-ann er-ann"><summary>So rechnen wir</summary><ul>
        <li>{typ === 'efh' ? <>Haushaltsstrom {zahl(grund)} kWh pro Jahr für {personen} {personen === 1 ? 'Person' : 'Personen'}.</> : <>Stromverbrauch heute {zahl(grund)} kWh pro Jahr laut Ihrer Angabe ({a1('gebaeude')}){typ === 'betrieb' && sol ? `, Strompreis für Betriebe ${zahl(sol.mid.price * 100, 1)} Rp./kWh ohne MWST (ElCom)` : ''}.</>}{wp && typ === 'mfh' ? ` Warmwasser für ${wwPersonen} Personen (Wohnungen × 2,2).` : ''}{typ === 'betrieb' && !wp && !lade ? '' : ` Netzstrom${typ === 'betrieb' ? ' für Wärmepumpe und Auto' : ''} ${zahl(STROM * 100, 1)} Rp./kWh (ElCom-Median 2027).`}</li>
        {sol && <li>Solaranlage über {ASSUMPTIONS.lifetime} Jahre, {neubau ? (region ? `Neubau mit dem Ertrag der Süddächer in der Umgebung (${zahl(yNeu)} kWh pro kWp, sonnendach.ch), kein Steuerabzug` : `Neubau mit ${zahl(yNeu)} kWh pro kWp (Median unserer Offerten), kein Steuerabzug`) : 'Dachdaten von sonnendach.ch'}. Wärmepumpe und Auto erhöhen den Eigenverbrauch; ihr Sonnenstromanteil steckt in der Ersparnis der Solaranlage.</li>}
        {wp && <li>Wärmepumpe: {zahl(Math.round(wp.waerme / 100) * 100)} kWh Wärme pro Jahr, Jahresarbeitszahl {zahl(wp.jazL, 1)}. Gesamtinvestition mit Luft/Wasser-Wärmepumpe.{neubau ? ` Neubau: ${ANNAHMEN.neubau.heizKwhM2} kWh Heizwärme und ${ANNAHMEN.neubau.heizWm2} W Heizleistung pro m² (Grenzwerte SIA 380/1, Neubauten liegen meist darunter), ${ANNAHMEN.neubau.verteilung}, kein Rückbau einer alten Heizung.` : ''}</li>}
        {lade && <li>Elektroauto 18 kWh pro 100 km, Benziner 7 l pro 100 km zu CHF 1.80.</li>}
        <li>Alles Richtwerte inklusive Montage. Verbindlich ist die Offerte nach der Besichtigung.</li>
      </ul></details>
      <p class="er-fein">Wir speichern diese Berechnung ohne Name und Kontaktdaten. <a href="/datenschutz/">Datenschutz</a></p>
    </div>
  );
}
