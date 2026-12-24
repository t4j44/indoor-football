import type { APIContext } from 'astro';
import { db } from '../../lib/db';

export async function GET(ctx: APIContext) {
  const m = /^([0-9a-f]{16})-(s|l)$/.exec(ctx.params.id ?? '');
  const [r] = m ? await db()`select mime, ${m[2] === 's' ? db()`small` : db()`large`} as data from images where id = ${m[1]}` : [];
  if (!r) return new Response('Not found', { status: 404 });
  return new Response(r.data, { headers: { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, s-maxage=31536000, immutable' } });
}
