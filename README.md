# Halora Energie AG – Website

Astro + Node-Server (Infomaniak). Nur Deutsch (CH).

- `npm ci && npm run build` → `dist/`
- Start: `PORT=3000 node dist/server/entry.mjs`
- Firmendaten zentral in `src/site.ts`
- Seiten sind bis zur Freigabe `noindex` (Prop `noindex` im Layout).
