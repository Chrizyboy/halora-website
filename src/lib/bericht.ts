// PDF-Bericht des Energierechners (läuft im Browser, pdf-lib wird erst beim Klick geladen).
import { firma } from '../site';
import { spanne, chf, rund } from './energie';
import { geplant } from './dach/planer';

const fmt = (n: number) => Math.round(n).toLocaleString('de-CH').replace(/['’]/g, '’');
const kw = (n: number) => n.toFixed(1).replace('.0', '').replace('.', ',');

export async function pdfBericht(st: any) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle('Energiebericht Halora'); doc.setAuthor(firma.name);
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  const INK = rgb(0.067, 0.067, 0.067), MUT = rgb(0.4, 0.4, 0.4), LINE = rgb(0.86, 0.86, 0.86), GOLD = rgb(0.91, 0.64, 0.09);
  const W = 595.28, H = 841.89, M = 48;
  let pg = doc.addPage([W, H]); let y = H - M;
  const txt = (s: string, x: number, yy: number, o: { f?: any; s?: number; c?: any } = {}) => pg.drawText(s, { x, y: yy, font: o.f || F, size: o.s || 10, color: o.c || INK });
  const wrap = (s: string, size: number, max: number, f = F) => { const out: string[] = []; let line = ''; for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (f.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
  const need = (h: number) => { if (y - h < M + 40) { fuss(); pg = doc.addPage([W, H]); y = H - M; } };
  const fuss = () => { pg.drawLine({ start: { x: M, y: M + 22 }, end: { x: W - M, y: M + 22 }, thickness: 0.6, color: LINE }); txt(`${firma.name} · ${firma.strasse} · ${firma.plz} ${firma.ort} · ${firma.mail}`, M, M + 8, { s: 8, c: MUT }); };

  // Kopf: Wortmarke mit Sonnen-o
  const s = 26; let x = M;
  txt('hal', x, y - s, { s, f: F }); x += F.widthOfTextAtSize('hal', s) + 1;
  pg.drawCircle({ x: x + 8, y: y - s + 7, size: 6.6, borderColor: INK, borderWidth: 2.4 }); pg.drawCircle({ x: x + 8, y: y - s + 7, size: 2.6, color: GOLD });
  txt('ra', x + 17, y - s, { s }); txt('ENERGIE AG', M + 1, y - s - 13, { s: 6.5, c: MUT });
  const d = new Date().toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });
  txt('Energiebericht', W - M - B.widthOfTextAtSize('Energiebericht', 16), y - 18, { f: B, s: 16 });
  txt(d, W - M - F.widthOfTextAtSize(d, 9), y - 32, { s: 9, c: MUT });
  y -= 70;
  pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: INK }); y -= 22;
  txt(st.adresse || 'Ohne Adresse gerechnet', M, y, { f: B, s: 13 }); y -= 26;

  // Dachplan
  const plan = st.solar?.plan;
  if (plan) {
    const own = plan.roof.faces.filter((f: any) => f.ownBuilding);
    const pts = own.flatMap((f: any) => f.latlngs.flat()) as [number, number][];
    if (pts.length) {
      const la0 = pts.reduce((a, p) => a + p[0], 0) / pts.length, k = Math.cos((la0 * Math.PI) / 180);
      const pr = ([la, ln]: [number, number]) => [ln * k * 111320, la * 110540];
      const xy = pts.map(pr); const x0 = Math.min(...xy.map((p) => p[0])), x1 = Math.max(...xy.map((p) => p[0])), y0 = Math.min(...xy.map((p) => p[1])), y1 = Math.max(...xy.map((p) => p[1]));
      const bw = 250, bh = 136, sc = Math.min(bw / (x1 - x0 || 1), bh / (y1 - y0 || 1)) * 0.92;
      const ox = M + (bw - (x1 - x0) * sc) / 2, oy = y - bh + (bh - (y1 - y0) * sc) / 2;
      const map = (p: [number, number]) => { const [a, b] = pr(p); return { x: ox + (a - x0) * sc, y: oy + (b - y0) * sc }; };
      const poly = (ring: [number, number][], o: any) => { const q = ring.map(map); const path = q.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${H - p.y}`).join(' ') + ' Z'; pg.drawSvgPath(path, { x: 0, y: H, ...o }); };
      pg.drawRectangle({ x: M, y: y - bh, width: bw, height: bh, color: rgb(0.965, 0.965, 0.96) });
      for (const f of own) for (const r of f.latlngs) poly(r, { borderColor: plan.selected.has(f.id) ? GOLD : MUT, borderWidth: plan.selected.has(f.id) ? 1.2 : 0.6, color: rgb(1, 1, 1) });
      const g = geplant(plan);
      (plan.sum.moduleRects as [number, number][][]).forEach((r, i) => poly(r.slice(0, 4), i < g.modules ? { color: rgb(0.08, 0.08, 0.08), borderColor: GOLD, borderWidth: 0.3 } : { color: rgb(0.93, 0.93, 0.92), borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.3 }));
      txt('Dachplan (Norden oben)' + (g.frei > 0 ? ' · dunkel: geplante Module, hell: weiterer Platz' : '') + ' · Daten: sonnendach.ch (BFE), swisstopo', M, y - bh - 12, { s: 7, c: MUT });
      // Kennzahlen rechts
      const sx = M + bw + 24; let sy = y - 8;
      const kv = (a: string, b: string) => { txt(a, sx, sy, { s: 8.5, c: MUT }); txt(b, sx, sy - 13, { f: B, s: 13 }); sy -= 36; };
      kv('Module', fmt(g.modules) + (g.frei > 0 ? ` von ${fmt(plan.sum.modules)} möglichen` : ''));
      kv('Leistung', kw(g.kwp) + ' kWp' + (st.solar.groesse === 'empf' ? ', passend zum Verbrauch' : st.solar.groesse === 'dach' ? ', ganzes Dach' : ''));
      kv('Solarstrom pro Jahr', 'ca. ' + fmt(rund(g.kwh)) + ' kWh');
      kv('Ihr Stromverbrauch', 'ca. ' + fmt(rund(st.solar.verbrauch || 0)) + ' kWh pro Jahr');
      y -= bh + 34;
    }
  }

  // Übersicht
  const tabelle = (rows: string[][], bold = -1) => {
    const cw = [200, 120, 90, 89];
    need(20 + rows.length * 18);
    rows.forEach((r, i) => {
      let cx = M; r.forEach((c, j) => { const f = i === 0 || i === bold ? B : F; const size = i === 0 ? 8 : 9.5; const col = i === 0 ? MUT : INK; const w = f.widthOfTextAtSize(c, size); txt(c, j ? cx + cw[j] - w : cx, y, { f, s: size, c: col }); cx += cw[j]; });
      y -= 6; pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: i === 0 ? 0.9 : 0.4, color: i === 0 ? INK : LINE }); y -= 12;
    });
  };
  const h2 = (t: string) => { need(40); y -= 6; txt(t, M, y, { f: B, s: 12 }); y -= 18; };
  h2('Ihr Projekt auf einen Blick');
  const rows: string[][] = [['Leistung', 'Investition', 'Förderung', 'Pro Jahr']];
  if (st.solar) { const xx = st.solar.x; rows.push([`Solaranlage ${kw(st.solar.e.kwp)} kWp`, spanne([xx.invest * 0.92, xx.invest * 1.08]), '– ' + chf(rund(xx.invest - xx.netto)), '+ ' + chf(rund(xx.jahr1))]); }
  if (st.heizung) { const w = st.heizung.w; rows.push([st.heizung.typ === 'sonde' ? 'Erdsonden-Wärmepumpe' : 'Luft/Wasser-Wärmepumpe', spanne(w.invest), 'je nach Kanton', w.spar > 0 ? '+ ' + chf(rund(w.spar)) : '–']); }
  if (st.dach) rows.push([`Dachsanierung ${fmt(st.dach.m2)} m²`, spanne(st.dach.invest), st.dach.foerder ? '– ' + chf(rund(st.dach.foerder)) : '–', '–']);
  if (st.klima) rows.push([`Klimaanlage, ${st.klima.raeume === 4 ? '4+ Räume' : st.klima.raeume + (st.klima.raeume === 1 ? ' Raum' : ' Räume')}`, spanne(st.klima.invest), '–', '–']);
  const t = st.total; if (rows.length > 2) rows.push(['Gesamt', spanne([t.lo, t.hi]), t.foe ? '– ' + chf(rund(t.foe)) : '–', t.jahr ? '+ ' + chf(rund(t.jahr)) : '–']);
  tabelle(rows, rows.length > 2 ? rows.length - 1 : -1);

  // Details in zwei Spalten, damit der Bericht auf eine Seite passt
  const colW = (W - 2 * M - 24) / 2;
  const detail = (title: string, kv: [string, string][], cx: number, y0: number) => {
    let yy = y0; txt(title, cx, yy, { f: B, s: 12 }); yy -= 18;
    kv.forEach(([a, b]) => { txt(a, cx, yy, { s: 9, c: MUT }); txt(b, cx + colW - F.widthOfTextAtSize(b, 9), yy, { s: 9 }); pg.drawLine({ start: { x: cx, y: yy - 4 }, end: { x: cx + colW, y: yy - 4 }, thickness: 0.3, color: LINE }); yy -= 13.5; });
    return yy;
  };
  const blocks: [string, [string, string][]][] = [];
  if (st.solar) {
    const x2 = st.solar.x, e = st.solar.e;
    blocks.push(['Solaranlage', [
      ['Anlagengrösse', kw(e.kwp) + ' kWp'], ['Solarstrom pro Jahr', 'ca. ' + fmt(rund(e.kwh)) + ' kWh'], ['Batteriespeicher', e.speicher ? 'ca. ' + e.speicher + ' kWh' : 'ohne'],
      ['Investition inkl. MWST', chf(rund(x2.invest))], ['nach Förderung' + (x2.steuer ? ' und Steuern' : ''), chf(rund(x2.netto))],
      ['Eigenverbrauch', Math.round(x2.evQuote * 100) + ' %'], ['Strombedarf selbst gedeckt', Math.round(x2.autarkie * 100) + ' %'],
      ['Vorteil im ersten Jahr', chf(rund(x2.jahr1))], ['Bezahlt gemacht', x2.amort === null ? 'nicht innert 25 Jahren' : 'nach ca. ' + x2.amort.toFixed(1).replace('.', ',') + ' Jahren'],
      ['Überschuss nach 25 Jahren', chf(rund(x2.cum))],
    ]]);
  }
  if (st.heizung) {
    const w = st.heizung.w, hz = ({ oel: 'Öl', gas: 'Gas', elektro: 'Elektro' } as any)[st.heizung.h];
    blocks.push(['Heizung ersetzen', [['Heute', hz], ['Wärmebedarf', 'ca. ' + fmt(rund(w.waerme)) + ' kWh/Jahr'], ['Heizkosten heute', chf(rund(w.heute)) + '/Jahr'], ['Strom Wärmepumpe', fmt(rund(w.wpStrom)) + ' kWh/Jahr'], ['Stromkosten Wärmepumpe', chf(rund(w.neu)) + '/Jahr'], ['Ersparnis Energiekosten', w.spar > 0 ? chf(rund(w.spar)) + '/Jahr' : 'keine'], ['Investition', spanne(w.invest)]]]);
  }
  if (st.dach) blocks.push(['Dach sanieren', [['Dachfläche', fmt(st.dach.m2) + ' m²'], ['Investition', spanne(st.dach.invest)], ['Förderung Dämmung', st.dach.foerder ? 'ca. ' + chf(rund(st.dach.foerder)) : '–']]]);
  if (st.klima) blocks.push(['Klimaanlage', [['Räume', st.klima.raeume === 4 ? '4 oder mehr' : String(st.klima.raeume)], ['Investition inkl. Montage', spanne(st.klima.invest)]]]);
  for (let i = 0; i < blocks.length; i += 2) {
    const hgt = Math.max(...blocks.slice(i, i + 2).map((b) => 18 + b[1].length * 13.5)) + 14;
    need(hgt); y -= 8;
    const a = detail(blocks[i][0], blocks[i][1], M, y);
    const b2 = blocks[i + 1] ? detail(blocks[i + 1][0], blocks[i + 1][1], M + colW + 24, y) : y;
    y = Math.min(a, b2) - 6;
  }

  need(44); y -= 2;
  for (const l of wrap('Richtwerte für eine erste Orientierung, aus öffentlichen Daten des Bundes und Preisen realer Offerten. Kantonale Förderbeiträge und Ihr Verbrauchsprofil klären wir bei der kostenlosen Erstberatung. Verbindlich ist die Fixpreis-Offerte nach der Besichtigung.', 7.5, W - 2 * M)) { txt(l, M, y, { s: 7.5, c: MUT }); y -= 10; }
  y -= 6; txt('Nächster Schritt: kostenlose Erstberatung vor Ort', M, y, { f: B, s: 11 }); y -= 15;
  txt(`${firma.mail} · halora.ch/offerte`, M, y, { s: 10 });
  fuss();

  const bytes = await doc.save();
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = `Halora-Energiebericht${st.adresse ? '-' + st.adresse.split(' ').slice(0, 2).join('-') : ''}.pdf`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
