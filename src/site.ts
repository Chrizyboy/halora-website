// Zentrale Firmendaten – hier anpassen, wirkt auf allen Seiten.
export const firma = {
  name: 'Halora Energie', // nach Handelsregistereintrag: 'Halora Energie AG' (erst nach GO von Chris)
  // Inhaberin der Marke Halora Energie und Betreiberin der Website
  inhaber: { name: 'Voltavia GmbH', strasse: 'Luzernerstrasse 35', plz: '5630', ort: 'Muri AG', uid: 'CHE-341.860.042', vertretung: 'Andreas Meyer, Geschäftsführer' },
  strasse: 'Aarauerstrasse 7',
  plz: '5630',
  ort: 'Muri AG',
  mail: 'info@halora.ch',
  telefon: '056 675 87 45', // Hauptnummer (Teams-Zentrale, seit 23.12.2026); leer = kein Telefon auf der Website
  // Öffnungszeiten: Tage (0 = So … 6 = Sa), Blöcke [von, bis] in Minuten ab Mitternacht
  zeiten: [
    { tage: 'Mo–Do', d: [1, 2, 3, 4], bloecke: [[480, 720], [810, 1020]] },
    { tage: 'Fr', d: [5], bloecke: [[480, 720]] },
    { tage: 'Sa–So', d: [6, 0], bloecke: [] },
  ] as { tage: string; d: number[]; bloecke: [number, number][] }[],
  gebiet: 'ganze Deutschschweiz',
};

// Telefonlink international (tel:+4156…), damit er auch auf Handys mit ausländischer SIM funktioniert
export const telHref = (t: string = firma.telefon) => 'tel:+41' + t.replace(/\s/g, '').replace(/^0/, '');

export const leistungen = [
  { slug: 'photovoltaik', name: 'Photovoltaik', kurz: 'Solaranlagen mit Speicher, Ladestation und Energiemanagement. Auf, im oder an Ihrem Gebäude.', icon: 'pv' },
  { slug: 'waermepumpen', name: 'Wärmepumpen', kurz: 'Luft/Wasser oder Erdsonde. Heizungsersatz, auf Wunsch mit Rückbau der alten Öl- oder Gasheizung.', icon: 'wp' },
  { slug: 'klimaanlagen', name: 'Klimaanlagen', kurz: 'Leise Split-Geräte für Wohnräume, Büros und Gewerbe. Kühlen im Sommer, heizen in der Übergangszeit.', icon: 'klima' },
  { slug: 'dachsanierung', name: 'Dachsanierung', kurz: 'Steil- und Flachdach, Dämmung und Spenglerarbeiten. Auf Wunsch zusammen mit der Solaranlage.', icon: 'dach' },
] as const;

export const nav = [
  { href: '/foerderung/', label: 'Förderung' },
  { href: '/solarrechner/', label: 'Rechner' },
  { href: '/service/', label: 'Service' },
  { href: '/ueber-uns/', label: 'Über uns' },
  { href: '/kontakt/', label: 'Kontakt' },
];
