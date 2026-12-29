// EINZIGE Quelle aller Rechner-Annahmen (Rechner-Prüfung Punkt 12): Förderung, Tarife, Preisstufen, Steuern.
// Jede Berechnung speichert ANNAHMEN.version mit (Bericht, Offert-Anfrage, gespeicherter Rechner-Bericht).
// Bei jeder Änderung: Wert + quelle + stand anpassen UND version auf das Datum der Änderung setzen.
import { PRONOVO } from './foerder';

export const ANNAHMEN = {
  version: '2026-12-29.2',
  stand: { de: 'Dezember 2026', fr: 'décembre 2026' },
  foerder: PRONOVO,
  tarife: {
    // Strompreis Bezug Haushalt, CHF/kWh inkl. MWST. mittel = CH-Mittelwert der Eturnity-Offerten 2026, tief/hoch = Bandbreite
    strom: { tief: 0.25, mittel: 0.272, hoch: 0.38 },
    // Rückliefertarif CHF/kWh (ab 2026 Mindestvergütung nach Netzbetreiber, Richtwert)
    rueckliefer: 0.07,
    quelle: 'Eturnity-Offerten 2026 (CH-Mittelwert), ElCom-Tarife 2026, pvtarif.ch',
    stand: 'Oktober 2026',
  },
  preise: {
    // PV-Preis CHF/kWp exkl. MWST nach Anlagengrösse: Mediane aus 85 Offerten 12/2025 bis 10/2026, geglättet
    pvProKwp: [
      [4, 3000], [7, 2330], [10, 1950], [13, 1770], [16.5, 1680], [22, 1540], [30, 1380], [45, 1110], [76, 700], [180, 630], [400, 600],
    ] as [number, number][],
    speicherProKwh: 310, // inkl. Montage und MWST
    speicherFix: 2750,
    mwst: 0.081,
    quelle: '85 PV-Offerten und 61 Speicher-Offerten 12/2025 bis 10/2026',
    stand: 'Oktober 2026',
  },
  ertrag: {
    // Ertrag mit Adresse wie sonnendach.ch: kWh/kWp = mittlere Einstrahlung der Dachfläche × Performance Ratio
    performanceRatio: 0.8,
    bundWirkungsgrad: 0.2, // geo.admin: stromertrag = gstrahlung × 0,16 = × 0,20 × 0,80
    quelle: 'Bundesamt für Energie, sonnendach.ch (Performance Ratio 80 %)',
    stand: 'Dezember 2026',
  },
  heizungErsatz: {
    // Vergleich (Rechner-Prüfung Punkt 16): was ein Ersatz der alten Heizung durch das gleiche System kosten würde,
    // CHF inkl. MWST und Montage, Einfamilienhaus. Öl inkl. Tankrevision und Kaminanpassung.
    // Achtung: in vielen Kantonen (MuKEn 2014) ist ein reiner Öl/Gas-Ersatz nur mit 10 % erneuerbarem Anteil oder Standardlösung erlaubt.
    Öl: [20000, 28000] as [number, number],
    Gas: [15000, 22000] as [number, number],
    quelle: 'Richtwert Halora, Bestätigung durch die Geschäftsleitung offen',
    bestaetigt: false,
    stand: 'Dezember 2026',
  },
  steuer: {
    grenzsteuersatz: 0.25, // nur Bestandsbauten, Privatpersonen; Abzug Bund entfällt ab 2029 (Eigenmietwert-Abschaffung)
    quelle: 'Annahme Halora (typischer Grenzsteuersatz Mittelland)',
    stand: 'Dezember 2026',
  },
} as const;

export const annahmenVersion = () => ANNAHMEN.version;
