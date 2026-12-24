import type { APIContext } from 'astro';
import { siteUrl } from '../lib/env';
export const GET = (ctx: APIContext) => {
  const site = siteUrl(ctx.request).replace(/&/g, '&amp;');
  const link = (l: string, p: string) => `<xhtml:link rel="alternate" hreflang="${l}" href="${site}${p}"/>`;
  const urls = ['/', '/booking', '/find', '/policy'].flatMap((p) => {
    const en = '/en' + (p === '/' ? '' : p);
    return [p, en].map((x) => `<url><loc>${site}${x}</loc>${link('bn', p)}${link('en', en)}</url>`);
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>`,
    { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } });
};
