import { defineMiddleware } from 'astro:middleware';
import { env } from './lib/env';
import { SESSION, validSession } from './lib/auth';
import { json } from './lib/http';

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { pathname } = ctx.url;
  const { method, headers } = ctx.request;
  // The payment gateway posts from its own site; it is verified separately, with the gateway itself.
  if (method !== 'GET' && method !== 'HEAD' && !pathname.startsWith('/api/pay/')) {
    const origin = headers.get('origin');
    const allowed = [headers.get('host'), env('SITE_URL') && new URL(env('SITE_URL')).host].filter(Boolean);
    if (!origin || !URL.canParse(origin) || !allowed.includes(new URL(origin).host) || !headers.get('content-type')?.startsWith('application/json'))
      return json({ error: 'origin', message: 'অনুরোধটি গ্রহণ করা যায়নি।' }, 403);
  }
  if (pathname.startsWith('/api/admin/') && pathname !== '/api/admin/login' && !validSession(ctx.cookies.get(SESSION)?.value))
    return json({ error: 'login', message: 'আবার লগইন করুন।' }, 401);

  // /en/... shows the same page in English. Separate addresses keep both languages cacheable and searchable.
  const en = /^\/en(?=\/|$)/.test(pathname) && !pathname.startsWith('/en/api');
  ctx.locals.lang = en ? 'en' : 'bn';
  ctx.locals.path = (en ? pathname.slice(3) : pathname) || '/';
  const res = en ? await next(ctx.locals.path + ctx.url.search) : await next();
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('x-frame-options', 'DENY');
  // Booking links carry a secret, so never pass them on to other sites.
  res.headers.set('referrer-policy', 'same-origin');
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  return res;
});
