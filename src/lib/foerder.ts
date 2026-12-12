// Einmalvergütung Pronovo (Leistungsbeitrag, angebaute/freistehende Anlagen mit Eigenverbrauch).
// Quelle: Bundesrat 25.11.2026 / pronovo.ch – höhere Ansätze für Inbetriebnahme ab 1.4.2027.
// Massgeblich ist das Datum der Inbetriebnahme.
export const PRONOVO = {
  stichtag: '2027-04-01',
  bis: { auf: 360, in: 400, gross: 300 },   // CHF/kWp bis 31.3.2027 (unter 30 kWp / Indach unter 30 kWp / 30–100 kWp)
  ab: { auf: 400, in: 440, gross: 340 },    // CHF/kWp ab 1.4.2027
  stand: 'Dezember 2026',
};
export type Periode = 'bis' | 'ab';
export const eiv = (kwp: number, p: Periode = 'ab', indach = false) => {
  const s = PRONOVO[p];
  return Math.min(kwp, 30) * (indach ? s.in : s.auf) + Math.max(0, Math.min(kwp, 100) - 30) * s.gross;
};
export const chf = (n: number) => 'CHF ' + Math.round(n).toLocaleString('de-CH').replace(/['’]/g, '’');
