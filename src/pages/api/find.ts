import { db } from '../../lib/db';
import { AppError, allow } from '../../lib/engine';
import { cleanPhone, toAscii } from '../../lib/time';
import { body, handle, ip } from '../../lib/http';
export const POST = handle(async (ctx) => {
  const i = await body(ctx);
  if (!(await allow(db(), 'find:' + ip(ctx), 20, 10))) throw new AppError('slow_down', 'কিছুক্ষণ পরে আবার চেষ্টা করুন।', 429);
  const code = 'MD-' + toAscii(String(i.code ?? '')).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MD(?=.{6}$)/, '');
  const [b] = await db()`select token from bookings where code = ${code} and phone = ${cleanPhone(i.phone) ?? ''} and kind = 'booking'`;
  if (!b) throw new AppError('not_found', 'এই নম্বর আর কোডে কোনো বুকিং নেই।', 404);
  return { url: '/b/' + b.token };
});
