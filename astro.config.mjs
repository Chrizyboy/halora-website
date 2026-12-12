import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.halora.ch',
  trailingSlash: 'always',
  adapter: node({ mode: 'standalone' }),
  integrations: [sitemap()],
  security: { allowedDomains: [{ protocol: 'https', hostname: 'www.halora.ch' }, { protocol: 'https', hostname: 'halora.ch' }] },
  build: { inlineStylesheets: 'always' },
});
