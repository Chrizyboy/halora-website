// Ertrag einer Dachfläche aus PVGIS (EU-Kommission, JRC), Prüfung 30.12.2026 (B): für Flächen aus dem 3D-Modell,
// deren Neigung oder Ausrichtung von der sonnendach-Fläche abweicht. PVGIS erlaubt keine Aufrufe direkt aus dem Browser,
// darum diese Weiterleitung.
// GET /api/pvgis/?lat=47.28&lon=8.34&neigung=35&ausrichtung=-20
//   ausrichtung wie sonnendach.ch: 0 = Süd, −90 = Ost, 90 = West (gleich wie «aspect» bei PVGIS)
// Antwort: { ok: true, kwhProKwp, quelle } oder { ok: false } – der Rechner zeigt dann «Ertrag geschätzt».
import type { APIRoute } from 'astro';

export const prerender = false;
const json = (b: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

// nur Schweiz (mit Rand), nur sinnvolle Dachwerte
const LAT = [45.7, 47.9], LON = [5.8, 10.6];
const VERLUST = 14; // % Systemverluste, PVGIS-Standardwert (Kabel, Wechselrichter, Verschmutzung)

export const GET: APIRoute = async ({ url, request }) => {
  const n = (k: string) => Number(url.searchParams.get(k));
  const lat = n('lat'), lon = n('lon'), neigung = n('neigung'), ausrichtung = n('ausrichtung');
  const ok = [lat, lon, neigung, ausrichtung].every(Number.isFinite)
    && lat >= LAT[0] && lat <= LAT[1] && lon >= LON[0] && lon <= LON[1]
    && neigung >= 0 && neigung <= 90 && ausrichtung >= -180 && ausrichtung <= 180;
  if (!ok) return json({ ok: false, error: 'ungültige Werte' }, 400);

  // auf ~100 m und ganze Grad runden: gleiche Anfrage → gleicher Zwischenspeicher
  const q = { lat: lat.toFixed(3), lon: lon.toFixed(3), angle: String(Math.round(neigung)), aspect: String(Math.round(ausrichtung)) };
  const key = new Request(`https://halora.ch/api/pvgis/?${new URLSearchParams(q)}`, { method: 'GET' });
  const cache = (globalThis as any).caches?.default as Cache | undefined;
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return hit;

  const src = 'https://re.jrc.ec.europa.eu/api/v5_3/PVcalc?' + new URLSearchParams({
    ...q, peakpower: '1', loss: String(VERLUST), mountingplace: 'building', pvtechchoice: 'crystSi', outputformat: 'json',
  });
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(src, { signal: ctl.signal, headers: { accept: 'application/json' } });
    clearTimeout(t);
    if (!r.ok) return json({ ok: false, error: 'PVGIS ' + r.status }, 502);
    const d: any = await r.json();
    const ey = Number(d?.outputs?.totals?.fixed?.E_y);
    if (!Number.isFinite(ey) || ey < 200 || ey > 1800) return json({ ok: false, error: 'unplausibel' }, 502);
    const res = json({ ok: true, kwhProKwp: Math.round(ey), verlust: VERLUST, quelle: 'PVGIS 5.3, EU-Kommission (JRC)' }, 200, 'public, max-age=2592000');
    await cache?.put(key, res.clone()).catch(() => {});
    return res;
  } catch {
    void request;
    return json({ ok: false, error: 'PVGIS nicht erreichbar' }, 502);
  }
};
