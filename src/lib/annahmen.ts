// EINZIGE Quelle aller Rechner-Annahmen (Rechner-Prüfung Punkt 12): Förderung, Tarife, Preisstufen, Steuern.
// Jede Berechnung speichert ANNAHMEN.version mit (Bericht, Offert-Anfrage, gespeicherter Rechner-Bericht).
// Bei jeder Änderung: Wert + quelle + stand anpassen UND version auf das Datum der Änderung setzen.
import { PRONOVO } from './foerder';

export const ANNAHMEN = {
  version: '2026-12-30.1',
  stand: { de: 'Dezember 2026', fr: 'décembre 2026' },
  foerder: PRONOVO,
  tarife: {
    // Strompreis Bezug Haushalt, CHF/kWh INKL. MWST (das zahlt der Haushalt).
    // mittel = ElCom-Median 2027 H4 (4'500 kWh), Standardprodukt: 26,56 Rp. exkl. MWST × 1,081 = 28,7 Rp.
    // tief/hoch = Bandbreite für die Szenarien (Modellannahme)
    strom: { tief: 0.25, mittel: 0.287, hoch: 0.38 },
    // Strompreis Bezug Betrieb, CHF/kWh EXKL. MWST (Betriebe ziehen die MWST als Vorsteuer ab; Kosten darum ebenfalls exkl. MWST).
    // ElCom-Median 2027, Standardprodukt: C2 (30'000 kWh) 24,35 Rp., C3 (150'000 kWh) 23,97 Rp.; C2 bis 100'000 kWh, darüber C3
    betrieb: { c2: 0.2435, c3: 0.2397, grenzeKwh: 100000 },
    quelleStrom: 'ElCom, Median 2027, Standardprodukt (strompreis.elcom.admin.ch)',
    // Rückliefertarif CHF/kWh: ANNAHME (kein einheitlicher Tarif). 2026 gilt EnV Art. 12 Abs. 1bis, ab 1.1.2027 Art. 12a; massgebend ist der Netzbetreiber.
    rueckliefer: 0.07,
    rueckliefer_annahme: true,
    quelle: 'ElCom, Median 2027, Standardprodukt; Rückliefertarif: pvtarif.ch',
    stand: 'Dezember 2026',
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
    // Betriebe (Gebäudetyp Betrieb oder ab 50 kWp): Marktpreis statt eigener Staffel (Entscheid Chris 29.12.2026).
    // Kostenkurve Preisbeobachtungsstudie 2025, EnergieSchweiz/BFE (Planair, Bericht 3.8.2026), Aufdach, exkl. MWST, vor Förderung, ohne Speicher:
    // Anlagenpreis CHF = min(a1 × kW + b1, a2 × kW + b2). Werte über solar-guide.ch gelesen, Prüfung am Originalbericht (pubdb.bfe.admin.ch, Dok. 12694) offen.
    betrieb: {
      kurve: [[1628, 5278], [681, 76265]] as [number, number][],
      spanne100bis300: [907, 1597] as [number, number], // CHF/kWp, mittlere Hälfte der Anlagen 100–300 kW
      quelle: 'EnergieSchweiz/BFE, Preisbeobachtungsstudie 2025 (Planair, 3.8.2026)',
      // Haushalt: gleitender Übergang von der eigenen Staffel zur Kurve (Entscheid Chris 29.12.2026), kein Preissprung bei 50 kWp
      uebergang: [30, 50] as [number, number],
    },
    stand: 'Oktober 2026',
  },
  // Strompreisteuerung pro Jahr je Szenario (Vorschlag Prüfung 29.12.2026: 1 %, Varianten 0 und 2 %; Entscheid Chris mit dem «passt»).
  // Gilt nur für den eingesparten Netzstrom, die Rückvergütung bleibt ohne Teuerung.
  teuerung: { konservativ: 0, mittel: 0.01, optimistisch: 0.02, quelle: 'Annahme Halora (Prüfung 29.12.2026)' },
  // Eigenverbrauch Betrieb je Szenario als Faktor auf das Modell (energy.ts selfConsumption).
  // EnergieSchweiz (19 Betriebe, Abb. 22) zeigt bei Produktion ≈ Verbrauch eher 33 % statt der 45 % des Modells:
  // konservativ 0,73 (≈ 33 %), mittel 0,87 (≈ 39 %), optimistisch 1 (Modell). Werte offen bis zur Antwort von ChatGPT.
  betriebEigenverbrauch: { konservativ: 0.73, mittel: 0.87, optimistisch: 1, quelle: 'EnergieSchweiz, Messungen in 19 Betrieben (Abbildung 22); Modell Halora' },
  ertrag: {
    // Ertrag mit Adresse wie sonnendach.ch: kWh/kWp = mittlere Einstrahlung der Dachfläche × Performance Ratio
    performanceRatio: 0.8,
    bundWirkungsgrad: 0.2, // geo.admin: stromertrag = gstrahlung × 0,16 = × 0,20 × 0,80
    quelle: 'Bundesamt für Energie, sonnendach.ch (Performance Ratio 80 %)',
    stand: 'Dezember 2026',
  },
  neubau: {
    // Neubau (Chris 30.12.2026): Heizwärmebedarf am Grenzwert SIA 380/1:2016 für Wohnen EFH, Qh,li = 16 + 15 × Ath/AE,
    // mit Gebäudehüllzahl 1,6 (kompaktes Einfamilienhaus) = 40 kWh/m². Neubauten liegen meist darunter, darum eher zu hoch als zu tief.
    // Heizleistung am Grenzwert 25 W/m² (SIA 380/1, Kategorie Wohnen EFH). Mehrfamilienhaus und Betrieb vorerst gleich (Vorschlag, eher hoch).
    heizKwhM2: 40,
    heizWm2: 25,
    verteilung: 'Bodenheizung', // Neubauten haben fast immer Bodenheizung (Annahme, im Bericht genannt)
    quelle: 'SIA 380/1:2016 Grenzwerte Heizwärmebedarf und Heizleistung (EnDK, Vollzugshilfe MuKEn 2014)',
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
  mobil: {
    // E-Auto-Verbrauch ab Steckdose: rund 16 kWh/100 km Fahrzeugverbrauch plus rund 11 % Ladeverlust (TCS-Messung Heimladen 11 kW, Dezember 2025)
    kwhPro100: 18,
    quelle: 'TCS, Ladeverluste beim Heimladen (Dezember 2025); Fahrzeugverbrauch Richtwert',
    stand: 'Dezember 2026',
  },
  steuer: {
    grenzsteuersatz: 0.25, // nur Bestandsbauten, Privatpersonen; Abzug Bund entfällt ab 2029 (Eigenmietwert-Abschaffung)
    quelle: 'Annahme Halora (typischer Grenzsteuersatz Mittelland)',
    stand: 'Dezember 2026',
  },
} as const;

export const annahmenVersion = () => ANNAHMEN.version;
