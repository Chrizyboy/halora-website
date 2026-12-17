// Foto oder PDF zu einer Anfrage aus der Datenbank laden. Nur mit gültiger Anmeldung (Cookie wie /intern/).
import type { APIRoute } from 'astro';
import { COOKIE, gueltig } from '../../lib/intern';
import { ladeDatei } from '../../lib/lead';

export const prerender = false;

export const GET: APIRoute = async ({ url, cookies }) => {
  if (!gueltig(cookies.get(COOKIE)?.value)) return new Response('Nicht angemeldet', { status: 401 });
  const id = (url.searchParams.get('id') || '').replace(/[^a-f0-9]/g, '');
  const f = id ? await ladeDatei(id) : null;
  if (!f) return new Response('Nicht gefunden', { status: 404 });
  const typ = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.typ) ? f.typ : 'application/octet-stream';
  return new Response(f.data, { headers: { 'Content-Type': typ, 'Content-Disposition': `inline; filename="${encodeURIComponent(f.name)}"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' } });
};
