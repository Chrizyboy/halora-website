import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import 'leaflet/dist/leaflet.css';
import { KLASSE_COLORS, orientationLabel, type RoofFace } from '../../../lib/roof';
import { maskRects, type RoofScan } from '../../../lib/roofImage';
import { faceZahlen, type FaceStat, type LayoutOpts } from '../../../lib/roofLayout';
import { vorbehaltText } from '../../../lib/solarScenarios';

// Luftbild des Dachs (swisstopo SWISSIMAGE) mit allen Dachflächen nach Eignung eingefärbt.
// Antippen wählt eine Fläche an oder ab – wie auf "Karten der Schweiz", aber mit Auswahl.

type Lang = 'de' | 'fr';
const L10N = {
  de: {
    classes: ['', 'gering', 'mittel', 'gut', 'sehr gut', 'hervorragend'],
    flat: 'Flachdach', pitched: 'Schrägdach', modules: 'Modulfeld', none: 'zu klein für Module',
    tilt: 'Neigung',
    yield: 'Ertrag',
    select: 'Antippen zum Auswählen',
    deselect: 'Antippen zum Abwählen', module1: 'Modul', modulesN: 'Module',
    hint: 'Klicken Sie direkt aufs Dach: Fläche an- oder abwählen.',
    chip: 'Dachfläche antippen = an / aus',
    hideModules: 'Module ausblenden', showModules: 'Module einblenden',
    legend: 'Eignung laut Bund',
    selected: 'ausgewählt',
    attribution: '© swisstopo · Solardaten BFE (sonnendach.ch)',
    obstacle: 'Hindernis erkannt',
    terrace: 'Terrasse/Attika, frei gelassen',
    canopy: 'Vordach, frei gelassen',
    excluded: { terrace: 'Terrasse, frei gelassen', lower: 'tiefere Dachebene/Terrasse, frei gelassen', small: 'Kleinfläche/Attika, frei gelassen', narrow: 'schmaler Streifen (Attika), frei gelassen', canopy: 'Vordach, frei gelassen' },
    useAnyway: 'Antippen = trotzdem belegen', possible: 'möglich:',
    scanning: 'Luftbild wird auf Hindernisse geprüft …',
    scanOk: (m2: string) => `Luftbild geprüft: ${m2} m² erkannte Hindernisse wie Kamine und Dachfenster sind mit 20 cm Abstand ausgespart.`,
    scanNone: 'Auf dem Luftbild haben wir keine Hindernisse sicher erkannt.',
    scanMany: 'Auf Ihrem Dach stehen viele Aufbauten. Wir prüfen persönlich, wie viel Fläche nutzbar ist.',
    unsure: 'Lage nicht eindeutig: Wo das Dach auf dem Luftbild genau liegt, können wir hier nicht sicher bestimmen. Darum zeichnen wir keine Module und ziehen keine Hindernisse aus dem Luftbild ab. Die Zahlen rechnen wir aus den Dachdaten des Bundes, die Belegung prüfen wir vor Ort.',
    scanFail: 'Das Luftbild konnte nicht ausgewertet werden. Hindernisse sind deshalb nur pauschal berücksichtigt (20 % Reserve in der unteren Bandbreite).',
  },
  fr: {
    classes: ['', 'faible', 'moyenne', 'bonne', 'très bonne', 'excellente'],
    flat: 'toit plat', pitched: 'toit en pente', modules: 'champ de modules', none: 'trop petit pour des modules',
    tilt: 'inclinaison',
    yield: 'production',
    select: 'Touchez pour sélectionner',
    deselect: 'Touchez pour retirer', module1: 'module', modulesN: 'modules',
    hint: 'Cliquez directement sur le toit : ajouter ou retirer un pan.',
    chip: 'Toucher un pan = oui / non',
    legend: 'Aptitude selon la Confédération',
    selected: 'sélectionné',
    attribution: '© swisstopo · Données solaires OFEN (toitsolaire.ch)',
    obstacle: 'obstacle détecté',
    hideModules: 'Masquer les modules', showModules: 'Afficher les modules',
    terrace: 'terrasse/acrotère – sans modules',
    canopy: 'Avant-toit – laissé libre',
    excluded: { terrace: 'terrasse, laissée libre', lower: 'niveau inférieur/terrasse, laissé libre', small: 'petite surface/acrotère, laissée libre', narrow: 'bande étroite (acrotère), laissée libre', canopy: 'avant-toit, laissé libre' },
    useAnyway: 'Toucher = l’équiper quand même', possible: 'possible :',
    scanning: 'Analyse de l’image aérienne (obstacles) …',
    scanOk: (m2: string) => `Image aérienne analysée : ${m2} m² d’obstacles reconnus (cheminées, fenêtres de toit) évités avec une marge de 20 cm.`,
    scanMany: 'Votre toit comporte de nombreuses superstructures. Nous vérifions personnellement la surface utilisable.',
    unsure: 'Position incertaine : nous ne pouvons pas déterminer avec certitude où se trouve le toit sur l’image aérienne. Nous ne dessinons donc pas de modules et ne déduisons pas d’obstacles de l’image. Les chiffres sont calculés à partir des données fédérales, la disposition est vérifiée sur place.',
    scanNone: 'Image aérienne analysée : aucun obstacle reconnu avec certitude.',
    scanFail: 'L’image aérienne n’a pas pu être analysée. Les obstacles ne sont donc pris en compte que de manière forfaitaire (réserve de 20 % dans la fourchette basse).',
  },
};

export default function RoofMap({ lang, faces, selected, onToggle, modules = [], scan, vorbehalt = true, blocked, perFace }: {
  lang: Lang; faces: RoofFace[]; selected: Set<string>; onToggle: (id: string) => void; modules?: [number, number][][]; scan?: RoofScan; vorbehalt?: boolean;
  // dieselben Zahlen wie die Liste (gewählt: Module der Karte; sonst einzeln belegt mit Luftbild-Hindernissen). Prüfung 30.12.2026, Winterthur
  blocked?: LayoutOpts['blocked']; perFace?: Map<string, FaceStat>;
}) {
  const moduleLayer = useRef<any>(null);
  const blockedLayer = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [ohneModule, setOhneModule] = useState(false); // Schalter «Module ausblenden»: Dach und Hindernisse ohne Belegung ansehen
  const leaflet = useRef<any>(null);
  const t = L10N[lang];
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layers = useRef<Map<string, any>>(new Map());
  const toggleRef = useRef(onToggle);
  toggleRef.current = onToggle;

  const fmt = (n: number) => Math.round(n).toLocaleString(lang === 'de' ? 'de-CH' : 'fr-CH').replace(/[’'  ]/g, lang === 'de' ? '’' : ' ');
  const stats = useMemo(() => faceZahlen(faces, selected, { blocked }, perFace), [faces, selected, blocked, perFace]);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const tip = (f: RoofFace, on: boolean) => tipWith(f, on, statsRef.current?.get(f.id));
  // gleiche Rundung und Schreibweise wie die Liste (RoofFaces)
  const zahl = (s: { modules: number; kwp: number; kwh: number }) => `${s.modules} ${s.modules === 1 ? t.module1 : t.modulesN} · ${s.kwp.toLocaleString(lang === 'de' ? 'de-CH' : 'fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kWp<br>${t.yield} ≈ ${fmt(Math.round(s.kwh / 100) * 100)} kWh/a`;
  const tipWith = (f: RoofFace, on: boolean, s?: { modules: number; kwp: number; kwh: number }) =>
    `<strong>${t.classes[f.klasse]}</strong> · ${fmt(f.flaeche)} m²<br>`
    + `${f.flat ? t.flat : `${t.pitched} · ${orientationLabel(f.ausrichtung, lang)} · ${t.tilt} ${f.neigung}°`}<br>`
    + (f.exclude && !on ? `${t.excluded[f.exclude]}<br>${s && s.modules > 0 ? `${t.possible} ${zahl(s)}<br>` : ''}<em>${t.useAnyway}</em>`
      : s && s.modules > 0 ? `${on ? '' : t.possible + ' '}${zahl(s)}<br><em>${on ? t.deselect : t.select}</em>`
      : s ? `<em>${t.none}</em>`
      : f.kwp > 0 ? `${f.modules != null ? `${f.modules} ${f.modules === 1 ? t.module1 : t.modulesN}` : `${t.modules} ${fmt(f.moduleArea)} m²`} · ${f.kwp.toFixed(1)} kWp<br>${t.yield} ≈ ${fmt(f.kwh)} kWh/a<br><em>${on ? t.deselect : t.select}</em>` : `<em>${t.none}</em>`);

  const style = (f: RoofFace, on: boolean) => (f.ownBuilding && f.exclude && !on
    // Terrasse/Attika: grau, gestrichelt – bewusst frei gelassen
    ? { color: '#ffffff', weight: 1.5, dashArray: '2 5', fillColor: '#6e6e73', fillOpacity: 0.55 }
    : {
      color: f.ownBuilding ? '#ffffff' : 'rgba(255,255,255,.35)',
      weight: f.ownBuilding ? 1.5 : 1,
      dashArray: f.ownBuilding && !on ? '5 4' : undefined,
      fillColor: KLASSE_COLORS[f.klasse] ?? '#999',
      fillOpacity: on ? 0.25 : f.ownBuilding ? 0.45 : 0.06,
    });
  // Modulfeld: dunkel wie Solarmodule, orange umrandet – nur bei ausgewählten Flächen sichtbar
  const moduleStyle = (on: boolean) => ({
    color: '#E8A317', weight: on ? 2.5 : 0, fillColor: '#1d1d1f', fillOpacity: on ? 0.82 : 0, interactive: false,
  });

  // Karte einmalig aufbauen (Leaflet erst im Browser laden)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !el.current) return;
      leaflet.current = L;
      setReady(true);
      const m = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, maxZoom: 21 });
      L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', {
        maxZoom: 21, maxNativeZoom: 20, attribution: t.attribution,
      }).addTo(m);
      map.current = m;
      const own = faces.filter((f) => f.ownBuilding);
      for (const f of faces) {
        const on = selected.has(f.id);
        const poly = L.polygon(f.latlngs as any, { ...style(f, on), smoothFactor: 0 }).addTo(m);
        const mod = null; // Module werden als echte Belegung gezeichnet (siehe Modul-Layer)
        poly.bindTooltip(tip(f, on), { sticky: true, direction: 'top', className: 'rm-tip' });
        poly.on('click', (ev: any) => {
          L.DomEvent.stopPropagation(ev);
          if (f.kwp > 0) toggleRef.current(f.id);
        });
        // Hervorhebung beim Überfahren, damit klar ist: das Dach ist anklickbar
        poly.on('mouseover', () => poly.setStyle({ weight: 4, color: '#ffffff', fillOpacity: 0.6 }));
        poly.on('mouseout', () => poly.setStyle(style(f, layers.current.get(f.id)?.on ?? false)));
        layers.current.set(f.id, { poly, mod, f, on });
      }
      const target = (own.length ? own : faces).flatMap((f) => f.latlngs.flat());
      if (target.length) m.fitBounds(L.latLngBounds(target as any).pad(0.35), { maxZoom: 20 });
      // Scrollen der Seite nicht abfangen: Mausrad-Zoom erst nach Klick in die Karte
      m.on('click', () => m.scrollWheelZoom.enable());
      m.on('mouseout', () => m.scrollWheelZoom.disable());
    })();
    return () => { cancelled = true; map.current?.remove(); map.current = null; layers.current.clear(); };
  }, [faces]);

  // Lageabgleich mit dem Luftbild: eigene Flächen dort zeichnen, wo das Dach im Bild erscheint (Geometrie unverändert)
  const gs = scan?.mask?.geoShift ?? [0, 0];
  const moved = (ll: [number, number][][]) => ll.map((r) => r.map(([la, ln]) => [la + gs[0], ln + gs[1]]));

  // Auswahl aktualisieren
  useEffect(() => {
    layers.current.forEach((layer, id) => {
      const { poly, mod, f } = layer;
      const on = selected.has(id);
      layer.on = on;
      // nur eigene und angebaute Flächen verschieben, freistehende Nachbarn bleiben
      poly.setLatLngs(scan?.mask?.near && !scan.mask.near.has(f.id) ? f.latlngs : moved(f.latlngs));
      poly.setStyle(style(f, on));
      mod?.setStyle(moduleStyle(on));
      poly.setTooltipContent(tip(f, on));
    });
    if (location.search.includes('roofdebug')) (window as any).__roofTips = [...layers.current.values()].filter((l: any) => l.f.ownBuilding && l.f.flaeche >= 4).map((l: any) => tip(l.f, selected.has(l.f.id))); // QA
    // ready: beim ersten Laden kann das Luftbild-Ergebnis vor den Flächen da sein; sonst bliebe der Umriss unverschoben (Prüfung 29.12.2026)
  }, [selected, scan?.mask, ready, faces, stats]);

  // Flachdach-Module (Ost-West-Reihen) zeichnen
  useEffect(() => {
    const L = leaflet.current, m = map.current;
    if (!L || !m) return;
    moduleLayer.current?.remove();
    moduleLayer.current = null;
    // Lage auf dem Luftbild nicht eindeutig: keine Module zeichnen, sie lägen womöglich neben dem Dach (Prüfung 30.12.2026)
    if (!modules.length || ohneModule || scan?.mask?.uncertain) return;
    // Alle Module als EIN SVG-Overlay mit Gleitkomma-Koordinaten (Web-Mercator-Meter): Leaflet rundet Polygon-Ecken auf
    // ganze Pixel, bei 8–15 px breiten Modulen wirkt das Feld sonst „wellig“. Das Overlay wird linear zwischen seinen
    // Eckpunkten skaliert – in Web Mercator exakt.
    const R = 6378137, merc = ([la, ln]: [number, number]) => [(ln * Math.PI / 180) * R, Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * R];
    const rings = moved(modules as any) as [number, number][][];
    let minLa = Infinity, maxLa = -Infinity, minLn = Infinity, maxLn = -Infinity;
    for (const r of rings) for (const [la, ln] of r) { minLa = Math.min(minLa, la); maxLa = Math.max(maxLa, la); minLn = Math.min(minLn, ln); maxLn = Math.max(maxLn, ln); }
    const [x0, y1] = merc([maxLa, minLn]), [x1, y0] = merc([minLa, maxLn]);
    const W = x1 - x0, H = y1 - y0;
    const d = rings.map((r) => r.slice(0, 4).map((c, i) => { const [x, y] = merc(c); return `${i ? 'L' : 'M'}${(x - x0).toFixed(3)} ${(y1 - y).toFixed(3)}`; }).join(' ') + 'Z').join(' ');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W.toFixed(3)} ${H.toFixed(3)}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', '#1d1d1f');
    path.setAttribute('fill-opacity', '0.85');
    path.setAttribute('stroke', '#E8A317');
    path.setAttribute('stroke-width', '0.8');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    path.setAttribute('shape-rendering', 'geometricPrecision');
    svg.appendChild(path);
    moduleLayer.current = L.svgOverlay(svg, L.latLngBounds([minLa, minLn], [maxLa, maxLn]), { interactive: false }).addTo(m);
  }, [modules, faces, ready, scan?.mask, ohneModule]);

  // Erkannte Hindernisse (Luftbild) schraffiert über den eigenen Flächen
  useEffect(() => {
    const L = leaflet.current, m = map.current;
    if (!L || !m) return;
    blockedLayer.current?.remove();
    blockedLayer.current = null;
    const rects = scan?.mask ? maskRects(scan.mask) : [];
    if (!rects.length) return;
    blockedLayer.current = L.polygon(rects as any, { stroke: false, fillColor: '#f5f5f7', fillOpacity: 0.7, interactive: false, className: 'rm-blocked' }).addTo(m);
    const svg: SVGSVGElement | undefined = (blockedLayer.current as any)._renderer?._container; // Vektor-Renderer, nicht das Modul-Overlay
    if (svg && !svg.querySelector('#rm-hatch')) {
      const ns = 'http://www.w3.org/2000/svg';
      const defs = document.createElementNS(ns, 'defs');
      defs.innerHTML = '<pattern id="rm-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
        + '<rect width="6" height="6" fill="rgba(20,28,40,.35)"/><line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-width="2.4"/></pattern>';
      svg.insertBefore(defs, svg.firstChild);
    }
    blockedLayer.current.bringToFront();
  }, [scan?.mask, faces, ready]);

  const hasExcluded = faces.some((f) => f.ownBuilding && f.exclude && f.exclude !== 'canopy' && !selected.has(f.id));
  const hasCanopy = faces.some((f) => f.ownBuilding && f.exclude === 'canopy' && !selected.has(f.id));
  let note = null;
  if (scan?.status === 'loading') note = <p class="rm__note rm__scan" role="status"><span class="tl-spin" />{t.scanning}</p>;
  else if (scan?.status === 'failed') note = <p class="rm__note" role="status">{t.scanFail}</p>;
  else if (scan?.status === 'ok' && scan.mask && modules.length) {
    const m = scan.mask;
    let n = 0, all = 0;
    for (let q = 0; q < m.data.length; q++) if (m.face[q] >= 0 && selected.has(m.faceIds[m.face[q]])) { all++; if (m.data[q]) n++; }
    const m2 = n * m.cell * m.cell;
    // viele Aufbauten (z. B. Lichtkuppeln auf Gewerbedächern): Zahl ist unsicher, persönlich prüfen
    const viele = all > 0 && n / all >= 0.15;
    note = m.uncertain ? <p class="rm__note" role="status"><strong>{t.unsure}</strong></p> : <p class="rm__note" role="status">{m2 >= 0.5 ? t.scanOk(fmt(m2)) : t.scanNone}{vorbehalt && <> {vorbehaltText(lang)}</>}{viele && <><br /><strong>{t.scanMany}</strong></>}</p>;
  }

  return (
    <div class="rm">
      <div class="rm__wrap">
        <div class="rm__map fase" ref={el} role="application" aria-label={t.hint} />
        <span class="rm__chip" aria-hidden="true">{t.chip}</span>
        {modules.length > 0 && <button type="button" class="rm__toggle" aria-pressed={ohneModule} onClick={() => setOhneModule((v) => !v)}>{ohneModule ? t.showModules : t.hideModules}</button>}
      </div>
      <ul class="rm__legend" aria-label={t.legend}>
        {[5, 4, 3, 2, 1].map((k) => <li><i style={{ background: KLASSE_COLORS[k] }} />{t.classes[k]}</li>)}
        <li><i class="rm__sel" />{t.modules}</li>
        {scan?.status === 'ok' && <li><i class="rm__obst" />{t.obstacle}</li>}
        {hasExcluded && <li><i class="rm__terr" />{t.terrace}</li>}
        {hasCanopy && <li><i class="rm__terr" />{t.canopy}</li>}
      </ul>
      {note}
    </div>
  );
}
