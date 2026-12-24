import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { scryptSync } from 'node:crypto';
import * as A from '../src/lib/auth';
import { checkSettings } from '../src/lib/check';
import postgres from 'postgres';
// @ts-ignore
import { migrate, startPg } from '../scripts/pg.mjs';
import { connect } from '../src/lib/db';
import * as E from '../src/lib/engine';
import { parseSite } from '../src/lib/site';
import { addDays, arenaToday, cleanPhone, fmt, hoursLabel, relDay, slotStart, taka } from '../src/lib/time';

let pg: any, sql: ReturnType<typeof connect>;
const day = addDays(arenaToday(), 3);
let n = 0;
const input = (o: object = {}) => ({ name: 'রাকিব', phone: '0171' + String(1000000 + n++), day, hours: [19], plan: 'advance', ...o });
const fails = (p: Promise<unknown>, code: string) => expect(p).rejects.toMatchObject({ code });
const lapse = (b: E.Booking) => sql`update bookings set hold_expires_at = now() - interval '1 second' where id = ${b.id}`;
const state = async (h: number, d = day) => (await E.availability(sql, await E.getSettings(sql), d, 1))[0].state[h - 6];

beforeAll(async () => {
  pg = await startPg('.localdb/test', 5441, '-c fsync=off');
  // The cluster is reused between runs because creating one is slow; its contents are not.
  const admin = postgres(pg.url, { max: 1, onnotice: () => {} });
  await admin`drop schema public cascade`; await admin`create schema public`; await admin.end();
  await migrate(pg.url);
  sql = connect(pg.url, 20);
});
afterAll(async () => { await sql?.end(); await pg?.stop(); });
beforeEach(async () => {
  await sql`truncate bookings, slots, payments, coupons, reviews, events, attempts restart identity cascade`;
  await E.saveSettings(sql, { acceptOnline: true, bkash: 'x', weekday: { evening: 1800 }, weekend: { evening: 1800 } });
});

test('100 people press Book on one slot at the same moment: exactly one wins', async () => {
  const r = await Promise.allSettled(Array.from({ length: 100 }, () => E.createHold(sql, input())));
  expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  for (const x of r) if (x.status === 'rejected') expect(x.reason.code).toBe('slot_taken');
  expect((await sql`select * from slots`).length).toBe(1);
});
test('overlapping multi-hour requests: no hour is ever shared and no half bookings remain', async () => {
  const r = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => E.createHold(sql, input({ hours: [18 + (i % 4), 19 + (i % 4)] }))));
  const won = r.flatMap((x) => (x.status === 'fulfilled' ? x.value.hours : []));
  expect(new Set(won).size).toBe(won.length);
  expect((await sql`select * from slots`).length).toBe(won.length);
  expect((await sql`select * from bookings`).length).toBe(won.length / 2);
});
test('the database itself refuses a duplicate hour', async () => {
  const b = await E.createHold(sql, input());
  await expect(sql`insert into slots (day, hour, booking_id) values (${day}, 19, ${b.id})`).rejects.toMatchObject({ code: '23505' });
});
test('an expired hold frees the slot by itself', async () => {
  const a = await E.createHold(sql, input());
  expect(await state(19)).toBe('h');
  await lapse(a);
  expect(await state(19)).toBe('f');
  const b = await E.createHold(sql, input());
  expect(b.id).not.toBe(a.id);
  expect((await E.publicBooking(sql, a.token)).status).toBe('expired');
});
test('late TrxID: keeps the slot if still free, otherwise records a refund', async () => {
  const a = await E.createHold(sql, input());
  await lapse(a);
  expect((await E.submitTrx(sql, a.token, 'bkash', 'AAAA111122')).secured).toBe(true);
  const c = await E.createHold(sql, input({ hours: [20] }));
  await lapse(c);
  const d = await E.createHold(sql, input({ hours: [20] }));
  expect((await E.submitTrx(sql, c.token, 'bkash', 'BBBB111122')).secured).toBe(false);
  expect((await sql`select status from payments where booking_id = ${c.id}`)[0].status).toBe('refund_due');
  expect((await sql`select booking_id from slots where hour = 20`)[0].booking_id).toBe(d.id);
});
test('one TrxID cannot pay for two bookings; resending the same one is harmless', async () => {
  const a = await E.createHold(sql, input()), b = await E.createHold(sql, input({ hours: [20] }));
  await E.submitTrx(sql, a.token, 'bkash', 'cccc111122');
  await fails(E.submitTrx(sql, b.token, 'bkash', 'CCCC111122'), 'trx_used');
  expect((await E.submitTrx(sql, a.token, 'bkash', 'CCCC111122')).repeat).toBe(true);
});
test('approve, collect balance, reject', async () => {
  const a = await E.createHold(sql, input());
  await E.submitTrx(sql, a.token, 'nagad', 'DDDD1111');
  const ok = await E.adminConfirm(sql, a.id);
  expect(ok).toMatchObject({ status: 'confirmed', paid: 500, total: 1800 });
  await fails(E.adminConfirm(sql, a.id), 'state');
  await fails(E.adminCollect(sql, a.id, 1301), 'amount');
  expect((await E.adminCollect(sql, a.id, 1300)).paid).toBe(1800);
  const b = await E.createHold(sql, input({ hours: [20] }));
  await E.submitTrx(sql, b.token, 'bkash', 'FAKE111122');
  await E.adminReject(sql, b.id);
  expect(await state(20)).toBe('f');
  const c = await E.createHold(sql, input({ hours: [20] }));
  expect((await E.submitTrx(sql, c.token, 'bkash', 'FAKE111122')).secured).toBe(true);
});
test('gateway: duplicate callbacks count once, short amounts refused, late payment refunded', async () => {
  const a = await E.createHold(sql, input());
  const g = await E.startGateway(sql, a.token);
  await fails(E.gatewayPaid(sql, g.paymentId, 't0', 10), 'amount');
  await Promise.all([1, 2, 3, 4, 5].map(() => E.gatewayPaid(sql, g.paymentId, 't1', 500)));
  expect(await E.publicBooking(sql, a.token)).toMatchObject({ status: 'confirmed', paid: 500 });
  const b = await E.createHold(sql, input({ hours: [20] }));
  const h = await E.startGateway(sql, b.token);
  await lapse(b);
  await E.createHold(sql, input({ hours: [20] }));
  await E.gatewayPaid(sql, h.paymentId, 't2', 500);
  expect(await E.publicBooking(sql, b.token)).toMatchObject({ status: 'cancelled', reason: 'late_payment', payment: { status: 'refund_due' } });
});
test('paying by TrxID and by gateway marks the second payment for refund', async () => {
  const a = await E.createHold(sql, input());
  const g = await E.startGateway(sql, a.token);
  await E.submitTrx(sql, a.token, 'bkash', 'EEEE111122');
  await E.gatewayPaid(sql, g.paymentId, 't3', 500);
  expect((await E.publicBooking(sql, a.token)).status).toBe('review');
  expect((await sql`select status from payments where method = 'gateway'`)[0].status).toBe('refund_due');
});
test('retrying the same request returns the same booking', async () => {
  const i = input({ requestId: 'req-1234567890abcdef' });
  const r = await Promise.all([1, 2, 3, 4].map(() => E.createHold(sql, i)));
  expect(new Set(r.map((b) => b.id)).size).toBe(1);
});
test('customer cancel: refund before the cutoff, none after', async () => {
  const a = await E.createHold(sql, input());
  await E.submitTrx(sql, a.token, 'bkash', 'FFFF111122');
  await E.adminConfirm(sql, a.id);
  await E.customerCancel(sql, a.token);
  expect(await state(19)).toBe('f');
  const o = await E.adminOverview(sql, day);
  expect(o.refunds).toHaveLength(1);
  await E.adminRefunded(sql, o.refunds[0].id);
  await fails(E.adminRefunded(sql, o.refunds[0].id), 'state');
  await E.saveSettings(sql, { ...(await E.getSettings(sql)), cancelHours: 168 });
  const b = await E.createHold(sql, input());
  await E.submitTrx(sql, b.token, 'bkash', 'GGGG111122');
  await E.customerCancel(sql, b.token);
  expect((await E.adminOverview(sql, day)).refunds).toHaveLength(0);
});
test('moving keeps the old time when the new one is taken', async () => {
  const a = (await E.adminCreate(sql, input())).made[0];
  await E.adminCreate(sql, input({ hours: [20] }));
  await fails(E.adminMove(sql, a.id, day, [20]), 'slot_taken');
  expect(await state(19)).toBe('b');
  await E.adminMove(sql, a.id, addDays(day, 1), [25]);
  expect([await state(19), await state(25, addDays(day, 1))]).toEqual(['f', 'b']);
});
test('weekly regulars book every free week and report clashes; blocks close hours', async () => {
  await E.adminCreate(sql, { kind: 'block', day: addDays(day, 7), hours: [19] });
  const r = await E.adminCreate(sql, input({ weeks: 4 }));
  expect(r.made).toHaveLength(3);
  expect(r.clashes).toEqual([addDays(day, 7)]);
});
test('coupons: discount, limit under concurrency, and price tampering', async () => {
  await sql`insert into coupons (code, kind, value, max_uses) values ('EID10', 'percent', 10, 1)`;
  const r = await Promise.allSettled([18, 19, 20, 21].map((h) => E.createHold(sql, input({ hours: [h], coupon: 'eid10' }))));
  const ok = r.filter((x) => x.status === 'fulfilled') as PromiseFulfilledResult<E.Booking>[];
  expect(ok).toHaveLength(1);
  expect(ok[0].value.total).toBe(1620);
  await fails(E.createHold(sql, input({ hours: [22], expected: 1 })), 'price_changed');
});
test('refuses bad input: past, too far, too many, bad phone, hoarding', async () => {
  await fails(E.createHold(sql, input({ day: addDays(arenaToday(), -1) })), 'bad_day');
  await fails(E.createHold(sql, input({ day: addDays(arenaToday(), 14) })), 'bad_day');
  await fails(E.createHold(sql, input({ day: '2026-02-31' })), 'bad_day');
  await fails(E.createHold(sql, input({ hours: [18, 19, 20, 21, 22] })), 'too_many');
  await fails(E.createHold(sql, input({ hours: [30] })), 'bad_hours');
  await fails(E.createHold(sql, input({ hours: ['19'] })), 'bad_hours');
  await fails(E.createHold(sql, input({ phone: '12345' })), 'bad_phone');
  const phone = '01811111111';
  await E.createHold(sql, input({ phone, hours: [10] }));
  await E.createHold(sql, input({ phone, hours: [11] }));
  await fails(E.createHold(sql, input({ phone, hours: [12] })), 'phone_limit');
});
test('time model: the arena day turns over at 6 AM Dhaka and 1 AM belongs to the night before', () => {
  expect(arenaToday(Date.parse('2026-12-25T01:00:00+06:00'))).toBe('2026-12-24');
  expect(arenaToday(Date.parse('2026-12-25T06:00:00+06:00'))).toBe('2026-12-25');
  expect(slotStart('2026-12-24', 25)).toBe(Date.parse('2026-12-25T01:00:00+06:00'));
  expect(hoursLabel([20, 19, 22])).toBe('সন্ধ্যা ৭টা–৯টা, রাত ১০টা–১১টা');
  const night = Date.parse('2026-12-24T00:45:00+06:00');
  expect(['2026-12-23', '2026-12-24', '2026-12-25'].map((d) => relDay(d, night))).toEqual(['এই রাত', 'আজ', 'কাল']);
  expect(taka(125000)).toBe('৳১,২৫,০০০');
  expect(['+880 1712-345678', '০১৭১২৩৪৫৬৭৮', '8801712345678', '1712345678'].map(cleanPhone)).toEqual(['01712345678', '01712345678', '01712345678', null]);
});
test('English dates and hours, including slots that cross noon and midnight', () => {
  const f = fmt('en');
  expect([11, 19, 23, 24, 29].map((h) => f.hourRange(h))).toEqual(['11 AM–12 PM', '7–8 PM', '11 PM–12 AM', '12–1 AM', '5–6 AM']);
  expect(f.hoursLabel([20, 19, 22])).toBe('7–9 PM, 10–11 PM');
  expect(f.dayLabel('2026-12-24')).toBe('Thursday, 24 December');
  expect(f.taka(125000)).toBe('৳1,25,000');
  expect(f.lateNote('2026-12-31', [25])).toContain('1 January');
});
test('week board tells staff bookings, holds, checks and closures apart, and never leaks that to the public', async () => {
  const b = await E.createHold(sql, input({ hours: [18] }));
  await E.submitTrx(sql, b.token, 'bkash', 'ABC1234567');
  await E.createHold(sql, input({ hours: [19] }));
  await lapse(await E.createHold(sql, input({ hours: [20] })));
  await E.adminCreate(sql, { kind: 'booking', name: 'দল', phone: '01711111111', day, hours: [21] });
  await E.adminCreate(sql, { kind: 'block', name: '', day, hours: [22] });
  const { days } = await E.adminWeek(sql, day);
  expect(days).toHaveLength(7);
  expect(days[0].state.slice(12, 18)).toBe('rhfbkf');
  expect((await E.availability(sql, await E.getSettings(sql), day, 1))[0].state.slice(12, 18)).toBe('bhfbbf');
});
test('website content: junk is dropped, built-in sections survive, booking stays closed until prices are saved', async () => {
  const s = parseSite({ theme: 'url(x)', headline: {}, mapUrl: 'javascript:alert(1)', sections: [{ id: 'faq', on: 1 }, { id: 'faq', on: 1 }, { id: '__proto__' }, { id: 'cabcd1', on: true, title: { bn: 'ক' } }], facilities: [{ bn: ' ' }, { en: 'Parking' }], faq: [{ q: { bn: 'শুধু প্রশ্ন' } }] });
  expect(s).toMatchObject({ theme: 'turf', mapUrl: '', facilities: [{ bn: '', en: 'Parking' }], faq: [] });
  expect(s.headline.bn).not.toBe('');
  expect(s.sections.map((x) => x.id).slice(0, 2)).toEqual(['faq', 'cabcd1']);
  expect(s.sections).toHaveLength(8);
  expect((await E.saveSettings(sql, { site: s }, false)).configured).toBe(false);
});
test('a server that freezes mid-booking cannot block everyone else', async () => {
  const stuck = await sql.reserve();
  try {
    await stuck`begin`;
    await stuck`select set_config('idle_in_transaction_session_timeout', '1s', true)`;
    await stuck`select pg_advisory_xact_lock(862101)`;
    const at = Date.now();
    expect((await E.createHold(sql, input())).status).toBe('held');
    expect(Date.now() - at).toBeLessThan(8000);
  } finally { stuck.release(); }
});
test('limits hold when every attempt arrives at once', async () => {
  const r = await Promise.all(Array.from({ length: 60 }, () => E.allow(sql, 'login:x', 8, 15)));
  expect(r.filter(Boolean)).toHaveLength(8);
  expect(await E.allow(sql, 'login:y', 8, 15)).toBe(true);
});
test('settings: money mistakes are refused, and two screens saved at once keep both changes', async () => {
  const p = { morning: 1, afternoon: 1, evening: '১৮০০', late: 1 };
  const good = { weekday: p, weekend: p, advance: 500, holdMinutes: 10, maxSlots: 4, daysAhead: 14, cancelHours: 0, bkash: '+880 1711-222333', acceptOnline: true };
  expect(checkSettings(good, false)).toMatchObject({ bkash: '01711222333', nagad: '' });
  const bad = (o: object, online = false) => { try { checkSettings({ ...good, ...o }, online); return 'ok'; } catch (e) { return (e as E.AppError).code; } };
  expect([{ weekday: { ...p, late: '' } }, { weekend: { ...p, evening: 0 } }, { advance: '' }, { cancelHours: '' }, { bkash: '0171122233' }, { bkash: '' }].map((o) => bad(o))).toEqual(['bad_price', 'bad_price', 'bad_number', 'bad_number', 'bad_wallet', 'no_wallet']);
  expect([bad({ bkash: '' }, true), bad({ bkash: '', acceptOnline: false })]).toEqual(['ok', 'ok']);
  await Promise.all([E.updateSettings(sql, (s) => ({ ...s, advance: 777 })), E.updateSettings(sql, (s) => ({ ...s, site: { ...s.site, theme: 'rani' } }))]);
  expect(await E.getSettings(sql)).toMatchObject({ advance: 777, site: { theme: 'rani' }, configured: true });
});
test('staff password: changing it works, needs the old one, and signs other devices out', async () => {
  vi.stubEnv('SESSION_SECRET', 'a-long-enough-secret'); vi.stubEnv('ADMIN_PASSWORD_HASH', 's:' + scryptSync('first-password', 's', 32).toString('hex'));
  await sql`delete from staff_password`;
  const phone = (await A.logIn(sql, 'first-password'))!;
  expect(await A.validSession(sql, phone)).toBe(true);
  expect(await A.logIn(sql, 'nope')).toBeNull();
  await fails(A.changePassword(sql, 'nope', 'second-password'), 'wrong_password');
  await fails(A.changePassword(sql, 'first-password', 'short'), 'weak_password');
  const here = await A.changePassword(sql, 'first-password', 'second-password');
  expect([await A.validSession(sql, here), await A.validSession(sql, phone), await A.logIn(sql, 'first-password')]).toEqual([true, false, null]);
  expect(await A.validSession(sql, here.replace(/^\d/, '9'))).toBe(false);
  await sql`delete from staff_password`; vi.unstubAllEnvs();
});
test('accounts: kept advances count as income, and the spreadsheet is safe to open', async () => {
  const b = await E.createHold(sql, input({ name: '=HYPERLINK("x")', phone: '01711222333' }));
  await E.submitTrx(sql, b.token, 'bkash', 'ABC1234567'); await E.adminConfirm(sql, b.id);
  expect(await E.adminReport(sql, day, day)).toMatchObject({ bookings: 1, collected: 500 });
  await E.adminCancel(sql, b.id, false);
  expect(await E.adminReport(sql, day, day)).toMatchObject({ bookings: 0, collected: 500 });
  const csv = await E.adminExport(sql, day, day);
  expect(csv.split('\r\n')).toHaveLength(2);
  expect(csv).toContain(`"'=HYPERLINK(""x"")","=""01711222333""","cancelled"`);
  const h = await E.adminHistory(sql, b.id);
  expect(h.events.map((e) => e.action)).toEqual(['held', 'trx_submitted', 'confirmed', 'cancelled:admin']);
  expect(h.payments).toHaveLength(1);
});
