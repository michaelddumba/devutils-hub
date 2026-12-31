import type { APIRoute } from 'astro';

const SITE = 'https://toolyku.com';

const ROUTES = [
  '/',
  '/tools/pdf-studio/',
  '/tools/qr-vcard-generator/',
  '/tools/universal-image-converter/',
  '/tools/jwt-inspector/',
  '/tools/zero-trust-keys/',
  '/tools/web3-unit-converter/',
  '/tools/invoice-generator/',
  '/tools/json-diff-formatter/',
  '/tools/margin-runway-calculator/',
  '/tools/evm-solidity-toolkit/',
  '/tools/crypto-profit-dca/',
  '/privacy/',
  '/sitemap/'
];

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().split('T')[0];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${ROUTES.map(
  (route) => `  <url>
    <loc>${SITE}${route}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${route === '/' ? '1.0' : '0.8'}</priority>
  </url>`
).join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
};