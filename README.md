# Halora Energie AG – Website

Astro + Node-Server (Infomaniak). Nur Deutsch (CH).

- `npm ci && npm run build` → `dist/`
- Start: `PORT=3000 node dist/server/entry.mjs`
- Firmendaten zentral in `src/site.ts`
- Seiten sind für Suchmaschinen und KI-Assistenten freigegeben (Chris, 23.12.2026). Einzelne Seiten sperren: Prop `noindex` im Layout.
