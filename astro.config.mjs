import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';

export default defineConfig({
  output: 'server',
  // Singapore is the closest Vercel region to Bangladesh; keep the database there too.
  adapter: process.env.VERCEL ? vercel() : node({ mode: 'standalone' }),
  integrations: [preact()],
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  // Replaced by src/middleware.ts, which also lets the payment gateway post back.
  security: { checkOrigin: false },
});
