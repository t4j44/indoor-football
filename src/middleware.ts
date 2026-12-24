import { defineMiddleware } from 'astro:middleware';
import { env } from './lib/env';
import { SESSION, validSession } from './lib/auth';
import { db } from './lib/db';
import { json } from './lib/http';

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { pathname } = ctx.url;
  const { method, headers } = ctx.request;
  // The payment gateway posts from its own site; it is verified separately, with the gateway itself.
  const en = /^\/en(?=\/|$)/.test(pathname) && !pathname.startsWith('/en/api');
  // /en/... shows the same page in English. Separate addresses keep both languages cacheable and searchable.
  ctx.locals.lang = en ? 'en' : 'bn';
  ctx.locals.path = (en ? pathname.slice(3) : pathname) || '/';
  if (method !== 'GET' && method !== 'HEAD' && !pathname.startsWith('/api/pay/')) {
    const origin = headers.get('origin');
    const allowed = [headers.get('host'), env('SITE_URL') && new URL(env('SITE_URL')).host].filter(Boolean);
    if (!origin || !URL.canParse(origin) || !allowed.includes(new URL(origin).host) || !headers.get('content-type')?.startsWith('application/json'))
      return json({ error: 'origin', message: 'অনুরোধটি গ্রহণ করা যায়নি।' }, 403);
  }
  if (pathname.startsWith('/api/admin/') && pathname !== '/api/admin/login') {
    let ok = false;
    try { ok = await validSession(db(), ctx.cookies.get(SESSION)?.value); }
    catch (e) { console.error('session check', e); return json({ error: 'server', message: 'কিছু একটা সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।' }, 503); }
    if (!ok) return json({ error: 'login', message: 'আবার লগইন করুন।' }, 401);
  }

  const res = en ? await next(ctx.locals.path + ctx.url.search) : await next();
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('x-frame-options', 'DENY');
  // Booking links carry a secret, so never pass them on to other sites.
  res.headers.set('referrer-policy', 'same-origin');
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (env('SITE_URL').startsWith('https://')) res.headers.set('strict-transport-security', 'max-age=31536000');
  return res;
});
