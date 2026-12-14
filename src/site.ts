// Zentrale Firmendaten – hier anpassen, wirkt auf allen Seiten.
export const firma = {
  name: 'Halora Energie', // nach Handelsregistereintrag: 'Halora Energie AG' (erst nach GO von Chris)
  // Inhaberin der Marke Halora Energie und Betreiberin der Website
  inhaber: { name: 'Voltavia GmbH', strasse: 'Luzernerstrasse 35', plz: '5630', ort: 'Muri AG', uid: 'CHE-341.860.042', vertretung: 'Andreas Meyer, Geschäftsführer' },
  strasse: 'Aarauerstrasse 7',
  plz: '5630',
  ort: 'Muri AG',
  mail: 'info@halora.ch',
  telefon: '', // folgt – solange leer, wird kein Telefon angezeigt
  zeiten: [
    ['Mo–Do', '8.00–12.00 / 13.30–17.00'],
    ['Fr', '8.00–12.00'],
  ],
  gebiet: 'ganze Deutschschweiz',
};

export const leistungen = [
  { slug: 'photovoltaik', name: 'Photovoltaik', kurz: 'Solaranlagen mit Speicher, Ladestation und Energiemanagement – auf, im oder an Ihrem Gebäude.', icon: 'pv' },
  { slug: 'waermepumpen', name: 'Wärmepumpen', kurz: 'Luft/Wasser oder Erdsonde. Heizungsersatz inklusive Rückbau der alten Öl- oder Gasheizung.', icon: 'wp' },
  { slug: 'dachsanierung', name: 'Dachsanierung', kurz: 'Steil- und Flachdach, Dämmung und Spenglerarbeiten – auf Wunsch zusammen mit der Solaranlage.', icon: 'dach' },
  { slug: 'klimaanlagen', name: 'Klimaanlagen', kurz: 'Leise Split-Geräte für Wohnräume, Büros und Gewerbe. Kühlen im Sommer, heizen in der Übergangszeit.', icon: 'klima' },
] as const;

export const nav = [
  { href: '/foerderung/', label: 'Förderung' },
  { href: '/solarrechner/', label: 'Rechner' },
  { href: '/service/', label: 'Service' },
  { href: '/ueber-uns/', label: 'Über uns' },
  { href: '/kontakt/', label: 'Kontakt' },
];
