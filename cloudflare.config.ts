// Cloudflare Workers (gratis): Website + Formulare + Rechner-Meldungen + internes Dashboard.
// Die Datenbank «halora-daten» (D1, Speicherort EU) wird beim ersten Deploy automatisch angelegt.
// Geheimnisse (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_SENDER, DASH_PASS, LEAD_SECRET,
// CRM_WEBHOOK_URL, CRM_WEBHOOK_TOKEN) werden im Cloudflare-Dashboard unter
// Workers > halora-website > Settings > Variables and Secrets eingetragen (nicht hier, nicht im Repo).
import { bindings, defineConfig } from 'cf/config';

export default defineConfig(() => ({
  worker: {
    name: 'halora-website',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    env: {
      DB: bindings.d1({ id: '8ba290a1-3f70-47b1-b3f5-ea2ccd98b2db', name: 'halora-daten', jurisdiction: 'eu' }),
      LEAD_TO: bindings.text('info@halora.ch'),
    },
  },
}));
