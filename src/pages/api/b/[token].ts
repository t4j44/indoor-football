import { db } from '../../../lib/db';
import { AppError, addReview, allow, customerCancel, openAttempts, publicBooking, startGateway, submitTrx } from '../../../lib/engine';
import { siteUrl } from '../../../lib/env';
import { createCheckout, findPayment, gatewayOn } from '../../../lib/gateway';
import { body, handle } from '../../../lib/http';
import { notify } from '../../../lib/notify';
import { settle } from '../../../lib/settle';

export const GET = handle(async (ctx) => publicBooking(db(), ctx.params.token!));
export const POST = handle(async (ctx) => {
  const token = ctx.params.token!;
  const i = await body(ctx);
  if (i.action === 'trx') {
    const r = await submitTrx(db(), token, i.method, i.trx);
    if (!r.repeat) await notify(r.secured ? 'নতুন বুকিং, পেমেন্ট যাচাই করুন' : 'দেরিতে পেমেন্ট, রিফান্ড দিতে হবে', r.booking, `${i.method} ${String(i.trx).toUpperCase()}`);
  } else if (i.action === 'gateway') {
    if (!gatewayOn()) throw new AppError('gateway', 'এই পেমেন্ট মাধ্যম চালু নেই।');
    const { booking, paymentId } = await startGateway(db(), token);
    return { url: await createCheckout(booking, paymentId, siteUrl(ctx.request), i.lang === 'en') };
  } else if (i.action === 'recheck') {
    if (gatewayOn() && (await allow(db(), 'recheck:' + token.slice(0, 40), 6, 10)))
      for (const id of await openAttempts(db(), token)) { const paid = await findPayment(id); if (paid) await settle(db(), paid); }
  } else if (i.action === 'cancel') {
    await notify('গ্রাহক বুকিং বাতিল করেছেন', await customerCancel(db(), token));
  } else if (i.action === 'review') {
    await addReview(db(), token, i.rating, i.body);
  } else throw new AppError('action', 'অনুরোধটি সঠিক নয়।');
  return publicBooking(db(), token);
});
