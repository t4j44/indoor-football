import { db } from '../../lib/db';
import { AppError, allow, couponDiscount, getSettings } from '../../lib/engine';
import { priceOf } from '../../lib/settings';
import { isDay } from '../../lib/time';
import { body, handle, ip } from '../../lib/http';
export const POST = handle(async (ctx) => {
  const { code, day, hours } = await body(ctx);
  if (!isDay(day) || !Array.isArray(hours) || !hours.length || hours.length > 12 || !hours.every(Number.isInteger)) throw new AppError('bad_hours', 'আগে স্লট বেছে নিন।');
  if (!(await allow(db(), 'coupon:' + ip(ctx), 30, 10))) throw new AppError('slow_down', 'কিছুক্ষণ পরে আবার চেষ্টা করুন।', 429);
  const s = await getSettings(db());
  return couponDiscount(db(), code, hours.reduce((n: number, h: number) => n + priceOf(s, day, h), 0));
});
