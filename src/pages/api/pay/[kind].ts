import type { APIContext } from 'astro';
import { db } from '../../../lib/db';
import { gatewayOn, verifyPayment } from '../../../lib/gateway';
import { settle } from '../../../lib/settle';

/** "ipn" is server to server, "return" is the customer's browser. Both do the same work; whichever lands first wins. */
export async function POST(ctx: APIContext) {
  if (!gatewayOn()) return new Response('off', { status: 404 });
  const form = new URLSearchParams((await ctx.request.text()).slice(0, 20000));
  const valId = form.get('val_id');
  let failed = false;
  try {
    const ok = valId ? await verifyPayment(valId) : null;
    if (ok) await settle(db(), ok);
  } catch (e) { console.error(e); failed = true; }
  // A 500 makes the gateway send the notification again.
  if (ctx.params.kind === 'ipn') return new Response(failed ? 'retry' : 'ok', { status: failed ? 500 : 200 });
  const [r] = await db()`select b.token from payments p join bookings b on b.id = p.booking_id where p.id = ${form.get('tran_id') ?? ''}`;
  return new Response(null, { status: 303, headers: { location: (ctx.url.searchParams.get('l') === 'en' ? '/en' : '') + (r ? '/b/' + r.token : '/') } });
}
