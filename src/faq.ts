// Häufige Fragen je Seite, an einer Stelle: die Seiten zeigen sie (mit FAQ-Schema), /llms.txt gibt sie an KI-Assistenten weiter.
export const FAQ = {
  start: [
    { q: 'Was kostet die Erstberatung?', a: 'Nichts. Wir schauen das Gebäude an und besprechen, was sinnvoll ist. Danach erhalten Sie eine Offerte zum Fixpreis.' },
    { q: 'Braucht es für eine Solaranlage eine Baubewilligung?', a: 'Meist genügt eine Meldung an die Gemeinde. Bei Schutzobjekten oder in Kernzonen braucht es eine Bewilligung. Beides übernehmen wir.' },
    { q: 'Welche Förderbeiträge gibt es?', a: 'Für Solaranlagen die Einmalvergütung des Bundes, für Heizung und Dämmung Beiträge von Kanton und Gemeinde. Wir reichen die Gesuche ein.' },
    { q: 'Welche Gewährleistung habe ich auf meine Anlage?', a: 'Nach Obligationenrecht fünf Jahre ab Abnahme. Mängel melden Sie innert 60 Tagen, nachdem Sie sie entdeckt haben. Herstellergarantien stehen in der Offerte.' },
    { q: 'Wie schnell melden Sie sich?', a: 'Innert eines Arbeitstags. Wir vereinbaren dann einen Termin für die kostenlose Erstberatung bei Ihnen vor Ort.' },
  ],
  photovoltaik: [
    { q: 'Wie gross sollte meine Solaranlage sein?', a: 'So gross wie Ihr Verbrauch, nicht so gross wie das Dach. Faustregel: rund 1,15 kWp pro 1’000 kWh Jahresverbrauch. Überschuss ins Netz bringt kaum noch etwas.' },
    { q: 'Wie viel Strom produziert eine Anlage?', a: 'Im Mittelland rund 900 bis 1’100 kWh pro kWp und Jahr. Der Solarrechner zeigt den Wert für Ihr Dach.' },
    { q: 'Braucht es eine Baubewilligung?', a: 'Meist genügt eine Meldung an die Gemeinde. Bei Schutzobjekten oder in Kernzonen braucht es eine Bewilligung. Beides übernehmen wir.' },
    { q: 'Lohnt sich ein Batteriespeicher?', a: 'Mit einem Speicher nutzen Sie den Sonnenstrom auch am Abend. Wir rechnen beide Varianten offen gegeneinander.' },
    { q: 'Wie lange dauert die Montage?', a: 'Beim Einfamilienhaus zwei bis drei Tage auf dem Dach. Vom Auftrag bis zum Betrieb vergehen einige Wochen.' },
  ],
  waermepumpen: [
    { q: 'Funktioniert eine Wärmepumpe im Altbau?', a: 'Meistens ja. Entscheidend sind Wärmebedarf und Vorlauftemperatur. Das prüfen wir bei der Erstberatung.' },
    { q: 'Kann ich meine Radiatoren behalten?', a: 'Oft ja. Wo nötig, ersetzen wir einzelne Heizkörper.' },
    { q: 'Ist eine Luft/Wasser-Wärmepumpe laut?', a: 'Moderne Geräte sind leise. Den Standort planen wir nach den Lärmvorschriften.' },
    { q: 'Luft/Wasser oder Erdsonde?', a: 'Die Erdsonde ist effizienter, aber teurer und bewilligungspflichtig. Wir vergleichen beide für Ihr Haus.' },
    { q: 'Wie lange dauert der Umbau?', a: 'Meist wenige Tage, wenn nötig mit Notheizung.' },
  ],
  klimaanlagen: [
    { q: 'Braucht es eine Bewilligung?', a: 'Oft ja, wegen Fassade und Lärm. Gesuch und Lärmschutznachweis übernehmen wir.' },
    { q: 'Wie laut ist ein Split-Gerät?', a: 'Innen kaum hörbar. Das Aussengerät planen wir nach den Lärmvorschriften.' },
    { q: 'Wie viel Strom braucht es?', a: 'Für einen Schlafraum wenige hundert kWh pro Sommer.' },
    { q: 'Geht das in einer Mietwohnung?', a: 'Nur mit schriftlicher Zustimmung von Vermieter oder STWEG.' },
  ],
  dachsanierung: [
    { q: 'Wann muss ein Dach saniert werden?', a: 'Bei feuchten Stellen, porösen Ziegeln oder nach 30 bis 40 Jahren. Wir prüfen vor Ort, ob eine Reparatur genügt.' },
    { q: 'Dach und Solaranlage zusammen?', a: 'Meistens ja. Gerüst und Bewilligung fallen nur einmal an.' },
    { q: 'Wer führt die Arbeiten aus?', a: 'Unser fester Dachpartner. Planung und Verantwortung liegen bei Halora.' },
    { q: 'Gibt es Förderung?', a: 'Für die Dämmung zahlt der Kanton pro Quadratmeter. Das Gesuch reichen wir vor Baubeginn ein.' },
    { q: 'Wie lange dauert es?', a: 'Beim Einfamilienhaus zwei bis vier Wochen, immer witterungsgeschützt.' },
  ],
  foerderung: [
    { q: 'Muss ich die Förderung selbst beantragen?', a: 'Nein. Wir reichen die Gesuche ein, Sie unterschreiben nur.' },
    { q: 'Sind die Beträge garantiert?', a: 'Nein. Verbindlich ist erst die Zusage der Förderstelle.' },
    { q: 'Gehört die Einmalvergütung mir?', a: 'Ja, sie geht an die Eigentümer der Anlage.' },
  ],
  service: [
    { q: 'Warten Sie auch Anlagen, die Sie nicht selbst gebaut haben?', a: 'Ja. Beim ersten Termin prüfen wir den Zustand.' },
    { q: 'Was passiert bei einer Störung?', a: 'Schreiben Sie uns. Wir melden uns innert eines Arbeitstags.' },
    { q: 'Kann ich ein Abo kündigen?', a: 'Ja, jeweils auf Ende Jahr.' },
  ],
  solarrechner: [
    { q: 'Wie genau ist der Rechner?', a: 'Er gibt eine gute erste Orientierung und zeigt deshalb Bandbreiten statt einer Scheinpräzision. Ertrag, Eigenverbrauch und Preise hängen von Ihrem Dach, Ihrem Verbrauch und Ihrem Netzbetreiber ab. Verbindlich rechnen wir nach der kostenlosen Besichtigung.' },
    { q: 'Woher stammen die Dachdaten?', a: 'Aus sonnendach.ch, dem Solarkataster des Bundesamts für Energie. Das Luftbild ist von swisstopo. Darauf zeigen wir die mögliche Modulbelegung für Ihre Dachflächen.' },
    { q: 'Welche Förderung ist eingerechnet?', a: 'Die voraussichtliche Einmalvergütung des Bundes (Pronovo). Kantonale und kommunale Beiträge sind nicht eingerechnet. Das Fördergesuch übernehmen wir für Sie.' },
    { q: 'Warum ist der Eigenverbrauch so wichtig?', a: 'Selbst genutzter Solarstrom ersetzt Strom aus dem Netz, der deutlich teurer ist als die Rückvergütung für eingespeisten Strom. Jede selbst genutzte Kilowattstunde ist deshalb mehr wert.' },
    { q: 'Welchen Strompreis soll ich eintragen?', a: 'Den Preis pro Kilowattstunde aus Ihrer Stromrechnung, inklusive Netznutzung und Abgaben. Die Tarife Ihrer Gemeinde finden Sie auch auf strompreis.elcom.admin.ch.' },
  ],
} satisfies Record<string, { q: string; a: string }[]>;
