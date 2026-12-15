import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';
import preact from '@astrojs/preact';

export default defineConfig({
  site: 'https://www.halora.ch',
  trailingSlash: 'always',
  adapter: node({ mode: 'standalone' }),
  integrations: [sitemap(), preact()],
  security: { allowedDomains: [{ protocol: 'https', hostname: 'www.halora.ch' }, { protocol: 'https', hostname: 'halora.ch' }] },
  build: { inlineStylesheets: 'always' },
});
