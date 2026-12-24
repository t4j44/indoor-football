import type { APIContext } from 'astro';
import { siteUrl } from '../lib/env';
export const GET = (ctx: APIContext) => new Response(
  `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /b/\nDisallow: /en/b/\n\nSitemap: ${siteUrl(ctx.request)}/sitemap.xml\n`,
  { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
