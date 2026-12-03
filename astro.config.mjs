import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import localForms from './server/local-forms.mjs';

export default defineConfig({
  site: process.env.SITE_URL || 'https://www.republikkenmao.com',
  output: 'static',
  trailingSlash: 'never',
  // Netlify applies _redirects when the source has no matching static file.
  redirects:
    process.env.NETLIFY === 'true'
      ? {}
      : { '/sobre-nosotros': { status: 301, destination: '/nuestra-historia' } },
  integrations: [
    sitemap({
      filter: (url) => !/\/(404|aviso-legal|privacidad|cookies|sobre-nosotros)\/?$/.test(url),
    }),
  ],
  i18n: { defaultLocale: 'es', locales: ['es'], routing: { prefixDefaultLocale: false } },
  build: { inlineStylesheets: 'auto' },
  vite: { plugins: [localForms()] },
});
