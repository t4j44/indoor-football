import { db } from '../../../lib/db';
import * as E from '../../../lib/engine';
import { SESSION, checkPassword, newSession, sessionAge } from '../../../lib/auth';
import { addDays, arenaToday, isDay } from '../../../lib/time';
import { body, handle, ip } from '../../../lib/http';

export const GET = handle(async (ctx) => {
  const q = ctx.url.searchParams;
  const day = isDay(q.get('day')) ? q.get('day')! : arenaToday();
  switch (ctx.params.action) {
    case 'overview': return E.adminOverview(db(), day);
    case 'search': return { rows: await E.adminSearch(db(), (q.get('q') ?? '').slice(0, 40)) };
    case 'coupons': return { rows: await db()`select * from coupons order by active desc, code` };
    case 'report': return E.adminReport(db(), isDay(q.get('from')) ? q.get('from')! : addDays(arenaToday(), -29), isDay(q.get('to')) ? q.get('to')! : arenaToday());
  }
  throw new E.AppError('not_found', 'পাওয়া যায়নি।', 404);
});

export const POST = handle(async (ctx) => {
  const i = await body(ctx);
  const sql = db();
  switch (ctx.params.action) {
    case 'login': {
      if (!(await E.allow(sql, 'login:' + ip(ctx), 8, 15))) throw new E.AppError('slow_down', 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।', 429);
      if (!checkPassword(String(i.password ?? '').slice(0, 200))) throw new E.AppError('login', 'পাসওয়ার্ড ভুল।', 401);
      ctx.cookies.set(SESSION, newSession(), { httpOnly: true, sameSite: 'strict', secure: ctx.url.protocol === 'https:' || process.env.SITE_URL?.startsWith('https:'), path: '/', maxAge: sessionAge });
      return;
    }
    case 'logout': ctx.cookies.delete(SESSION, { path: '/' }); return;
    case 'confirm': return E.adminConfirm(sql, i.id);
    case 'reject': return E.adminReject(sql, i.id);
    case 'cancel': return E.adminCancel(sql, i.id, i.refund === true);
    case 'collect': return E.adminCollect(sql, i.id, i.amount);
    case 'refunded': return E.adminRefunded(sql, i.id);
    case 'move': return E.adminMove(sql, i.id, i.day, i.hours);
    case 'create': return E.adminCreate(sql, i);
    case 'settings': return E.saveSettings(sql, i);
    case 'review':
      if (i.approve) await sql`update reviews set approved = true where booking_id = ${String(i.id)}`;
      else await sql`delete from reviews where booking_id = ${String(i.id)}`;
      return;
    case 'coupon': {
      const code = String(i.code ?? '').trim().toUpperCase();
      const value = Math.round(Number(i.value)), max = i.maxUses ? Math.round(Number(i.maxUses)) : null;
      if (!/^[A-Z0-9]{3,20}$/.test(code) || !(value > 0 && value <= (i.kind === 'percent' ? 100 : 100000)) || (max !== null && !(max > 0)))
        throw new E.AppError('bad_coupon', 'কোডে শুধু ইংরেজি অক্ষর ও সংখ্যা দিন, আর ছাড়ের পরিমাণ ঠিক করুন।');
      const row = { code, kind: i.kind === 'percent' ? 'percent' : 'flat', value, max_uses: max, expires_on: isDay(i.expires) ? i.expires : null, active: i.active !== false };
      await sql`insert into coupons ${sql(row)} on conflict (code) do update set kind = excluded.kind, value = excluded.value,
        max_uses = excluded.max_uses, expires_on = excluded.expires_on, active = excluded.active`;
      return;
    }
  }
  throw new E.AppError('not_found', 'পাওয়া যায়নি।', 404);
});
