// PDF «Ihre Anfrage» (1–2 Seiten A4): geht an die Kundin/den Kunden UND an info@,
// damit das Team genau dasselbe Dokument sieht wie die Kundschaft. Läuft auf dem Server (pdf-lib).
import { firma } from '../site';

// Helvetica (WinAnsi) kennt keine Zeichen wie ≈ oder Emojis: vorher ersetzen, sonst bricht pdf-lib ab.
const sauber = (s: unknown) => String(s ?? '')
  .replace(/≈/g, 'ca.').replace(/[‐‑‒—]/g, '–').replace(/[“”„]/g, '"').replace(/[‘‚]/g, "'")
  .replace(/[^\n\x20-\x7E\xA0-\xFF’–·•€]/g, '');

const uhr = (m: number) => `${Math.floor(m / 60)}${m % 60 ? '.' + String(m % 60).padStart(2, '0') : ''}`;
export const oeffnungszeiten = () => firma.zeiten.filter((z) => z.bloecke.length).map((z) => `${z.tage} ${z.bloecke.map(([a, b]) => `${uhr(a)}–${uhr(b)}`).join(' und ')} Uhr`).join(', ');

export type AnfragePdf = {
  id: string;
  zeilen: [string, string][]; // Angaben der Kundin/des Kunden (ohne Herkunft/Quelle)
  details?: string; // Antworten aus dem Assistenten und Werte aus dem Rechner, eine pro Zeile
  nachricht?: string;
  dateien?: string[];
};

export async function anfragePdf(a: AnfragePdf): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Ihre Anfrage ${a.id}`); doc.setAuthor(firma.name); doc.setCreator(firma.name);
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  const INK = rgb(0.067, 0.067, 0.067), MUT = rgb(0.42, 0.42, 0.42), LINE = rgb(0.87, 0.87, 0.87), GOLD = rgb(0.91, 0.64, 0.09), HELL = rgb(0.965, 0.965, 0.97);
  const W = 595.28, H = 841.89, M = 52, COL = 150;
  let pg = doc.addPage([W, H]); let y = H - M;

  const txt = (s: string, x: number, yy: number, o: { f?: any; s?: number; c?: any } = {}) => pg.drawText(sauber(s), { x, y: yy, font: o.f || F, size: o.s || 10, color: o.c || INK });
  const wrap = (s: string, size: number, max: number, f = F) => {
    const out: string[] = [];
    for (const absatz of sauber(s).split('\n')) {
      let line = '';
      for (const w of absatz.split(' ')) { const t = line ? line + ' ' + w : w; if (f.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = w; } else line = t; }
      out.push(line);
    }
    return out;
  };
  const fuss = () => {
    pg.drawLine({ start: { x: M, y: M + 20 }, end: { x: W - M, y: M + 20 }, thickness: 0.6, color: LINE });
    txt(`${firma.name} · ${firma.strasse} · ${firma.plz} ${firma.ort} · ${firma.telefon ? firma.telefon + ' · ' : ''}${firma.mail} · halora.ch`, M, M + 6, { s: 8, c: MUT });
  };
  const need = (h: number) => { if (y - h < M + 36) { fuss(); pg = doc.addPage([W, H]); y = H - M; } };
  const titel = (s: string) => { need(40); y -= 14; txt(s, M, y, { f: B, s: 12 }); y -= 8; pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: GOLD }); y -= 14; };
  const zeile = (l: string, v: string) => {
    const ls = wrap(v, 10, W - 2 * M - COL), ll = l ? wrap(l, 9.5, COL - 12) : [];
    const n = Math.max(ls.length, ll.length);
    need(n * 14 + 6);
    ll.forEach((t, i) => txt(t, M, y - i * 14, { s: 9.5, c: MUT }));
    ls.forEach((t, i) => txt(t, M + COL, y - i * 14, { s: 10 }));
    y -= n * 14 + 6;
  };

  // Kopf: Wortmarke mit Sonnen-o, rechts Titel und Datum
  const s = 26; let x = M;
  txt('hal', x, y - s, { s }); x += F.widthOfTextAtSize('hal', s) + 1;
  pg.drawCircle({ x: x + 8, y: y - s + 7, size: 6.6, borderColor: INK, borderWidth: 2.4 }); pg.drawCircle({ x: x + 8, y: y - s + 7, size: 2.6, color: GOLD });
  txt('ra', x + 17, y - s, { s }); txt('ENERGIE', M + 1, y - s - 13, { s: 6.5, c: MUT });
  const datum = new Date().toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' });
  txt('Ihre Anfrage', W - M - B.widthOfTextAtSize('Ihre Anfrage', 16), y - 18, { f: B, s: 16 });
  const nr = `Nr. ${a.id} · ${datum}`;
  txt(nr, W - M - F.widthOfTextAtSize(nr, 9), y - 32, { s: 9, c: MUT });
  y -= 78;

  // Einleitung
  for (const t of wrap('Vielen Dank für Ihr Vertrauen. Hier finden Sie alle Angaben, die Sie uns geschickt haben. Bitte prüfen Sie sie kurz. Fehlt etwas, antworten Sie einfach auf unser Mail.', 10.5, W - 2 * M)) { txt(t, M, y, { s: 10.5 }); y -= 15; }
  y -= 4;

  titel('Ihre Angaben');
  a.zeilen.filter(([, v]) => v).forEach(([l, v]) => zeile(l, v));

  const det = sauber(a.details || '').split('\n').map((t) => t.trim()).filter(Boolean);
  if (det.length) {
    titel('Ihr Vorhaben');
    for (const d of det) {
      const i = d.indexOf(': ');
      if (i > 0 && i < 70) zeile(d.slice(0, i), d.slice(i + 2)); else zeile('', d);
    }
  }
  if (a.nachricht) { titel('Ihre Nachricht'); for (const t of wrap(a.nachricht, 10, W - 2 * M)) { need(14); txt(t, M, y); y -= 14; } y -= 4; }
  if (a.dateien?.length) zeile('Ihre Dateien', a.dateien.join(', '));

  // So geht es weiter (helle Box)
  const schritte = ['Wir melden uns innert eines Arbeitstags und vereinbaren einen Termin.', 'Kostenlose Erstberatung bei Ihnen vor Ort.', 'Sie erhalten eine Offerte zum Fixpreis, die Förderung beantragen wir für Sie.'];
  const boxH = 136;
  need(boxH + 14); y -= 10;
  pg.drawRectangle({ x: M, y: y - boxH, width: W - 2 * M, height: boxH, color: HELL });
  txt('So geht es weiter', M + 16, y - 22, { f: B, s: 11 });
  schritte.forEach((t, i) => {
    const yy = y - 44 - i * 17;
    pg.drawCircle({ x: M + 23, y: yy + 3.5, size: 7, color: GOLD });
    txt(String(i + 1), M + 20.3, yy, { f: B, s: 9 });
    txt(t, M + 38, yy, { s: 10 });
  });
  pg.drawLine({ start: { x: M + 16, y: y - 98 }, end: { x: W - M - 16, y: y - 98 }, thickness: 0.6, color: LINE });
  txt('Fragen?', M + 16, y - 114, { f: B, s: 10 });
  txt(`${firma.telefon ? 'Telefon ' + firma.telefon + ' · ' : ''}${firma.mail} · ${oeffnungszeiten()}`, M + 64, y - 114, { s: 9.5 });
  y -= boxH + 18;

  fuss();
  return doc.save();
}
