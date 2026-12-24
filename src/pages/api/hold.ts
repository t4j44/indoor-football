import { db } from '../../lib/db';
import { AppError, allow, createHold } from '../../lib/engine';
import { body, handle, ip } from '../../lib/http';
import { notify } from '../../lib/notify';
export const POST = handle(async (ctx) => {
  const input = await body(ctx);
  // Mobile operators put many customers behind one address, so not too tight; but one person must not be able to sit on the whole calendar.
  if (!(await allow(db(), 'hold:' + ip(ctx), 15, 10))) throw new AppError('slow_down', 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার করুন।', 429);
  const b = await createHold(db(), input);
  if (b.status === 'confirmed') await notify('নতুন বুকিং (কুপনে ফ্রি)', b);
  return { url: '/b/' + b.token };
});
