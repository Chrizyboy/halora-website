// Sonnenstand (vereinfachtes NOAA-Verfahren, Genauigkeit ~0.5°) – reicht für die Darstellung.
export const MURI = { lat: 47.2745, lon: 8.3383 };
const R = Math.PI / 180;

export function sonnenstand(t: Date, lat = MURI.lat, lon = MURI.lon) {
  const d = t.getTime() / 86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * R;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (gmst * 15 + lon) * R - ra;
  const la = lat * R;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) / R + 180;
  return { el: el / R, az: ((az % 360) + 360) % 360 };
}

// Mitternacht in Zürich für das Datum von t
function mitternacht(t: Date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const utc = new Date(p + 'T00:00:00Z');
  const off = new Date(utc.toLocaleString('en-US', { timeZone: 'Europe/Zurich' })).getTime() - new Date(utc.toLocaleString('en-US', { timeZone: 'UTC' })).getTime();
  return new Date(utc.getTime() - off);
}

export interface Tag { punkte: { az: number; el: number; t: Date }[]; auf?: Date; unter?: Date; dauer: number }

export function tagesbahn(t: Date): Tag {
  const m = mitternacht(t).getTime();
  const punkte: Tag['punkte'] = [];
  let auf: Date | undefined, unter: Date | undefined, prev = -90;
  for (let i = 0; i <= 288; i++) {
    const tt = new Date(m + i * 300000);
    const s = sonnenstand(tt);
    if (prev < -0.833 && s.el >= -0.833) auf = tt;
    if (prev >= -0.833 && s.el < -0.833) unter = tt;
    prev = s.el;
    punkte.push({ ...s, t: tt });
  }
  const dauer = auf && unter ? (unter.getTime() - auf.getTime()) / 60000 : 0;
  return { punkte, auf, unter, dauer };
}

export const uhr = (t?: Date) => (t ? t.toLocaleTimeString('de-CH', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit' }) : '–');
export const dauerTxt = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;
export const datumTxt = (t: Date) => t.toLocaleDateString('de-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'long' });
