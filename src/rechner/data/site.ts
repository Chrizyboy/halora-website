// Halora-Anpassung für den übernommenen Solarrechner: Firmendaten und Links der Halora-Website.
import { firma } from '../../site';

export type Lang = 'de' | 'fr';

export const company = {
  name: firma.name,
  email: firma.mail,
  // Ein Standort; Telefon bleibt leer, bis Halora eine Nummer hat (dann wird es automatisch angezeigt)
  locations: [
    { id: 'muri', city: 'Muri', street: firma.strasse, zip: firma.plz, phone: firma.telefon },
  ],
};

export const tel = (phone: string) => 'tel:' + phone.replace(/\s/g, '');

export const routes = {
  home: '', offerte: 'offerte', solarrechner: 'solarrechner', foerderung: 'foerderung',
  datenschutz: 'datenschutz', kontakt: 'kontakt', service: 'service', photovoltaik: 'photovoltaik', waermepumpen: 'waermepumpen',
} as const;
export type RouteKey = keyof typeof routes;

export const href = (key: RouteKey, _lang?: Lang, hash = '') => {
  const slug = (routes as Record<string, string>)[key] ?? '';
  return `/${slug ? slug + '/' : ''}${hash ? '#' + hash : ''}`;
};
