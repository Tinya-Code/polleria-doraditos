// @ts-check
import { defineConfig } from 'astro/config';

import sitemap from '@astrojs/sitemap';

import tailwindcss from '@tailwindcss/vite';
import { devStudio } from './src/dev-studio/integration.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://example.com', // TODO: set your production URL (sitemap + canonicals)
  integrations: [sitemap(), devStudio()],

  vite: {
    plugins: [tailwindcss()]
  }
});