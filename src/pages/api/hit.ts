import type { APIRoute } from 'astro';
import { track } from '../../lib/stats';

export const prerender = false;

// Seitenaufrufe und Ereignisse (navigator.sendBeacon). Antwortet immer 204, damit nichts stört.
export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    if (request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1') return new Response(null, { status: 204 });
    const b = JSON.parse((await request.text()).slice(0, 2000) || '{}');
    const ip = (process.env.TRUST_PROXY === 'true' ? request.headers.get('x-forwarded-for')?.split(',')[0].trim() : '') || clientAddress || '';
    await track({ e: String(b.e || 'view'), p: String(b.p || '/'), ref: String(b.r || ''), w: +b.w || 0, src: String(b.s || ''), ip, ua: request.headers.get('user-agent') || '', self: new URL(request.url).hostname });
  } catch {}
  return new Response(null, { status: 204 });
};
