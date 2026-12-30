// Solarrechner: Adresse → Dachanalyse (Luftbild, Flächen an/aus, Modulbelegung) → Verbrauch → Wirtschaftlichkeit
// als Bandbreite (konservativ / mittel / optimistisch) mit Cashflow-Chart, Annahmen, Hinweisen und PDF-Bericht.
// Ohne Adresse oder ohne Dachdaten: manuelle Eingabe (Leistung oder Dachfläche).
// URL-Vertrag: ?adresse=&egid=&x=&y= (Dachanalyse direkt) · ?kwp=&verbrauch=&speicher= (Vorbelegung)
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ASSUMPTIONS, TOOL_ASSUMPTIONS, householdLoad, independenceScore, recommendKwp, type Household } from '../../../lib/energy';
import { offerUrl, readLeadParams, type Interest, type LeadParams } from '../../../lib/lead';
import { analyseRoof, defaultSelection, type RoofResult } from '../../../lib/roof';
import { summarizeRoof, planRoof, KWP_PER_MODULE } from '../../../lib/roofLayout';
import {
  chfSpan, costBreakdown, manualKwpLow, storageCompare, storageRows, numSpan, paybackText, pctSpan, scenarioTable, solarAssumptions, solarNotices, schutzText, vorbehaltText, grossAssumptions, grossText, indikativText, solarRange, subsidyText, SOLAR,
  betriebPreis,
  TIEF_ERTRAG, tiefErtragText,
} from '../../../lib/solarScenarios';
import { funnel, kwpBand, track } from '../../../lib/track';
import { href } from '../../../data/site';
import { ReportButton } from '../../report/ReportButton';
import { buildSolarReport } from '../../report/solarReport';
import { roofImageFromAnalysis } from '../../report/geo';
import RoofMap from './RoofMap';
import RoofFaces from './RoofFaces';
import BestandBox from './BestandBox';
import { useRoofScan } from '../../../lib/roofImage';
import { useMeldung } from '../../../lib/meldung';
import {
  AddressSearch, CashChart, Gauge, HowCalculated, Kpi, MailForm, NumField, OfferCta, ResultNotices, Seg, TariffFields, Toggle,
  num, searchAddress, exactHit, type Hit, type Lang,
} from './shared';

const BATT = ['0', '5', '7.5', '10', '12.5', '15', '20'] as const;
type Sizing = 'roof' | 'need';
type Use = 'nein' | 'basis' | 'neu';
type Building = 'efh' | 'mfh' | 'betrieb';
type Periode3 = 'offen' | 'bis' | 'ab';
// Nur Schutz gegen Datenfehler: der Ertrag aus sonnendach.ch gilt unverändert (auch Bergdächer), gleiche Zahl in Vorschau und Ergebnis
const YIELD_CLAMP: [number, number] = [600, 1500];

const T = {
  de: {
    steps: ['Adresse & Dach', 'Verbrauch & Ergebnis'],
    addrTitle: 'Wo soll Ihre Solaranlage entstehen?',
    addrLead: 'Wir laden die Solardaten des Bundes für Ihr Dach, zeigen die mögliche Modulbelegung auf dem Luftbild und rechnen mit genau diesen Werten.',
    existTitle: 'Sie haben bereits eine Solaranlage?',
    existText: 'Wir erweitern bestehende Anlagen mit Speicher oder Ladestation und übernehmen Service und Wartung.',
    existLink: 'Zum Service',
    loading: 'Dachflächen werden geladen …',
    error: 'Die Bundesdaten sind gerade nicht erreichbar. Rechnen Sie mit eigenen Angaben weiter.',
    none: 'Für diese Adresse sind keine Dachdaten verfügbar. Rechnen Sie mit eigenen Angaben weiter.',
    neubau: (built: number) => `Ihr Gebäude wurde laut Gebäuderegister ${built} gebaut. Sein Dach ist in den Daten des Bundes (sonnendach.ch und 3D-Gebäudemodell) noch nicht erfasst. Rechnen Sie bitte mit eigenen Angaben weiter, Ihr Dach prüfen wir bei der Offerte genau.`,
    pvDa: 'Ist auf diesem Dach schon eine Solaranlage?', pvDaOpts: [['ja', 'Ja'], ['nein', 'Nein']] as ['ja' | 'nein', string][],
    bestandKunde: 'Sie haben angegeben, dass auf dem Dach schon eine Solaranlage ist. Die Berechnung zeigt eine zusätzliche Anlage auf den gewählten Flächen. Ob dafür Platz ist und was die bestehende Anlage an Ihrem Verbrauch schon deckt, klären wir vor Ort.',
    bestandWiderspruch: (kw: string, seit: string) => `Laut Bundesregister ist an dieser Adresse eine Solaranlage mit ${kw} kW gemeldet${seit ? ` (seit ${seit})` : ''}, Sie haben «Nein» angegeben. Wir rechnen ohne bestehende Anlage und klären das vor Ort.`,
    bestandErg: (kw: string, seit: string) => `Laut Bundesregister ist an dieser Adresse schon eine Solaranlage mit ${kw} kW in Betrieb${seit ? ` (seit ${seit})` : ''}. Die Berechnung zeigt eine zusätzliche Anlage auf den gewählten Flächen. Ob dafür Platz ist und was die bestehende Anlage an Ihrem Verbrauch schon deckt, klären wir vor Ort.`,
    bestandManual: (kw: string, seit: string) => `Laut Bundesregister steht an dieser Adresse schon eine Solaranlage mit ${kw} kW${seit ? ` (seit ${seit})` : ''}. Diese Rechnung zeigt eine Anlage nach Ihrem Verbrauch und berücksichtigt die bestehende Anlage nicht. Ob auf dem Dach noch Platz ist und was die bestehende Anlage schon deckt, prüfen wir persönlich.`,
    bestand: (kw: string, seit: string) => `Laut Bundesregister ist an dieser Adresse schon eine Solaranlage in Betrieb (${kw} kW${seit ? `, seit ${seit}` : ''}). Die Zeichnung zeigt die mögliche Belegung ohne die bestehende Anlage. Für eine Erweiterung oder einen Ersatz beraten wir Sie gern.`,
    outdated: (data: number, built: number) => `Die Dachdaten des Bundes für diese Adresse stammen von ${data}, Ihr Gebäude wurde laut Gebäuderegister ${built} gebaut. Ein aktuelles Dachmodell gibt es noch nicht. Damit wir kein falsches Dach einzeichnen, rechnen Sie bitte mit eigenen Angaben weiter. Ihr Dach prüfen wir bei der Offerte genau.`,
    noneSelected: 'Bitte mindestens eine Dachfläche auf dem Luftbild antippen.',
    range: (ml: string, m: string, kl: string, k: string, el: string, e: string) => `≈ ${ml}–${m} Module · ${kl}–${k} kWp · ${el}–${e} kWh pro Jahr`,
    areas: (n: number, a: string, u: string) => `${n} Dachfläche${n === 1 ? '' : 'n'} gewählt · Dachfläche ${a} m² · davon innerhalb der Randabstände ${u} m² (Module brauchen zusätzlich Platz für Abstände und Wartungsgänge)`,
    estimate: 'Auch Schneefang, Statik, Zugänge und Brandschutz können die Belegung noch verändern. Falls schon eine Anlage auf dem Dach ist, sagen Sie es uns.',
    next: 'Weiter zu Verbrauch und Ergebnis',
    manualGo: 'Ohne Adresse rechnen',
    manualGo2: 'Mit eigenen Angaben weiter',
    noRoof: 'Für diese Adresse hat der Bund (sonnendach.ch) keine Dachflächen erfasst, zum Beispiel bei Neubauten oder sehr kleinen Gebäuden. Rechnen Sie mit Ihren eigenen Angaben weiter, die Dachfläche prüfen wir vor Ort.',
    inputs: 'Ihre Angaben',
    roofBox: 'Ihr Dach',
    roofChange: 'Flächen ändern',
    otherAddr: 'Andere Adresse',
    toAddr: 'Doch mit Adresse rechnen',
    sizing: 'Anlagengrösse',
    sizingOpts: [['roof', 'Gewählte Dachfläche'], ['need', 'Auf Verbrauch ausgelegt']] as [Sizing, string][],
    sizingHint: (m: string, k: string, one?: boolean) => `Auf Verbrauch ausgelegt: ${m} ${one ? 'Modul' : 'Module'}, ${k} kWp. Seit 2026 lohnt sich Eigenverbrauch mehr als Einspeisung.`,
    sizingTip: (k: string) => `Das gewählte Dach ist deutlich grösser als Ihr Bedarf. Tipp: «Auf Verbrauch ausgelegt» (${k} kWp) vergleichen oder Flächen abwählen.`,
    mode: 'Anlagengrösse angeben als',
    modes: [['kwp', 'Leistung (kWp)'], ['area', 'Dachfläche (m²)']] as ['kwp' | 'area', string][],
    kwp: 'Anlagenleistung', area: 'Geeignete Dachfläche',
    areaHint: (k: string) => `ergibt ca. ${k} kWp`,
    yield: 'Spezifischer Ertrag', yieldHint: 'Mittelland ca. 950–1 100, Voralpen bis 1 200 kWh/kWp',
    cons: 'Stromverbrauch heute pro Jahr', consHint: 'laut Stromrechnung · 3–4 Personen ohne Wärmepumpe und E-Auto ca. 4 500 kWh', consHintBiz: 'laut Stromrechnung des Betriebs (Jahresverbrauch in kWh)', consPh: 'z. B. 40’000', consAsk: 'Bitte tragen Sie den Jahresverbrauch Ihres Betriebs ein (laut Stromrechnung). Erst damit können wir Eigenverbrauch und Ersparnis rechnen.',
    hp: 'Wärmepumpe', ev: 'Elektroauto',
    useOpts: [['nein', 'Keine'], ['basis', 'Schon im Verbrauch'], ['neu', 'Kommt dazu']] as [Use, string][],
    useLead: 'Was ist im Verbrauch schon enthalten, was kommt dazu?',
    building: 'Gebäude', buildingOpts: [['efh', 'Einfamilienhaus'], ['mfh', 'Mehrfamilienhaus'], ['betrieb', 'Betrieb / Gewerbe']] as [Building, string][],
    businessAuto: (k: string) => `Ab ${k} kWp rechnen wir wie bei einem Betrieb: Verbrauch tagsüber, ohne privaten Steuerabzug.`,
    periode: 'Wann geht die Anlage etwa in Betrieb?', periodeOpts: [['offen', 'Weiss noch nicht'], ['bis', 'Bis 31.3.2027'], ['ab', 'Ab 1.4.2027']] as [Periode3, string][],
    periodeHint: 'Ab 1. April 2027 zahlt Pronovo mehr pro kWp. Massgebend ist das Datum der Inbetriebnahme.',
    payTitle: 'Was zahle ich wirklich?', stoTitle: 'Speicher: Was bringt er zusätzlich?', stoSub: (k: string, sel: boolean) => sel ? `Gleiche Anlage, ohne und mit Ihrem Speicher von ${k} kWh.` : `Gleiche Anlage, ohne und mit einem Speicher von ${k} kWh als Beispiel.`, change: 'Angaben ändern', barShow: 'Ergebnis', barNet: 'netto',
    bizTitle: 'Für Ihren Betrieb', bizText: 'Wir prüfen beide Wege und rechnen sie für Ihren Betrieb durch.',
    bigTitle: 'Für Ihre grosse Anlage', bigText: 'Wir prüfen Kauf und Contracting und rechnen beide Wege für Ihr Gebäude durch.',
    bizBuy: 'Kauf prüfen', bizContract: 'Contracting prüfen',
    bizBuySub: 'Anlage gehört Ihnen, Förderung und Ertrag ebenfalls',
    bizContractSub: 'ohne Investition, Sie kaufen den Solarstrom günstig vom Dach',
    taxBiz: 'Betrieb: kein privater Steuerabzug',
    battery: 'Batteriespeicher', none: 'Ohne',
    existing: 'Bestehendes Gebäude (Investition steuerlich abziehbar)',
    result: 'Erste Einschätzung',
    payback: 'Voraussichtliche Amortisation', years: 'Jahre',
    gain: 'Gewinn nach 25 Jahren', net: 'Nettokosten',
    netSub: 'nach Förderung und Steuern',
    prod: 'Jahresertrag', self: 'Eigenverbrauch', autarky: 'Autarkiegrad',
    invest: 'Investition inkl. MWST', investSub: 'inkl. Montage',
    pronovo: 'Voraussichtliche Einmalvergütung (Pronovo)', pronovoSub: 'definitive Prüfung nach Projektangaben',
    tax: 'Steuerersparnis (geschätzt)', taxNone: 'Neubau: nicht berücksichtigt',
    year1: 'Ertrag im 1. Jahr', year1Sub: 'Ersparnis + Rückvergütung − Unterhalt',
    co2: 'CO₂ vermieden', perYear: 'pro Jahr',
    chart: 'Kumulierter Cashflow über 25 Jahre (mittleres Szenario)',
    band: 'Bandbreite konservativ bis optimistisch',
    compare: 'Drei Szenarien im Vergleich',
    score: 'Unabhängigkeits-Score',
    scoreNote: 'Mit Wärmepumpe, Speicher und Solar-Ladestation steigt der Score weiter.',
    cta: 'Fixpreis-Offerte anfragen',
    ctaRoof: 'Fixpreis-Offerte für dieses Dach anfragen',
    ctaNote: 'Kostenlos und unverbindlich. Ihre Werte aus dem Rechner sind schon eingetragen.',
    repMail: 'Bericht per E-Mail', repPdf: 'Bericht als PDF',
    cta2: 'Persönliche Einschätzung erhalten',
    cta2Text: 'Lieber zuerst reden? Wir prüfen Ihr Ergebnis und melden uns, unverbindlich.',
    small: 'Sehr kleine Anlage: Fixkosten fallen stark ins Gewicht, die Preise offerieren wir individuell.',
    large: 'Grössere Anlage: Preise, Förderung und Netzanschluss klären wir individuell. Die Werte sind eine grobe Orientierung.',
    noCons: 'Ohne Stromverbrauch wird der ganze Solarstrom eingespeist. Die Wirtschaftlichkeit hängt dann vollständig von der Rückvergütung ab.',
    never: 'Mit diesen Annahmen amortisiert sich die Anlage nicht innert 25 Jahren. Prüfen Sie Strompreis und Rückvergütung oder sprechen Sie mit uns.',
    deeper: 'Mehr erfahren',
    deeperLinks: [['foerderung', 'Förderung'], ['photovoltaik', 'Photovoltaik'], ['waermepumpen', 'Wärmepumpen']] as [any, string][],
    roofText: (ml: string, m: string, kl: string, k: string) => `≈ ${ml}–${m} Module · ${kl}–${k} kWp · Luftbild mit gewählten Flächen und möglicher Belegung`,
    roofTextNeed: (n: string, k: string, max: string, one?: boolean) => `${n} ${one ? 'Modul' : 'Module'} · ${k} kWp, auf Ihren Verbrauch ausgelegt · Platz auf dem Dach für bis zu ${max} Module`,
    scoreKpi: 'Unabhängigkeits-Score',
  },
  fr: {
    steps: ['Adresse & toit', 'Consommation & résultat'],
    addrTitle: 'Où votre installation solaire doit-elle voir le jour ?',
    addrLead: 'Nous chargeons les données solaires de la Confédération pour votre toit, montrons la disposition possible des modules sur la photo aérienne et calculons avec ces valeurs.',
    existTitle: 'Vous avez déjà une installation solaire ?',
    existText: 'Alors l’assistant batterie est l’outil qu’il vous faut : il montre si une batterie est rentable pour votre installation existante.',
    existLink: 'Vers l’assistant batterie',
    loading: 'Chargement des pans de toit …',
    error: 'Les données fédérales sont momentanément indisponibles. Continuez avec vos propres indications.',
    none: 'Aucune donnée de toiture pour cette adresse. Continuez avec vos propres indications.',
    neubau: (built: number) => `Selon le registre des bâtiments, votre bâtiment a été construit en ${built}. Son toit n’est pas encore saisi dans les données fédérales (toitsolaire.ch et modèle 3D des bâtiments). Continuez avec vos propres indications, nous vérifions votre toit en détail lors de l’offre.`,
    pvDa: 'Y a-t-il déjà une installation solaire sur ce toit ?', pvDaOpts: [['ja', 'Oui'], ['nein', 'Non']] as ['ja' | 'nein', string][],
    bestandKunde: 'Vous avez indiqué qu’une installation solaire existe déjà sur le toit. Le calcul montre une installation supplémentaire sur les pans choisis. Nous vérifions sur place s’il y a la place et ce que l’installation existante couvre déjà de votre consommation.',
    bestandWiderspruch: (kw: string, seit: string) => `Selon le registre fédéral, une installation solaire de ${kw} kW est annoncée à cette adresse${seit ? ` (depuis ${seit})` : ''} ; vous avez répondu « Non ». Nous calculons sans installation existante et le vérifions sur place.`,
    bestandErg: (kw: string, seit: string) => `Selon le registre fédéral, une installation solaire de ${kw} kW est déjà en service à cette adresse${seit ? ` (depuis ${seit})` : ''}. Le calcul montre une installation supplémentaire sur les pans choisis. Nous vérifions sur place s’il y a la place et ce que l’installation existante couvre déjà de votre consommation.`,
    bestandManual: (kw: string, seit: string) => `Selon le registre fédéral, une installation solaire de ${kw} kW existe déjà à cette adresse${seit ? ` (depuis ${seit})` : ''}. Ce calcul montre une installation selon votre consommation et ne tient pas compte de l’installation existante. Nous vérifions personnellement s’il reste de la place sur le toit et ce que l’installation existante couvre déjà.`,
    bestand: (kw: string, seit: string) => `Selon le registre fédéral, une installation solaire est déjà en service à cette adresse (${kw} kW${seit ? `, depuis ${seit}` : ''}). Le dessin montre la disposition possible sans l’installation existante. Nous vous conseillons volontiers pour une extension ou un remplacement.`,
    outdated: (data: number, built: number) => `Les données de toiture de la Confédération pour cette adresse datent de ${data}, votre bâtiment a été construit en ${built} selon le registre des bâtiments. Il n’existe pas encore de modèle de toit actuel. Pour ne pas dessiner un toit erroné, continuez avec vos propres indications. Nous vérifions votre toit en détail lors de l’offre.`,
    noneSelected: 'Veuillez toucher au moins un pan de toit sur la photo aérienne.',
    range: (ml: string, m: string, kl: string, k: string, el: string, e: string) => `≈ ${ml}–${m} modules · ${kl}–${k} kWc · ${el}–${e} kWh par an`,
    areas: (n: number, a: string, u: string) => `${n} pan${n === 1 ? '' : 's'} sélectionné${n === 1 ? '' : 's'} · toiture ${a} m² · dont ${u} m² à l’intérieur des reculs (les modules nécessitent en plus de la place pour les distances et les allées d’entretien)`,
    estimate: 'Arrêts de neige, statique, accès et protection incendie peuvent aussi modifier la disposition. Si une installation existe déjà sur le toit, dites-le-nous.',
    next: 'Continuer vers consommation et résultat',
    manualGo: 'Calculer sans adresse',
    manualGo2: 'Continuer avec mes indications',
    noRoof: 'Pour cette adresse, la Confédération (toitsolaire.ch) n’a pas enregistré de surfaces de toit, par exemple pour un bâtiment neuf ou très petit. Continuez avec vos indications, nous vérifions le toit sur place.',
    inputs: 'Vos données',
    roofBox: 'Votre toit',
    roofChange: 'Modifier les pans',
    otherAddr: 'Autre adresse',
    toAddr: 'Calculer plutôt avec l’adresse',
    sizing: 'Taille de l’installation',
    sizingOpts: [['roof', 'Toiture choisie'], ['need', 'Selon la consommation']] as [Sizing, string][],
    sizingHint: (m: string, k: string, one?: boolean) => `Selon la consommation : ${m} ${one ? 'module' : 'modules'}, ${k} kWc. Depuis 2026, l’autoconsommation rapporte plus que l’injection.`,
    sizingTip: (k: string) => `La toiture choisie dépasse nettement vos besoins. Conseil : comparez « Selon la consommation » (${k} kWc) ou retirez des pans.`,
    mode: 'Indiquer la taille de l’installation en',
    modes: [['kwp', 'Puissance (kWc)'], ['area', 'Surface de toit (m²)']] as ['kwp' | 'area', string][],
    kwp: 'Puissance de l’installation', area: 'Surface de toit adaptée',
    areaHint: (k: string) => `soit env. ${k} kWc`,
    yield: 'Production spécifique', yieldHint: 'Plateau env. 950–1 100, Préalpes jusqu’à 1 200 kWh/kWc',
    cons: 'Consommation annuelle actuelle', consHint: 'selon la facture · 3–4 personnes sans PAC ni voiture électrique env. 4 500 kWh', consHintBiz: 'selon la facture de l’entreprise (consommation annuelle en kWh)', consPh: 'p. ex. 40 000', consAsk: 'Veuillez indiquer la consommation annuelle de votre entreprise (selon la facture d’électricité). C’est nécessaire pour calculer l’autoconsommation et l’économie.',
    hp: 'Pompe à chaleur', ev: 'Voiture électrique',
    useOpts: [['nein', 'Aucune'], ['basis', 'Déjà comprise'], ['neu', 'S’ajoute']] as [Use, string][],
    useLead: 'Qu’est-ce qui est déjà compris dans la consommation, qu’est-ce qui s’ajoute ?',
    building: 'Bâtiment', buildingOpts: [['efh', 'Maison individuelle'], ['mfh', 'Immeuble'], ['betrieb', 'Entreprise']] as [Building, string][],
    businessAuto: (k: string) => `Dès ${k} kWc, nous calculons comme pour une entreprise : consommation de jour, sans déduction fiscale privée.`,
    periode: 'Quand l’installation sera-t-elle mise en service ?', periodeOpts: [['offen', 'Je ne sais pas'], ['bis', 'Jusqu’au 31.3.2027'], ['ab', 'Dès le 1.4.2027']] as [Periode3, string][],
    periodeHint: 'Dès le 1er avril 2027, Pronovo verse davantage par kWc. La date de mise en service fait foi.',
    payTitle: 'Combien je paie vraiment ?', stoTitle: 'Batterie : que rapporte-t-elle en plus ?', stoSub: (k: string, sel: boolean) => sel ? `Même installation, sans et avec votre batterie de ${k} kWh.` : `Même installation, sans et avec une batterie de ${k} kWh à titre d’exemple.`, change: 'Modifier les données', barShow: 'Résultat', barNet: 'net',
    bizTitle: 'Pour votre entreprise', bizText: 'Nous examinons les deux options pour votre entreprise.',
    bigTitle: 'Pour votre grande installation', bigText: 'Nous examinons l’achat et le contracting et calculons les deux options pour votre bâtiment.',
    bizBuy: 'Examiner l’achat', bizContract: 'Examiner le contracting',
    bizBuySub: 'l’installation vous appartient, avec subvention et rendement',
    bizContractSub: 'sans investissement, vous achetez le courant solaire du toit',
    taxBiz: 'entreprise : pas de déduction privée',
    battery: 'Batterie', none: 'Sans',
    existing: 'Bâtiment existant (investissement déductible des impôts)',
    result: 'Première estimation',
    payback: 'Amortissement prévisible', years: 'ans',
    gain: 'Gain après 25 ans', net: 'Coût net',
    netSub: 'après subvention et impôts',
    prod: 'Production annuelle', self: 'Autoconsommation', autarky: 'Taux d’autarcie',
    invest: 'Investissement TVA comprise', investSub: 'pose comprise',
    pronovo: 'Rétribution unique prévisible (Pronovo)', pronovoSub: 'examen définitif selon les données du projet',
    tax: 'Économie d’impôts (estimation)', taxNone: 'construction neuve : non prise en compte',
    year1: 'Gain la 1re année', year1Sub: 'Économie + rétribution − entretien',
    co2: 'CO₂ évité', perYear: 'par an',
    chart: 'Flux de trésorerie cumulé sur 25 ans (scénario moyen)',
    band: 'Fourchette prudent – optimiste',
    compare: 'Trois scénarios comparés',
    score: 'Score d’indépendance',
    scoreNote: 'Avec pompe à chaleur, batterie et borne de recharge solaire, le score augmente encore.',
    cta: 'Demander un devis sans engagement',
    ctaRoof: 'Demander un devis à prix fixe pour ce toit',
    ctaNote: 'Gratuit et sans engagement. Les valeurs du calculateur sont déjà reprises.',
    repMail: 'Rapport par e-mail', repPdf: 'Rapport en PDF',
    cta2: 'Obtenir une évaluation personnelle',
    cta2Text: 'Vous préférez d’abord en parler ? Nous examinons votre résultat et vous recontactons – sans engagement.',
    small: 'Très petite installation : les coûts fixes pèsent lourd, les prix sont établis individuellement.',
    large: 'Installation plus grande : prix, subventions et raccordement sont clarifiés individuellement – les valeurs donnent une orientation.',
    noCons: 'Sans consommation, toute l’électricité solaire est injectée – la rentabilité dépend alors entièrement de la rétribution.',
    never: 'Avec ces hypothèses, l’installation n’est pas amortie en 25 ans. Vérifiez le prix et la rétribution ou parlez-nous-en.',
    deeper: 'Poursuivre le calcul',
    deeperLinks: [['speicherrechner', 'Assistant batterie'], ['waermepumpenrechner', 'Calculateur PAC'], ['foerderung', 'Subventions']] as [any, string][],
    roofText: (ml: string, m: string, kl: string, k: string) => `≈ ${ml}–${m} modules · ${kl}–${k} kWc · photo aérienne avec pans choisis et disposition possible`,
    roofTextNeed: (n: string, k: string, max: string, one?: boolean) => `${n} module${one ? '' : 's'} · ${k} kWc, dimensionné selon votre consommation · place sur le toit pour jusqu’à ${max} modules`,
    scoreKpi: 'Score d’indépendance',
  },
};

export default function SolarCalc({ lang }: { lang: Lang }) {
  const t = T[lang];
  const L = lang;
  const u = lang === 'de' ? 'kWp' : 'kWc';
  const [phase, setPhase] = useState<'addr' | 'calc'>('addr');
  const [mailOpen, setMailOpen] = useState(false);
  const [hit, setHit] = useState<Hit | null>(null);
  const [analysis, setAnalysis] = useState<RoofResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [roofState, setRoofState] = useState<'idle' | 'loading' | 'error' | 'none' | 'ok'>('idle');
  const [manual, setManual] = useState(false);
  const [mode, setMode] = useState<'kwp' | 'area'>('kwp');
  const [kwpIn, setKwpIn] = useState(10);
  const [area, setArea] = useState(50);
  const [yieldIn, setYieldIn] = useState(ASSUMPTIONS.yieldDefault);
  const [sizing, setSizing] = useState<Sizing>('need');
  // Verbrauch: null = leer (Betrieb ohne eigene Angabe, Prüfung 30.12.2026); consSelbst = vom Kunden eingetragen oder aus der URL
  const [cons, setCons] = useState<number | null>(4500);
  const consSelbst = useRef(false);
  const consVal = cons ?? 0;
  const [hpUse, setHpUse] = useState<Use>('nein');
  const [evUse, setEvUse] = useState<Use>('nein');
  const [building, setBuilding] = useState<Building>('efh');
  const [periode, setPeriode] = useState<Periode3>('offen');
  const [prefill, setPrefill] = useState<string>();
  const [pvDa, setPvDa] = useState<'ja' | 'nein' | ''>(''); // bestehende Solaranlage auf dem Dach (Angabe Kunde, vorbelegt aus dem Bundesregister)
  const hp = hpUse === 'neu', ev = evUse === 'neu';
  const [bat, setBat] = useState<(typeof BATT)[number]>('0');
  const [existing, setExisting] = useState(true);
  const [price, setPrice] = useState(SOLAR.price);
  const [feedIn, setFeedIn] = useState(SOLAR.feedIn);
  const tracked = useRef({ start: false, done: false });
  const fn = useRef<ReturnType<typeof funnel> | null>(null);
  useEffect(() => { fn.current = funnel('solarrechner'); }, []);
  // Mobile Ergebnisleiste: sichtbar, solange das Ergebnis nicht im Bild ist (nur unter 1000 px, Formular steht dann oben)
  const heroRef = useRef<HTMLDivElement>(null);
  const [heroSeen, setHeroSeen] = useState(true);
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setHeroSeen(e.isIntersecting || e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  });
  const goTo = (sel: string) => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const start = () => { if (!tracked.current.start) { tracked.current.start = true; track('calc_start', { tool: 'solarrechner', lang: L }); } };

  async function pickAddress(h: Hit) {
    start();
    fn.current?.step('dach');
    setHit(h); setManual(false); setRoofState('loading'); setAnalysis(null); setSelected(new Set());
    try {
      const r = await analyseRoof(h.x, h.y, h.egid, lang);
      const found = r.faces.some((f) => f.ownBuilding && f.kwp > 0);
      setAnalysis(r); setSelected(defaultSelection(r.faces)); setRoofState(found ? 'ok' : 'none'); setPvDa(r.bestand ? 'ja' : '');
    } catch { setRoofState('error'); }
  }

  useEffect(() => {
    const p = readLeadParams(location.search);
    const q = new URLSearchParams(location.search);
    if (p.verbrauch && p.verbrauch >= 0 && p.verbrauch <= 5_000_000) { setCons(p.verbrauch); consSelbst.current = true; }
    if (p.speicher) { const s = String(p.speicher) as any; if ((BATT as readonly string[]).includes(s)) setBat(s); }
    const x = Number(q.get('x')), y = Number(q.get('y'));
    if (p.adresse && x && y) { pickAddress({ label: p.adresse, egid: p.egid ?? '', x, y, canton: q.get('kanton') ?? undefined }); return; }
    // Halora: nur Adresse übergeben (Einstieg Startseite) → Adresse suchen und Dach direkt laden
    if (p.adresse) { searchAddress(p.adresse).then((h) => { const e = exactHit(p.adresse!, h); if (e) pickAddress(e); else setPrefill(p.adresse!); }).catch(() => {}); return; }
    if (p.kwp && p.kwp > 0 && p.kwp <= 2000) { setKwpIn(p.kwp); setManual(true); setPhase('calc'); }
  }, []);

  // Halora: erst beim Schrittwechsel scrollen, nicht beim Laden der Seite (sonst ist der Titel weg)
  const ersterLauf = useRef(true);
  useEffect(() => { if (ersterLauf.current) { ersterLauf.current = false; return; } document.getElementById('sc-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [phase]);

  // Luftbild auf Hindernisse und Terrassen prüfen; ohne Ergebnis rechnen wir wie bisher (pauschale Reserve)
  const scan = useRoofScan(analysis?.faces);
  useEffect(() => {
    const t = scan.mask?.terraces ?? [], c = scan.mask?.canopies ?? [], ids = [...t, ...c];
    if (!ids.length || !analysis) return;
    for (const f of analysis.faces) if (ids.includes(f.id) && !f.exclude) f.exclude = c.includes(f.id) ? 'canopy' : 'terrace';
    setSelected((prev) => { const n = new Set(prev); ids.forEach((id) => n.delete(id)); return n; });
  }, [scan.mask]);
  const sum = useMemo(() => (analysis ? summarizeRoof(analysis.faces, selected, { blocked: scan.mask?.blocked, imageShift: scan.mask?.shift }) : null), [analysis, selected, scan.mask]);
  const useRoof = !manual && !!sum && sum.kwp > 0 && !analysis?.bestand;
  const toggleFace = (id: string) => setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const battery = Number(bat);
  // nur was neu dazukommt, erhöht den Verbrauch; was schon da ist, steckt in der Stromrechnung (nicht doppelt zählen)
  const h: Household = { consumption: consVal, heating: 'oel', hasHeatPump: hp, ev, hpInBase: hpUse === 'basis', evInBase: evUse === 'basis' };
  const load = householdLoad(h).total;
  // nie anheben (Prüfung 29.12.2026): tiefer Ertrag bleibt tief; nur nach oben gegen Datenfehler begrenzt
  const clampY = (y: number) => Math.min(YIELD_CLAMP[1], y > 0 ? y : ASSUMPTIONS.yieldDefault);
  let yieldMid = useRoof ? clampY(sum!.yieldPerKwp) : yieldIn;
  let yieldLow = useRoof ? clampY(sum!.kwpLow ? sum!.kwhLow / sum!.kwpLow : sum!.yieldPerKwp) : yieldIn;
  const needRaw = recommendKwp(null, load, yieldMid).target;
  const need = Math.max(1, Math.round(needRaw * 2) / 2); // nur für den Hinweis «Dach deutlich grösser als Bedarf»
  let kwp: number, kwpLow: number;
  if (useRoof && sizing === 'need') {
    // Prüfung 30.12.2026 (A01): ganze Module × 485 W, Ertrag von den wirklich belegten Flächen (ertragreichste zuerst)
    const nNeed = Math.max(1, Math.round(needRaw / KWP_PER_MODULE));
    const pm = planRoof(sum!, Math.min(nNeed, sum!.modules)), pl = planRoof(sum!, Math.min(nNeed, sum!.modulesLow));
    kwp = pm.kwp; kwpLow = pl.kwp;
    yieldMid = clampY(pm.yieldPerKwp); yieldLow = clampY(pl.yieldPerKwp || pm.yieldPerKwp);
  } else if (useRoof) {
    kwp = sum!.kwp; kwpLow = sum!.kwpLow;
  } else {
    kwp = mode === 'kwp' ? kwpIn : Math.round(area * TOOL_ASSUMPTIONS.kwpPerM2 * 10) / 10;
    kwpLow = manualKwpLow(kwp);
  }

  // Standard-Strompreis: Haushalt inkl. MWST, Betrieb exkl. MWST nach Verbrauch (C2/C3); price === SOLAR.price heisst «nicht geändert»
  const isBiz = building === 'betrieb';
  const stdPrice = isBiz ? betriebPreis(h.consumption) : SOLAR.price;
  const effPrice = price === SOLAR.price ? stdPrice : price;
  const rangeInput = { kwpLow, kwp, yieldPerKwp: yieldMid, yieldLow, household: h, battery, price: effPrice, feedIn, existingBuilding: existing, business: building === 'betrieb', typ: building, periode };
  const range = useMemo(
    () => (phase === 'calc' && cons != null ? solarRange(rangeInput) : null),
    [phase, kwpLow, kwp, yieldMid, yieldLow, cons, hpUse, evUse, battery, price, feedIn, existing, building, periode],
  );
  // Speicher-Vergleich mit derselben Anlage: gewählter Speicher, sonst 10 kWh als Beispiel
  const storage = useMemo(
    // Beispiel 10 kWh nur für Haushalte; bei Betrieben nur, wenn ein Speicher gewählt ist (10 kWh sagt bei grossen Anlagen nichts aus)
    () => (phase === 'calc' && range && (battery > 0 || !range.flags.business) ? storageCompare(rangeInput, battery > 0 ? battery : 10) : null),
    [range],
  );

  useEffect(() => {
    if (range && !tracked.current.done) {
      tracked.current.done = true;
      fn.current?.done();
      track('calc_done', { tool: 'solarrechner', lang: L, kwpBand: kwpBand(range.mid.kwp), source: useRoof ? 'roof' : 'manual' });
    }
  }, [range]);

  const assumptions = useMemo(() => solarAssumptions({
    lang: L, price: effPrice, feedIn, priceEdited: price !== SOLAR.price, feedInEdited: feedIn !== SOLAR.feedIn,
    yieldPerKwp: yieldMid, yieldSource: useRoof ? 'roof' : yieldIn !== ASSUMPTIONS.yieldDefault ? 'manual' : 'default',
    roof: useRoof, masked: useRoof && !!sum?.masked, geschaetzt: useRoof && !!analysis?.faces.some((f) => selected.has(f.id) && f.geschaetzt), pvgis: useRoof && !!analysis?.faces.some((f) => selected.has(f.id) && f.pvgis), kwp, battery, existingBuilding: existing, hp, ev, sizing: useRoof ? sizing : undefined,
    business: building === 'betrieb', typ: building, periode, hpInBase: hpUse === 'basis', evInBase: evUse === 'basis',
  }), [L, price, effPrice, feedIn, yieldMid, useRoof, kwp, battery, existing, hpUse, evUse, sizing, building, periode]);
  const schutzTxt = analysis?.schutz && hit ? schutzText(L, analysis.schutz) : undefined;
  const notices = [...(schutzTxt ? [schutzTxt] : []), ...solarNotices(L, useRoof, useRoof ? yieldMid : undefined)];

  const roofRange = sum && sum.kwp > 0 && (
    <div class="ec-roof">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
      <div>
        <p><b>{t.range(num(sum.modulesLow, L), num(sum.modules, L), num(sum.kwpLow, L, 1), num(sum.kwp, L, 1), num(sum.kwhLow, L), num(sum.kwh, L))}</b>{scan.mask?.uncertain ? (L === 'de' ? ' · grobe Schätzung' : ' · estimation grossière') : ''}</p>
        <p>{t.areas(sum.count, num(sum.roofArea, L), num(sum.usableArea, L))}</p>
        {sum.yieldPerKwp > 0 && sum.yieldPerKwp < TIEF_ERTRAG && <p class="ec-roof__note"><strong>{tiefErtragText(L)}</strong></p>}
        <p class="ec-roof__note"><strong>{vorbehaltText(L)}</strong> {t.estimate}</p>
      </div>
    </div>
  );

  // ---------- Schritt 1: Adresse & Dach ----------
  useMeldung(phase === 'calc' && !!range && !!hit, () => hit && range ? { tool: 'solarrechner', adresse: hit.label, egid: hit.egid, leistungen: ['Solaranlage'], items: [
    ['Anlage', `${num(range.kwp.low, L, 1)}–${num(range.kwp.high, L, 1)} kWp`], ['Strom pro Jahr', `${num(Math.round(range.mid.prod / 100) * 100, L)} kWh`],
    ['Kosten nach Förderung', chfSpan(range.net, L)], ['Amortisation', paybackText(range.payback, L).short + ' Jahre'], ['Verbrauch', `${num(consVal, L)} kWh`], ['Speicher', battery ? `${battery} kWh` : 'ohne'],
    ['Wärmepumpe', hpUse === 'neu' ? 'kommt dazu' : hpUse === 'basis' ? 'schon im Verbrauch' : 'nein'], ['Elektroauto', evUse === 'neu' ? 'kommt dazu' : evUse === 'basis' ? 'schon im Verbrauch' : 'nein'],
    ['Gebäude', range.flags.business ? 'Betrieb' : building === 'mfh' ? 'Mehrfamilienhaus' : 'Einfamilienhaus'], ['Inbetriebnahme', periode === 'offen' ? 'offen' : periode === 'bis' ? 'bis 31.3.2027' : 'ab 1.4.2027'],
  ] } : null);
  if (phase === 'addr') {
    return (
      <div class="ec sc" id="sc-top">
        <div class="ec-flow fase fase--lg">
          <ol class="ec-steps sc-steps" aria-label={t.steps[0]}>
            {t.steps.map((s, i) => <li class={i === 0 ? 'is-now' : ''} aria-current={i === 0 ? 'step' : undefined}><span>{i + 1}</span><em>{s}</em></li>)}
          </ol>
          <div class="ec-pane">
            <h2 class="ec-q">{t.addrTitle}</h2>
            <p class="ec-lead">{t.addrLead}</p>
            <AddressSearch lang={L} id="sc-addr" onPick={pickAddress} initial={hit?.label} prefill={prefill} />
            {roofState === 'loading' && <p class="tl-msg" role="status"><span class="tl-spin" />{t.loading}</p>}
            {roofState === 'error' && <p class="tl-msg" role="alert">{t.error}</p>}
            {roofState === 'none' && <p class="tl-msg" role="status">{analysis?.building?.year && analysis.building.year >= 2015 ? t.neubau(analysis.building.year) : t.noRoof}</p>}
            {roofState === 'ok' && analysis?.outdated && <p class="tl-msg" role="status">{t.outdated(analysis.outdated.data, analysis.outdated.built)}</p>}
            {roofState === 'ok' && analysis && !analysis.outdated && (
              <>
                {schutzTxt && <p class="tl-msg" role="status"><strong>{schutzTxt}</strong></p>}
                {analysis.bestand ? (
                  // Prüfung 30.12.2026: bestehende Anlage laut Bundesregister → keine neue Vollbelegung, persönlich prüfen
                  <>
                    <BestandBox lang={L} kw={num(analysis.bestand.kw, L, 1)} kwNum={analysis.bestand.kw} seit={analysis.bestand.seit} adresse={hit?.label} egid={hit?.egid} quelle="solarrechner"
                      onManual={() => { start(); setManual(true); setPhase('calc'); }} />
                    <RoofMap lang={L} faces={analysis.faces} selected={selected} onToggle={toggleFace} modules={[]} scan={scan} />
                  </>
                ) : (
                  <>
                    {roofRange}
                    <RoofMap lang={L} faces={analysis.faces} selected={selected} onToggle={toggleFace} modules={sum?.moduleRects ?? []} scan={scan} vorbehalt={false} blocked={scan.mask?.blocked} perFace={sum?.perFace} />
                    <RoofFaces faces={analysis.faces} selected={selected} onToggle={toggleFace} opts={{ blocked: scan.mask?.blocked }} perFace={sum?.perFace} grob={!!scan.mask?.uncertain} />
                    {!(sum && sum.kwp > 0) && <p class="tl-err" role="alert">{t.noneSelected}</p>}
                  </>
                )}
              </>
            )}
            <div class="ec-nav">
              {roofState === 'ok' && !analysis?.outdated && analysis?.bestand ? null
                : roofState === 'ok' && !analysis?.outdated
                ? <button type="button" class="btn" disabled={!(sum && sum.kwp > 0)} onClick={() => { setManual(false); setPhase('calc'); }}>{t.next}</button>
                : (roofState === 'error' || roofState === 'none' || !!analysis?.outdated) && <button type="button" class="btn" onClick={() => { setManual(true); setPhase('calc'); }}>{t.manualGo2}</button>}
              {roofState !== 'error' && roofState !== 'none' && !analysis?.outdated && !analysis?.bestand && (
                <button type="button" class="ec-skip" onClick={() => { start(); setManual(true); setPhase('calc'); }}>{t.manualGo}</button>
              )}
            </div>
            <aside class="sc-exist">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="6" y="4" width="12" height="17" rx="1" /><path d="M10 2h4" /><path d="m12.8 8-2.6 4.5h3.6L11.2 17" /></svg>
              <div>
                <b>{t.existTitle}</b>
                <p>{t.existText}</p>
                <a class="link" href={href('service', L)}>{t.existLink} →</a>
              </div>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Schritt 2: Verbrauch & Ergebnis ----------
  const r = range;
  const pt = r ? paybackText(r.payback, L) : null;
  const score = r ? independenceScore({ autarky: r.mid.autarky, pv: true, fossilHeating: !hp, ev, battery: battery > 0 }) : 0;
  // Halora: weitere Leistungen aus dem Einstieg der Startseite (?mit=wp,klima,dach) gehen mit zur Offerte
  const mehr = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mit') || '' : '').split(',').filter((m) => ['wp', 'klima', 'dach'].includes(m)) as Interest[];
  const interest: Interest[] = [...(battery > 0 ? ['pv', 'speicher'] : ['pv']) as Interest[], ...mehr];
  const params: LeadParams = {
    interest, adresse: useRoof || analysis?.bestand ? hit?.label : undefined, egid: useRoof || analysis?.bestand ? hit?.egid : undefined, bestand_kw: analysis?.bestand && hit ? analysis.bestand.kw : undefined,
    flaeche: useRoof ? Math.round(sum!.roofArea) : mode === 'area' ? area : undefined,
    kwp: r ? Math.round(r.mid.kwp * 10) / 10 : kwp, ertrag: r ? Math.round(r.mid.prod) : undefined,
    // gleicher Verbrauch wie im Bericht: Haushalt plus neue Wärmepumpe und neues E-Auto
    verbrauch: Math.round(load), haushalt: consVal, waermepumpe: hpUse !== 'nein' ? hpUse : undefined, eauto: evUse !== 'nein' ? evUse : undefined,
    speicher: battery || undefined, heizung: hpUse !== 'nein' ? 'wp' : undefined, quelle: 'solarrechner',
  };
  const tb = r ? scenarioTable(r, L) : null;
  // Bestehende Anlage (Prüfung 30.12.2026): Register → kein Dachweg, nur «Ohne Dach nach Verbrauch» mit Hinweis; sonst Angabe des Kunden
  const bestandTxt = analysis?.bestand && hit ? t.bestandManual(num(analysis.bestand.kw, L, 1), analysis.bestand.seit)
    : useRoof && pvDa === 'ja' ? t.bestandKunde : undefined;
  const gt = grossText(L);
  const ind = r?.flags.indikativ ? indikativText(L, r.mid.kwp) : null;
  const buildReport = () => buildSolarReport({
    lang: L, tool: 'solarrechner', range: r!, assumptions, notices, offerUrl: offerUrl(L, params),
    address: useRoof ? hit?.label : undefined, canton: hit?.canton,
    roof: useRoof && analysis ? roofImageFromAnalysis(analysis.faces, selected, scan.mask?.uncertain ? [] : sum!.moduleRects, sum!.imageShift, sizing === 'need' ? kwp / KWP_PER_MODULE : undefined, sum!.moduleGroups) : undefined,
    roofText: useRoof ? (scan.mask?.uncertain ? (L === 'de' ? 'Grobe Schätzung (Lage auf dem Luftbild nicht eindeutig): ' : 'Estimation grossière (position sur l’image incertaine) : ') : '') + (sizing === 'need' && kwp < sum!.kwp - 0.01
      ? t.roofTextNeed(num(Math.round(kwp / KWP_PER_MODULE), L), num(kwp, L, 1), num(sum!.modules, L), Math.round(kwp / KWP_PER_MODULE) === 1)
      : t.roofText(num(sum!.modulesLow, L), num(sum!.modules, L), num(sum!.kwpLow, L, 1), num(sum!.kwp, L, 1))) : undefined,
    bestandText: bestandTxt,
    consumption: load, battery, extraKpis: [{ label: t.scoreKpi, value: `${score} / 100` }],
    storage: storage ?? undefined,
    daten: {
      egid: useRoof ? hit?.egid : undefined, gebaeude: building, haushalt_kwh: consVal, waermepumpe: hpUse, eauto: evUse, speicher_kwh: battery,
      module: Math.round((r?.mid.kwp ?? 0) / KWP_PER_MODULE), dachflaeche_m2: useRoof && sum ? Math.round(sum.roofArea) : undefined,
      auslegung: useRoof ? sizing : undefined, ertragsquelle: useRoof ? 'dach' : 'eingabe',
      bestehende_anlage: useRoof ? (pvDa || undefined) : undefined, bestehende_anlage_register_kw: useRoof ? analysis?.bestand?.kw : undefined,
    },
  });

  return (
    <div class="tl-calc sc" id="sc-top">
      <form class="tl-in fase fase--lg" onSubmit={(e) => e.preventDefault()} aria-label={t.inputs}>
        <h2 class="tl-in__h">{t.inputs}</h2>
        {useRoof ? (
          <div class="sc-roofbox">
            <p class="tl-label">{t.roofBox}</p>
            <p class="sc-roofbox__addr">{hit?.label}</p>
            <p class="sc-roofbox__val"><b>{num(sum!.kwpLow, L, 1)}–{num(sum!.kwp, L, 1)} {u}</b> · {num(clampY(sum!.yieldPerKwp), L)} kWh/{u}</p>
            <p class="sc-roofbox__act">
              <button type="button" class="ec-skip" onClick={() => setPhase('addr')}>{t.roofChange}</button>
              <button type="button" class="ec-skip" onClick={() => { setRoofState('idle'); setAnalysis(null); setHit(null); setPhase('addr'); }}>{t.otherAddr}</button>
            </p>
            <Seg name="sc-sizing" label={t.sizing} value={sizing} options={t.sizingOpts} onChange={setSizing} />
            {sizing === 'need' && <p class="tl-hint">{t.sizingHint(num(Math.round(kwp / KWP_PER_MODULE), L), num(kwp, L, 1), Math.round(kwp / KWP_PER_MODULE) === 1)}</p>}
            {sizing === 'roof' && sum!.kwp > 2 * need && <p class="tl-hint">{t.sizingTip(num(planRoof(sum!, Math.min(Math.max(1, Math.round(needRaw / KWP_PER_MODULE)), sum!.modules)).kwp, L, 1))}</p>}
          </div>
        ) : (
          <>
            <Seg name="sc-mode" label={t.mode} value={mode} options={t.modes} onChange={setMode} />
            {mode === 'kwp'
              ? <NumField id="sc-kwp" label={t.kwp} value={kwpIn} onChange={setKwpIn} unit={u} min={0.5} max={2000} step={0.5} />
              : <NumField id="sc-area" label={t.area} value={area} onChange={setArea} unit="m²" min={3} max={10000} hint={t.areaHint(num(kwp, L, 1))} />}
            <NumField id="sc-yield" label={t.yield} value={yieldIn} onChange={setYieldIn} unit={`kWh/${u}`} min={600} max={1400} hint={t.yieldHint} />
            <button type="button" class="ec-skip sc-toaddr" onClick={() => { setManual(false); setPhase('addr'); }}>{t.toAddr}</button>
          </>
        )}
        <Seg name="sc-building" label={t.building} value={building} options={t.buildingOpts} onChange={(b) => {
          // Betrieb: die Haushalts-Vorgabe 4'500 kWh passt nicht, also leeren und nachfragen; eigene Angaben bleiben
          if (!consSelbst.current) setCons(b === 'betrieb' ? null : 4500);
          setBuilding(b);
        }} />
        <NumField id="sc-cons" label={t.cons} value={cons} onChange={(n) => { consSelbst.current = true; setCons(n); }} onEmpty={() => { consSelbst.current = false; setCons(null); }} unit="kWh" min={0} max={5000000} placeholder={building === 'betrieb' ? t.consPh : undefined} hint={building === 'betrieb' ? t.consHintBiz : t.consHint} />
        <p class="tl-label">{t.useLead}</p>
        <Seg name="sc-hp" label={t.hp} value={hpUse} options={t.useOpts} onChange={setHpUse} />
        <Seg name="sc-ev" label={t.ev} value={evUse} options={t.useOpts} onChange={setEvUse} />
        <Seg name="sc-bat" label={t.battery} value={bat} options={BATT.map((b) => [b, b === '0' ? t.none : `${num(Number(b), L, 1)} kWh`] as [typeof b, string])} onChange={setBat} />
        {building !== 'betrieb' && <Toggle label={t.existing} checked={existing} onChange={setExisting} />}
        {useRoof && <Seg name="sc-pvda" label={t.pvDa} value={pvDa} options={t.pvDaOpts} onChange={setPvDa} />}
        <Seg name="sc-periode" label={t.periode} value={periode} options={t.periodeOpts} onChange={setPeriode} />
        <p class="tl-hint">{t.periodeHint}</p>
        <TariffFields lang={L} idPrefix="sc" price={effPrice} std={stdPrice} business={isBiz} feedIn={feedIn} onPrice={(v) => setPrice(Math.abs(v - stdPrice) < 1e-6 ? SOLAR.price : v)} onFeedIn={setFeedIn} />
      </form>

      <div class="tl-out" aria-live="polite">
        {r && r.flags.gross ? (
          // über SOLAR.grossKwp (1'000 kWp) nur Dachpotenzial und Jahresertrag, keine Preise (Entscheid Chris 30.12.2026)
          <>
            <div class="tl-out__hero fase fase--lg" id="sc-result" ref={heroRef}>
              <p class="eyebrow sc-eyebrow">{t.result} · {numSpan(r.kwp, L, 0, 1)} {u}
                <button type="button" class="sc-change tl-noprint" onClick={() => goTo('#sc-top')}>{t.change}</button></p>
              {bestandTxt && <p class="tl-msg" role="status"><strong>{bestandTxt}</strong></p>}
              {schutzTxt && <p class="tl-msg" role="status"><strong>{schutzTxt}</strong></p>}
              <dl class="tl-out__big">
                <Kpi big label={t.prod} value={numSpan(r.prod, L, 100)} unit="kWh" sub={t.perYear} />
                <Kpi big label={L === 'de' ? 'Anlagengrösse' : 'Taille'} value={numSpan(r.kwp, L, 0, 1)} unit={u} />
              </dl>
              <p class="sc-sum"><b>{gt.title}</b> · {gt.text}</p>
              <div class="sc-biz__row tl-noprint">
                <a class="btn" href={offerUrl(L, { ...params, quelle: 'solarrechner-gross-kauf', anliegen: 'kauf' })}><b>{t.bizBuy}</b><small>{t.bizBuySub}</small></a>
                <a class="btn btn--ghost" href={offerUrl(L, { ...params, quelle: 'solarrechner-gross-contracting', anliegen: 'contracting' })}><b>{t.bizContract}</b><small>{t.bizContractSub}</small></a>
              </div>
              <div class="sc-rep tl-noprint">
                <ReportButton lang={L} build={buildReport} label={t.repPdf} className="sc-rep__btn" />
              </div>
            </div>
            <HowCalculated lang={L} items={grossAssumptions(assumptions)} />
            <ResultNotices lang={L} items={notices} />
          </>
        ) : r && pt && tb ? (
          <>
            <div class="tl-out__hero fase fase--lg" id="sc-result" ref={heroRef}>
              <p class="eyebrow sc-eyebrow">{t.result} · {numSpan(r.kwp, L, 0, 1)} {u}
                <button type="button" class="sc-change tl-noprint" onClick={() => goTo('#sc-top')}>{t.change}</button></p>
              {bestandTxt && <p class="tl-msg" role="status"><strong>{bestandTxt}</strong></p>}
              {schutzTxt && <p class="tl-msg" role="status"><strong>{schutzTxt}</strong></p>}
              <dl class="tl-out__big">
                <Kpi big label={t.payback} value={r.payback.low === null ? `> ${ASSUMPTIONS.lifetime}` : pt.short} unit={t.years} sub={pt.mid} />
                {!r.flags.business && <Kpi big label={t.gain} value={chfSpan(r.gain, L)} />}
                <Kpi big label={t.net} value={chfSpan(r.net, L)} sub={r.flags.business ? (L === 'de' ? 'nach Förderung' : 'après subvention') : t.netSub} />
              </dl>
              <p class="sc-sum"><b>{t.payback}{L === 'fr' ? ' : ' : ': '}{pt.range}</b> · {pt.mid}</p>
              {ind && <p class="tl-msg" role="status"><strong>{ind.title}.</strong> {ind.text}</p>}
              <a class="btn tl-cta__main sc-offer tl-noprint" href={offerUrl(L, params)}>
                {useRoof ? t.ctaRoof : t.cta}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
              </a>
              <p class="sc-offer__note tl-noprint">{t.ctaNote}</p>
              {/* Bericht ohne Offerte: per E-Mail (PDF im Anhang) oder direkt als PDF */}
              <div class="sc-rep tl-noprint">
                <button type="button" class="sc-rep__btn" aria-expanded={mailOpen} onClick={() => setMailOpen((o) => !o)}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
                  {t.repMail}
                </button>
                <ReportButton lang={L} build={buildReport} label={t.repPdf} className="sc-rep__btn" />
              </div>
              {mailOpen && <div class="sc-rep__mail tl-noprint"><MailForm lang={L} id="sc-mail-top" build={buildReport} /></div>}
            </div>

            <section class="sc-pay" aria-label={t.payTitle}>
              <h3 class="tl-label">{t.payTitle}</h3>
              <dl>{costBreakdown(r, L).map((x) => (
                <div class={x.total ? 'is-total' : ''}><dt>{x.label}<small>{x.sub}</small></dt><dd>{x.value}</dd></div>
              ))}</dl>
            </section>

            {storage && (
              <section class="sc-pay sc-sto" aria-label={t.stoTitle}>
                <h3 class="tl-label">{t.stoTitle}</h3>
                <p class="tl-hint">{t.stoSub(num(storage.kwh, L, storage.kwh % 1 ? 1 : 0), battery > 0)}</p>
                <dl>{storageRows(storage, L).map((x) => (
                  <div class={x.total ? 'is-total' : ''}><dt>{x.label}<small>{x.sub}</small></dt><dd>{x.value}</dd></div>
                ))}</dl>
              </section>
            )}

            {(r.flags.small || r.flags.large || r.flags.noConsumption || r.flags.neverPays) && (
              <div class="tl-note sc-flags" role="note">
                {r.flags.neverPays && <p>{t.never}</p>}
                {r.flags.small && <p>{t.small}</p>}
                {r.flags.large && <p>{t.large}</p>}
                {r.flags.noConsumption && <p>{t.noCons}</p>}
              </div>
            )}

            <dl class="tl-kpis">
              <Kpi label={t.prod} value={numSpan(r.prod, L, 100)} unit="kWh" sub={t.perYear} />
              <Kpi label={t.self} value={pctSpan(r.selfShare, L)} />
              <Kpi label={t.autarky} value={pctSpan(r.autarky, L)} />
              <Kpi label={t.year1} value={chfSpan(r.year1, L, 10)} sub={t.year1Sub} />
              <Kpi label={r.flags.business ? (L === 'de' ? 'Investition exkl. MWST' : 'Investissement hors TVA') : t.invest} value={chfSpan(r.invest, L)} sub={t.investSub} />
              <Kpi label={t.pronovo} {...subsidyText(r, L)} />
              <Kpi label={t.tax} value={r.tax.high > 0 ? '− ' + chfSpan(r.tax, L) : '–'} sub={r.tax.high > 0 ? undefined : r.flags.business ? t.taxBiz : t.taxNone} />
              <Kpi label={t.co2} value={numSpan(r.co2, L, 0, 1)} unit="t" sub={t.perYear} />
            </dl>

            <CashChart series={r.mid.series} net={r.mid.net} payback={r.mid.payback} lang={L} title={t.chart} bandLabel={t.band}
              band={(() => {
                const a = [-r.scenarios.konservativ.net, ...r.scenarios.konservativ.series], b = [-r.scenarios.optimistisch.net, ...r.scenarios.optimistisch.series];
                return { low: a.map((v, i) => Math.min(v, b[i])), high: a.map((v, i) => Math.max(v, b[i])) };
              })()} />

            <div class="tl-table-wrap">
              <table class="tl-table">
                <caption>{t.compare}</caption>
                <thead><tr>{tb.head.map((c) => <th scope="col">{c}</th>)}</tr></thead>
                <tbody>{tb.rows.map((row) => <tr class={row.highlight ? 'is-on' : ''}>{row.cells.map((c, i) => (i === 0 ? <th scope="row">{c}</th> : <td data-label={tb.head[i]}>{c}</td>))}</tr>)}</tbody>
              </table>
              <p class="tl-table__note">{tb.note}</p>
            </div>

            <HowCalculated lang={L} items={assumptions} />
            <ResultNotices lang={L} items={notices} />

            <div class="tl-score">
              <Gauge value={score} label={t.score} size={200} />
              <p>{t.scoreNote}</p>
            </div>

            {(r.flags.business || r.mid.kwp >= SOLAR.businessKwp) && (
              <div class="sc-biz tl-noprint">
                <p class="tl-label">{r.flags.business ? t.bizTitle : t.bigTitle}</p>
                <p>{r.flags.business ? t.bizText : t.bigText}</p>
                <div class="sc-biz__row">
                  <a class="btn" href={offerUrl(L, { ...params, quelle: 'solarrechner-gewerbe-kauf', anliegen: 'kauf' })}><b>{t.bizBuy}</b><small>{t.bizBuySub}</small></a>
                  <a class="btn btn--ghost" href={offerUrl(L, { ...params, quelle: 'solarrechner-gewerbe-contracting', anliegen: 'contracting' })}><b>{t.bizContract}</b><small>{t.bizContractSub}</small></a>
                </div>
              </div>
            )}

            <OfferCta lang={L} label={useRoof ? t.ctaRoof : t.cta} params={params}>
              <div class="sc-cta2">
                <p>{t.cta2Text}</p>
                <a class="btn btn--ghost" href={offerUrl(L, { ...params, quelle: 'solarrechner-beratung' })}>{t.cta2}</a>
              </div>
              <div class="ec-sec tl-noprint">
                <MailForm lang={L} id="sc-mail" build={buildReport} />
                <ReportButton lang={L} build={buildReport} />
              </div>
            </OfferCta>


            <nav class="ec-deeper tl-noprint" aria-label={t.deeper}>
              <p class="tl-label">{t.deeper}</p>
              <ul>{t.deeperLinks.map(([k, l]) => <li><a href={href(k, L)}>{l} →</a></li>)}</ul>
            </nav>
          </>
        ) : (
          <div class="tl-note" role="status"><p>{cons == null ? t.consAsk : t.noneSelected}</p></div>
        )}
      </div>
      {r && pt && !r.flags.gross && !heroSeen && (
        <div class="sc-bar tl-noprint" role="region" aria-label={t.result}>
          <p><b>{r.payback.low === null ? `> ${ASSUMPTIONS.lifetime}` : pt.short} {t.years}</b><span>{chfSpan(r.net, L)} {t.barNet}</span></p>
          <button type="button" class="btn" onClick={() => goTo('#sc-result')}>{t.barShow}</button>
        </div>
      )}
    </div>
  );
}
