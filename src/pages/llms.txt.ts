import type { APIRoute } from 'astro';
import { firma, leistungen } from '../site';
import { FAQ } from '../faq';

// /llms.txt: Kurzfassung für KI-Assistenten (ChatGPT, Claude, Perplexity, Gemini …), Standard llmstxt.org.
// Alles aus denselben Daten wie die Webseite (site.ts, faq.ts, Titel und Beschreibung der Seiten), nichts zusätzlich erfunden.
export const prerender = true;

// Titel und Beschreibung jeder Seite direkt aus ihrem <Base title=… description=…>
const quellen = import.meta.glob('./**/index.astro', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const meta = (seite: string) => {
  const s = quellen[seite === '.' ? './index.astro' : `./${seite}/index.astro`] ?? '';
  const m = s.match(/<Base title="([^"]+)" description="([^"]+)"/);
  return m ? { titel: m[1], text: m[2] } : null;
};

const ZUSATZ: Record<string, keyof typeof FAQ> = { photovoltaik: 'photovoltaik', waermepumpen: 'waermepumpen', klimaanlagen: 'klimaanlagen', dachsanierung: 'dachsanierung' };
const TAGE: Record<string, string> = { 'Mo–Do': 'Montag bis Donnerstag', Fr: 'Freitag' };
const zeit = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

export const GET: APIRoute = ({ site }) => {
  const url = (p: string) => new URL(p, site).href;
  const fragen = (k: keyof typeof FAQ) => FAQ[k].map((f) => `- **${f.q}** ${f.a}`).join('\n');
  const zeiten = firma.zeiten.filter((z) => z.bloecke.length).map((z) => `${TAGE[z.tage] ?? z.tage} ${z.bloecke.map(([a, b]) => `${zeit(a)}–${zeit(b)}`).join(' und ')} Uhr`).join(', ');
  const start = meta('.') ?? { text: '' };
  const seite = (slug: string, k?: keyof typeof FAQ) => {
    const m = meta(slug);
    if (!m) return '';
    return `## ${m.titel.replace(/ \| Halora Energie.*$/, '')}\n\nSeite: ${url(`/${slug}/`)}\n\n${m.text}${k ? `\n\n### Häufige Fragen\n\n${fragen(k)}` : ''}`;
  };

  const text = `# ${firma.name}

> ${start.text}

## Kontakt

- Firma: ${firma.name} (Marke der ${firma.inhaber.name})
- Adresse: ${firma.strasse}, ${firma.plz} ${firma.ort}, Schweiz
- E-Mail: ${firma.mail}${firma.telefon ? `\n- Telefon: ${firma.telefon}` : ''}
- Erreichbar: ${zeiten}
- Einsatzgebiet: ${firma.gebiet}
- Webseite: ${url('/')}
- Kostenlose Beratung und Offerte: ${url('/offerte/')}

## Leistungen

${leistungen.map((l) => `- [${l.name}](${url(`/${l.slug}/`)}): ${l.kurz}`).join('\n')}

${leistungen.map((l) => seite(l.slug, ZUSATZ[l.slug])).filter(Boolean).join('\n\n')}

${seite('foerderung', 'foerderung')}

${seite('service', 'service')}

${seite('solarrechner', 'solarrechner')}

## Allgemeine Fragen

${fragen('start')}

## Optional

- Über uns: ${url('/ueber-uns/')}
- Rechner: ${url('/rechner/')}
- Impressum: ${url('/impressum/')}
- Datenschutz: ${url('/datenschutz/')}
- AGB: ${url('/agb/')}
`;
  return new Response(text.replace(/\n{3,}/g, '\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
