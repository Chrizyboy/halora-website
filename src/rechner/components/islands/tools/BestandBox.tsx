import { offerUrl } from '../../../lib/lead';

// Prüfung 30.12.2026: Steht laut Bundesregister (BFE) schon eine Solaranlage auf dem Gebäude, rechnen wir keine neue
// Belegung des ganzen Dachs. Der Kunde bekommt einen klaren Weg: Erweiterung oder Speicher persönlich prüfen lassen,
// oder ohne Dach nach Verbrauch weiterrechnen.
type Props = {
  lang: 'de' | 'fr';
  kw: string; // schon formatiert
  kwNum?: number;
  seit?: string | null;
  adresse?: string;
  egid?: string;
  quelle: string;
  onManual?: () => void;
};

const T = {
  de: {
    title: 'Auf diesem Dach steht schon eine Solaranlage',
    text: (kw: string, seit?: string | null) => `Laut Bundesregister ist hier eine Anlage mit ${kw} kW in Betrieb${seit ? ` (seit ${seit})` : ''}. Eine neue Belegung des ganzen Dachs rechnen wir darum nicht. Ob eine Erweiterung Platz hat oder ein Speicher sich lohnt, prüfen wir persönlich und kostenlos.`,
    ext: 'Erweiterung prüfen lassen',
    sto: 'Speicher anfragen',
    manual: 'Ohne Dach nach Verbrauch rechnen',
  },
  fr: {
    title: 'Ce toit porte déjà une installation solaire',
    text: (kw: string, seit?: string | null) => `Selon le registre fédéral, une installation de ${kw} kW est en service ici${seit ? ` (depuis ${seit})` : ''}. Nous ne calculons donc pas une nouvelle installation sur tout le toit. Si une extension est possible ou si une batterie est rentable, nous le vérifions personnellement et gratuitement.`,
    ext: 'Faire vérifier une extension',
    sto: 'Demander une batterie',
    manual: 'Calculer sans toit, selon la consommation',
  },
};

export default function BestandBox({ lang, kw, kwNum, seit, adresse, egid, quelle, onManual }: Props) {
  const t = T[lang];
  const base = { adresse, egid, bestand_kw: kwNum };
  return (
    <div class="tl-msg sc-bestand" role="status">
      <p><strong>{t.title}</strong></p>
      <p>{t.text(kw, seit)}</p>
      <p class="sc-bestand__act">
        <a class="btn btn-gold" href={offerUrl(lang, { ...base, interest: ['pv'], bestand: 'erweiterung', quelle: `${quelle}-bestand-erweiterung` })}>{t.ext}</a>
        <a class="btn btn--ghost" href={offerUrl(lang, { ...base, interest: ['speicher'], bestand: 'speicher', quelle: `${quelle}-bestand-speicher` })}>{t.sto}</a>
        {onManual && <button type="button" class="ec-skip" onClick={onManual}>{t.manual}</button>}
      </p>
    </div>
  );
}
