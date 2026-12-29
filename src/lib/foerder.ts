// Einmalvergütung Pronovo (Leistungsbeitrag, angebaute/freistehende Anlagen mit Eigenverbrauch).
// Quelle: Bundesrat 25.11.2026 / pronovo.ch – höhere Ansätze für Inbetriebnahme ab 1.4.2027.
// Massgeblich ist das Datum der Inbetriebnahme.
// Geprüft 29.12.2026: BFE-Mitteilung «Bundesrat erhöht Solarsubventionen» (25.11.2026) und EnFV Anhang 2.1 (AS 2026 762).
// Einmalvergütung erst ab 2 kWp (kleinere Anlagen erhalten nichts). Ab 100 kWp bleibt der Satz bei 250 CHF/kWp.
// Diese Datei ist die einzige Quelle für die Sätze: Rechner (energy.ts), Bericht und Förderseite lesen von hier.
export const PRONOVO = {
  stichtag: '2027-04-01',
  // Gerechnet wird immer als angebaute Anlage (Aufdach). Indach/integriert zahlt Pronovo unter 30 kWp mehr; das klären wir in der Offerte (Entscheid 29.12.2026: keine Zusatzfrage im Rechner).
  bis: { auf: 360, gross: 300, sehrGross: 250 },   // CHF/kWp bis 31.3.2027 (bis 30 kWp / 30–100 kWp / ab 100 kWp)
  ab: { auf: 400, gross: 340, sehrGross: 250 },    // CHF/kWp ab 1.4.2027
  minKwp: 2,
  stand: 'Dezember 2026',
  geprueft: '29.12.2026',
  quelle: 'Bundesrat 25.11.2026, EnFV Anhang 2.1 (AS 2026 762), pronovo.ch',
};
export type Periode = 'bis' | 'ab';
export const eiv = (kwp: number, p: Periode = 'ab') => {
  if (!(kwp >= PRONOVO.minKwp)) return 0;
  const s = PRONOVO[p];
  return Math.min(kwp, 30) * s.auf + Math.max(0, Math.min(kwp, 100) - 30) * s.gross + Math.max(0, kwp - 100) * s.sehrGross;
};
export const chf = (n: number) => 'CHF ' + Math.round(n).toLocaleString('de-CH').replace(/['’]/g, '’');
