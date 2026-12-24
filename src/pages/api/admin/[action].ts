import { db } from '../../../lib/db';
import * as E from '../../../lib/engine';
import { checkSettings } from '../../../lib/check';
import { parseSettings } from '../../../lib/settings';
import { parseSite } from '../../../lib/site';
import { gatewayLive, gatewayOn } from '../../../lib/gateway';
import { alertsOn, tell } from '../../../lib/notify';
import { env } from '../../../lib/env';
import { SESSION, changePassword, logIn, sessionAge } from '../../../lib/auth';
import { forget } from '../../../lib/pages';
import { addImage } from '../../../lib/images';
import type { APIContext } from 'astro';
import { addDays, arenaToday, isDay } from '../../../lib/time';
import { body, handle, ip } from '../../../lib/http';

const keep = (ctx: APIContext, session: string) =>
  ctx.cookies.set(SESSION, session, { httpOnly: true, sameSite: 'strict', secure: ctx.url.protocol === 'https:' || env('SITE_URL').startsWith('https:'), path: '/', maxAge: sessionAge });

export const GET = handle(async (ctx) => {
  const q = ctx.url.searchParams;
  const day = isDay(q.get('day')) ? q.get('day')! : arenaToday();
  switch (ctx.params.action) {
    case 'overview': return E.adminOverview(db(), day);
    case 'week': return E.adminWeek(db(), day);
    case 'images': return { rows: await db()`select id, width, height from images order by position` };
    case 'search': return { rows: await E.adminSearch(db(), (q.get('q') ?? '').slice(0, 40)) };
    case 'coupons': return { rows: await db()`select * from coupons order by active desc, code` };
    case 'history': return E.adminHistory(db(), q.get('id'));
    case 'launch': {
      const [s, [{ n }]] = await Promise.all([E.getSettings(db()), db()`select count(*)::int as n from images`]);
      const pay = gatewayOn();
      return { prices: s.configured, wallet: !!(s.bkash || s.nagad || (pay && gatewayLive())), phone: !!s.phone, address: !!(s.site.address.bn || s.site.address.en), photos: n > 0,
        alerts: alertsOn(), https: env('SITE_URL').startsWith('https://'), sandbox: pay && !gatewayLive() };
    }
    case 'export': {
      const [a, b] = [q.get('from'), q.get('to')];
      if (!isDay(a) || !isDay(b)) break;
      return new Response(await E.adminExport(db(), a, b), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="bookings-${a}-${b}.csv"`, 'cache-control': 'no-store' } });
    }
    case 'report': return E.adminReport(db(), isDay(q.get('from')) ? q.get('from')! : addDays(arenaToday(), -29), isDay(q.get('to')) ? q.get('to')! : arenaToday());
  }
  throw new E.AppError('not_found', 'পাওয়া যায়নি।', 404);
});

export const POST = handle(async (ctx) => {
  const { action } = ctx.params;
  const i = await body(ctx, action === 'image' ? 2_500_000 : action === 'site' ? 100_000 : undefined);
  const sql = db();
  switch (action) {
    case 'login': {
      if (!(await E.allow(sql, 'login:' + ip(ctx), 8, 15))) throw new E.AppError('slow_down', 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।', 429);
      const session = await logIn(sql, String(i.password ?? '').slice(0, 200));
      if (!session) throw new E.AppError('login', 'পাসওয়ার্ড ভুল।', 401);
      keep(ctx, session);
      return;
    }
    case 'logout': ctx.cookies.delete(SESSION, { path: '/' }); return;
    case 'password': {
      if (!(await E.allow(sql, 'login:' + ip(ctx), 8, 15))) throw new E.AppError('slow_down', 'অনেকবার ভুল হয়েছে। ১৫ মিনিট পরে চেষ্টা করুন।', 429);
      keep(ctx, await changePassword(sql, String(i.old ?? '').slice(0, 200), String(i.next ?? '')));
      return;
    }
    case 'testAlert': if (!(await tell('মায়ের দোয়া এরিনা: পরীক্ষামূলক বার্তা। বুকিং এলে এখানে জানাবে।'))) throw new E.AppError('alert', 'টেলিগ্রাম বার্তা নেয়নি। বট টোকেন ও চ্যাট আইডি দেখুন।', 502); return;
    case 'confirm': return E.adminConfirm(sql, i.id);
    case 'reject': return E.adminReject(sql, i.id);
    case 'cancel': return E.adminCancel(sql, i.id, i.refund === true);
    case 'collect': return E.adminCollect(sql, i.id, i.amount);
    case 'refunded': return E.adminRefunded(sql, i.id);
    case 'move': return E.adminMove(sql, i.id, i.day, i.hours);
    case 'create': return E.adminCreate(sql, i);
    // Each screen saves only its own part, on top of whatever is stored now.
    case 'settings': { const ok = checkSettings(i, gatewayOn()); const s = await E.updateSettings(sql, (now) => ({ ...parseSettings({ ...now, ...ok, site: now.site }), configured: true })); forget(); return s; }
    case 'site': { const s = await E.updateSettings(sql, (now) => ({ ...now, site: parseSite(i) })); forget(); return s.site; }
    case 'image': { const id = await addImage(sql, i); forget(); return { id }; }
    case 'imageDelete': await sql`delete from images where id = ${String(i.id)}`; forget(); return;
    case 'couponDelete': await sql`delete from coupons where code = ${String(i.code)}`; return;
    case 'review':
      if (i.approve) await sql`update reviews set approved = true where booking_id = ${String(i.id)}`;
      else await sql`delete from reviews where booking_id = ${String(i.id)}`;
      forget();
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
