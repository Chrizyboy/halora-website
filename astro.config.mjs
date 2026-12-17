import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import preact from '@astrojs/preact';

export default defineConfig({
  site: 'https://www.halora.ch',
  trailingSlash: 'always',
  adapter: cloudflare({ imageService: 'compile' }),
  session: false,
  integrations: [sitemap(), preact()],
  security: { allowedDomains: [{ protocol: 'https', hostname: 'www.halora.ch' }, { protocol: 'https', hostname: 'halora.ch' }] },
  build: { inlineStylesheets: 'always' },
});
