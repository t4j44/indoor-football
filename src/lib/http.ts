import type { APIContext } from 'astro';
import { AppError } from './engine';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const handle = (fn: (ctx: APIContext) => Promise<unknown>) => async (ctx: APIContext) => {
  try {
    const r = (await fn(ctx)) ?? { ok: true };
    return r instanceof Response ? r : json(r);
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
    console.error(ctx.request.method, ctx.url.pathname.replace(/^\/api\/b\/.*/, '/api/b/…'), e);
    return json({ error: 'server', message: 'কিছু একটা সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।' }, 500);
  }
};
export const body = async (ctx: APIContext, limit = 20000): Promise<any> => {
  if (Number(ctx.request.headers.get('content-length')) > limit * 4) throw new AppError('too_big', 'অনুরোধটি সঠিক নয়।', 413);
  const text = await ctx.request.text();
  if (text.length > limit) throw new AppError('too_big', 'অনুরোধটি সঠিক নয়।', 413);
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') return v; } catch {}
  throw new AppError('bad_json', 'অনুরোধটি সঠিক নয়।');
};
export const ip = (ctx: APIContext) =>
  (process.env.TRUST_PROXY && ctx.request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()) || ctx.clientAddress;
