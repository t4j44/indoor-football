import type { Sql, TransactionSql } from 'postgres';
import { randomBytes, randomInt } from 'node:crypto';
import { FIRST_HOUR, LAST_HOUR, addDays, arenaToday, cleanPhone, fmt, isDay, slotEnd, slotStart } from './time';
import { DEFAULTS, parseSettings, priceOf, type Settings } from './settings';

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public extra: object = {}) { super(message); }
}
type Tx = TransactionSql;
type Q = Sql | Tx;
export interface Booking {
  id: string; code: string; token: string; kind: 'booking' | 'block'; source: string;
  status: 'held' | 'review' | 'confirmed' | 'cancelled' | 'expired';
  name: string; phone: string; day: string; hours: number[];
  subtotal: number; discount: number; total: number; pay_now: number; paid: number;
  coupon: string | null; note: string; cancel_reason: string | null;
  hold_expires_at: Date | null; hold_extended: boolean; created_at: Date;
}

const newToken = () => randomBytes(18).toString('base64url');
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => 'MD-' + Array.from({ length: 6 }, () => ALPHA[randomInt(ALPHA.length)]).join('');

/** Every change to a booking runs here, one at a time. One pitch means tiny volume, so a single
 *  lock costs nothing and rules out deadlocks and check-then-write races altogether. */
const exclusive = <T>(sql: Sql, fn: (tx: Tx) => Promise<T>) =>
  sql.begin(async (tx) => {
    // If a server freezes or dies halfway, the database lets go by itself and the next booking carries on.
    await tx`select set_config('lock_timeout', '8s', true), set_config('statement_timeout', '10s', true), set_config('idle_in_transaction_session_timeout', '10s', true)`;
    await tx`select pg_advisory_xact_lock(862101)`;
    return fn(tx);
  }) as Promise<T>;

const log = (tx: Q, id: string, actor: string, action: string) =>
  tx`insert into events (booking_id, actor, action) values (${id}, ${actor}, ${action})`;

export async function getSettings(sql: Q): Promise<Settings> {
  const [r] = await sql`select data from settings where id = 1`;
  return r ? parseSettings({ ...DEFAULTS, ...r.data }) : DEFAULTS;
}
/** Saving prices and numbers opens the site; saving only its look leaves "configured" as it was. */
export async function saveSettings(sql: Sql, input: unknown, configured = true) {
  const s = { ...parseSettings(input), configured };
  await sql`insert into settings (id, data) values (1, ${sql.json(s as any)})
    on conflict (id) do update set data = excluded.data, updated_at = now()`;
  return s;
}

/** Changes settings on top of what is stored now, so two people saving different screens cannot undo each other. */
export const updateSettings = (sql: Sql, change: (now: Settings) => Settings) =>
  exclusive(sql, async (tx) => { const s = change(await getSettings(tx)); return saveSettings(tx as unknown as Sql, s, s.configured); });

/** f free, h being paid for, b booked, p past, x closed. One letter per hour from 06:00. */
export async function availability(sql: Q, s: Settings, from = arenaToday(), count = s.daysAhead, now = Date.now()) {
  const rows = await sql`
    select s.day, s.hour, b.status from slots s join bookings b on b.id = s.booking_id
    where s.day >= ${from} and s.day < ${addDays(from, count)}
      and not (b.status = 'held' and b.hold_expires_at <= ${new Date(now)})`;
  const taken = new Map(rows.map((r) => [`${r.day}:${r.hour}`, r.status === 'held' ? 'h' : 'b']));
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(from, i);
    let state = '';
    for (let h = FIRST_HOUR; h <= LAST_HOUR; h++)
      state += h < s.openFrom || h >= s.openTo ? 'x' : slotStart(day, h) <= now ? 'p' : taken.get(`${day}:${h}`) ?? 'f';
    return { day, state };
  });
}

const cleanHours = (hours: unknown) => {
  const list = Array.isArray(hours) ? [...new Set(hours)].sort((a, b) => a - b) : [];
  if (!list.length || list.some((h) => !Number.isInteger(h) || h < FIRST_HOUR || h > LAST_HOUR))
    throw new AppError('bad_hours', 'অন্তত একটি সঠিক স্লট বেছে নিন।');
  return list as number[];
};

/** Frees expired holds on these hours, then claims them all or nothing. */
async function claim(tx: Tx, id: string, day: string, hours: number[]) {
  const stale = await tx`
    select distinct b.id from slots s join bookings b on b.id = s.booking_id
    where s.day = ${day} and s.hour in ${tx(hours)} and b.status = 'held' and b.hold_expires_at <= now() and b.id <> ${id}`;
  for (const r of stale) {
    await tx`delete from slots where booking_id = ${r.id}`;
    await tx`update bookings set status = 'expired' where id = ${r.id}`;
    await log(tx, r.id, 'system', 'expired');
  }
  const busy = await tx`select hour from slots where day = ${day} and hour in ${tx(hours)} and booking_id <> ${id}`;
  if (busy.length)
    throw new AppError('slot_taken', 'এইমাত্র কেউ স্লটটি নিয়ে নিয়েছে। অন্য সময় বেছে নিন।', 409, { hours: busy.map((r) => r.hour) });
  await tx`delete from slots where booking_id = ${id}`;
  await tx`insert into slots ${tx(hours.map((hour) => ({ day, hour, booking_id: id })))}`;
}
const release = (tx: Tx, id: string) => tx`delete from slots where booking_id = ${id}`;

export async function couponDiscount(sql: Q, raw: unknown, subtotal: number, exceptBooking = '0') {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!code) return { code: null, discount: 0 };
  const [c] = await sql`
    select c.*, (select count(*)::int from bookings b where b.coupon = c.code and b.id <> ${exceptBooking}
      and (b.status in ('review','confirmed') or (b.status = 'held' and b.hold_expires_at > now()))) as uses
    from coupons c where c.code = ${code}`;
  if (!c || !c.active || (c.expires_on && c.expires_on < arenaToday()))
    throw new AppError('bad_coupon', 'কোডটি সঠিক নয় বা মেয়াদ শেষ।');
  if (c.max_uses && c.uses >= c.max_uses) throw new AppError('bad_coupon', 'কোডটির ব্যবহার সীমা শেষ।');
  const discount = c.kind === 'flat' ? c.value : Math.floor((subtotal * c.value) / 100);
  return { code, discount: Math.min(discount, subtotal) };
}

export async function createHold(sql: Sql, input: any): Promise<Booking> {
  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const phone = cleanPhone(input.phone);
  const { day } = input;
  const hours = cleanHours(input.hours);
  const requestId = /^[\w-]{16,64}$/.test(input.requestId) ? (input.requestId as string) : null;
  if (name.length < 2) throw new AppError('bad_name', 'আপনার নাম লিখুন।');
  if (!phone) throw new AppError('bad_phone', 'সঠিক মোবাইল নম্বর দিন, যেমন ০১৭XXXXXXXX।');
  if (!isDay(day)) throw new AppError('bad_day', 'তারিখ সঠিক নয়।');

  return exclusive(sql, async (tx) => {
    if (requestId) {
      // A retry after a dropped connection gets its original booking back, not a second one.
      const [same] = await tx<Booking[]>`select * from bookings where request_id = ${requestId}`;
      if (same) return same;
    }
    const s = await getSettings(tx);
    if (!s.configured || !s.acceptOnline) throw new AppError('closed', 'অনলাইন বুকিং এখন বন্ধ আছে।', 403);
    const today = arenaToday();
    if (day < today || day >= addDays(today, s.daysAhead)) throw new AppError('bad_day', 'এই তারিখে এখন বুকিং নেওয়া হচ্ছে না।');
    if (hours.length > s.maxSlots) throw new AppError('too_many', 'একবারে এত স্লট বুক করা যায় না।');
    if (hours.some((h) => h < s.openFrom || h >= s.openTo || slotStart(day, h) <= Date.now()))
      throw new AppError('slot_past', 'বেছে নেওয়া সময়টি আর নেই। অন্য সময় বেছে নিন।', 409, { hours });
    const [{ open }] = await tx`select count(*)::int as open from bookings where phone = ${phone}
      and (status = 'review' or (status = 'held' and hold_expires_at > now()))`;
    if (open >= 2) throw new AppError('phone_limit', 'এই নম্বরে দুটি বুকিং এখনো অসম্পূর্ণ। আগে সেগুলো শেষ করুন।', 429);

    const subtotal = hours.reduce((n, h) => n + priceOf(s, day, h), 0);
    const { code: coupon, discount } = await couponDiscount(tx, input.coupon, subtotal);
    const total = subtotal - discount;
    if (Number.isInteger(input.expected) && input.expected !== total)
      throw new AppError('price_changed', 'দাম বদলেছে। নতুন দাম দেখে আবার নিশ্চিত করুন।', 409);
    const payNow = input.plan === 'full' ? total : Math.min(total, s.advance);
    const free = payNow === 0;
    const [b] = await tx<Booking[]>`
      insert into bookings (code, token, request_id, status, name, phone, day, hours, subtotal, discount, total, pay_now, coupon, hold_expires_at)
      values (${newCode()}, ${newToken()}, ${requestId}, ${free ? 'confirmed' : 'held'}, ${name}, ${phone}, ${day}, ${hours},
        ${subtotal}, ${discount}, ${total}, ${payNow}, ${coupon}, now() + ${s.holdMinutes} * interval '1 minute') returning *`;
    await claim(tx, b.id, day, hours);
    await log(tx, b.id, 'customer', free ? 'confirmed' : 'held');
    return b;
  });
}

const byToken = async (tx: Q, token: string) => {
  const [b] = await tx<Booking[]>`select * from bookings where token = ${token}`;
  if (!b) throw new AppError('not_found', 'বুকিং পাওয়া যায়নি।', 404);
  return b;
};
const byId = async (tx: Q, id: unknown) => {
  const [b] = /^\d{1,15}$/.test(String(id)) ? await tx<Booking[]>`select * from bookings where id = ${String(id)}` : [];
  if (!b) throw new AppError('not_found', 'বুকিং পাওয়া যায়নি।', 404);
  return b;
};

export const isLapsed = (b: Booking) => b.status === 'held' && b.hold_expires_at!.getTime() <= Date.now();

/** Someone paid. If their hold ran out we still give them the slot when it is free and not started;
 *  otherwise the money is recorded as owed back, never lost. */
async function secure(tx: Tx, b: Booking): Promise<boolean> {
  if (b.status === 'review' || b.status === 'confirmed') return true;
  if (b.status === 'cancelled') return false;
  if (b.hours.some((h) => slotStart(b.day, h) <= Date.now()) && (b.status === 'expired' || isLapsed(b))) return false;
  try { await claim(tx, b.id, b.day, b.hours); return true; }
  catch (e) { if (e instanceof AppError && e.code === 'slot_taken') return false; throw e; }
}

export async function submitTrx(sql: Sql, token: string, method: unknown, rawTrx: unknown) {
  const trx = String(rawTrx ?? '').trim().toUpperCase();
  if (method !== 'bkash' && method !== 'nagad') throw new AppError('bad_method', 'পেমেন্ট মাধ্যম বেছে নিন।');
  if (!/^[A-Z0-9]{8,12}$/.test(trx)) throw new AppError('bad_trx', 'TrxID সঠিক নয়। SMS থেকে দেখে আবার লিখুন।');
  return exclusive(sql, async (tx) => {
    const b = await byToken(tx, token);
    const [dup] = await tx`select booking_id from payments where method = ${method} and trx_id = ${trx} and status <> 'rejected'`;
    if (dup) {
      if (dup.booking_id === b.id) return { booking: b, secured: b.status === 'review' || b.status === 'confirmed', repeat: true };
      throw new AppError('trx_used', 'এই TrxID আগে ব্যবহার হয়েছে।', 409);
    }
    if (b.status === 'cancelled') throw new AppError('cancelled', 'বুকিংটি বাতিল হয়েছে।', 409);
    if (b.status === 'confirmed' || b.status === 'review') throw new AppError('already', 'এই বুকিংয়ের পেমেন্ট আগেই জমা হয়েছে।', 409);
    const secured = await secure(tx, b);
    await tx`insert into payments (id, booking_id, method, trx_id, amount, status)
      values (${newToken()}, ${b.id}, ${method}, ${trx}, ${b.pay_now}, ${secured ? 'submitted' : 'refund_due'})`;
    if (!secured) await release(tx, b.id);
    const [u] = await tx<Booking[]>`update bookings set status = ${secured ? 'review' : 'cancelled'},
      cancel_reason = ${secured ? null : 'late_payment'} where id = ${b.id} returning *`;
    await log(tx, b.id, 'customer', secured ? 'trx_submitted' : 'late_payment');
    return { booking: u, secured, repeat: false };
  });
}

/** Opens a gateway attempt and gives the customer one extension while they are on the bank's page. */
export const startGateway = (sql: Sql, token: string) =>
  exclusive(sql, async (tx) => {
    const b = await byToken(tx, token);
    if (b.status !== 'held' || isLapsed(b)) throw new AppError('expired', 'সময় শেষ। আবার স্লট বেছে নিন।', 409);
    if (!b.hold_extended)
      await tx`update bookings set hold_extended = true, hold_expires_at = greatest(hold_expires_at, now() + interval '15 minutes') where id = ${b.id}`;
    const id = newToken();
    await tx`insert into payments (id, booking_id, method, amount, status) values (${id}, ${b.id}, 'gateway', ${b.pay_now}, 'initiated')`;
    return { booking: b, paymentId: id };
  });

/** Called only after the gateway itself confirmed the payment. Safe to call any number of times. */
export const gatewayPaid = (sql: Sql, paymentId: string, trx: string, amount: number) =>
  exclusive(sql, async (tx) => {
    const [p] = await tx`select * from payments where id = ${paymentId} and method = 'gateway'`;
    if (!p) throw new AppError('not_found', 'পেমেন্ট পাওয়া যায়নি।', 404);
    const b = await byId(tx, p.booking_id);
    if (p.status !== 'initiated') return { booking: b, changed: false };
    if (amount < p.amount) throw new AppError('amount', 'পেমেন্টের পরিমাণ মেলেনি।', 409);
    // Already paid another way: this is a second payment for the same booking.
    const secured = b.status !== 'review' && b.status !== 'confirmed' && (await secure(tx, b));
    await tx`update payments set status = ${secured ? 'verified' : 'refund_due'}, trx_id = ${trx} where id = ${p.id}`;
    await log(tx, b.id, 'gateway', secured ? 'confirmed' : 'refund_due');
    if (secured) await tx`update bookings set status = 'confirmed', paid = paid + ${p.amount}, cancel_reason = null where id = ${b.id}`;
    else if (b.status === 'held' || b.status === 'expired') {
      await release(tx, b.id);
      await tx`update bookings set status = 'cancelled', cancel_reason = 'late_payment' where id = ${b.id}`;
    }
    return { booking: await byId(tx, b.id), changed: true };
  });

async function cancelIn(tx: Tx, b: Booking, actor: string, reason: string, refund: boolean) {
  await release(tx, b.id);
  // Money that has reached us is owed back, unless the late-cancel rule applies.
  if (refund) await tx`update payments set status = 'refund_due' where booking_id = ${b.id} and status in ('submitted','verified')`;
  await tx`update bookings set status = 'cancelled', cancel_reason = ${reason} where id = ${b.id}`;
  await log(tx, b.id, actor, 'cancelled:' + reason);
}
/** Online payments that were started but never confirmed to us. */
export const openAttempts = async (sql: Q, token: string) =>
  (await sql`select p.id from payments p join bookings b on b.id = p.booking_id
    where b.token = ${token} and p.status = 'initiated' and p.created_at > now() - interval '3 days' order by p.created_at desc limit 5`).map((r) => r.id as string);
export const canRefund = (b: Booking, s: Settings) => slotStart(b.day, Math.min(...b.hours)) - Date.now() >= s.cancelHours * 3600_000;

export const customerCancel = (sql: Sql, token: string) =>
  exclusive(sql, async (tx) => {
    const b = await byToken(tx, token);
    if (b.status === 'cancelled' || b.status === 'expired') return b;
    if (slotStart(b.day, Math.min(...b.hours)) <= Date.now()) throw new AppError('started', 'খেলা শুরু হয়ে গেছে, এখন বাতিল করা যাবে না।', 409);
    await cancelIn(tx, b, 'customer', 'customer', canRefund(b, await getSettings(tx)));
    return byToken(tx, token);
  });

export const addReview = (sql: Sql, token: string, rating: unknown, body: unknown) =>
  exclusive(sql, async (tx) => {
    const b = await byToken(tx, token);
    const text = String(body ?? '').trim().slice(0, 500);
    if (b.status !== 'confirmed' || slotEnd(b.day, Math.max(...b.hours)) > Date.now())
      throw new AppError('not_yet', 'খেলা শেষে মতামত দিতে পারবেন।', 409);
    if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5 || text.length < 5)
      throw new AppError('bad_review', 'রেটিং দিন আর কয়েকটি কথা লিখুন।');
    await tx`insert into reviews (booking_id, name, rating, body) values (${b.id}, ${b.name}, ${rating as number}, ${text}) on conflict do nothing`;
  });

export async function publicBooking(sql: Q, token: string) {
  const b = await byToken(sql, token);
  const s = await getSettings(sql);
  const [pay] = await sql`select method, trx_id, status from payments where booking_id = ${b.id} and status <> 'initiated' order by created_at desc limit 1`;
  const [rev] = await sql`select 1 from reviews where booking_id = ${b.id}`;
  return {
    code: b.code, status: isLapsed(b) ? 'expired' : b.status, name: b.name, phone: b.phone, day: b.day, hours: b.hours,
    subtotal: b.subtotal, discount: b.discount, total: b.total, payNow: b.pay_now, paid: b.paid,
    msLeft: b.status === 'held' ? Math.max(0, b.hold_expires_at!.getTime() - Date.now()) : 0,
    reason: b.cancel_reason, refundable: canRefund(b, s), started: slotStart(b.day, Math.min(...b.hours)) <= Date.now(),
    ended: slotEnd(b.day, Math.max(...b.hours)) <= Date.now(), reviewed: !!rev,
    unsettled: b.status !== 'confirmed' && b.status !== 'review' && (await openAttempts(sql, token)).length > 0,
    payment: pay ? { method: pay.method, trx: pay.trx_id, status: pay.status } : null,
  };
}
export type PublicBooking = Awaited<ReturnType<typeof publicBooking>>;

// ---------- Admin ----------

export const adminConfirm = (sql: Sql, id: unknown) =>
  exclusive(sql, async (tx) => {
    const b = await byId(tx, id);
    if (b.status !== 'review') throw new AppError('state', 'বুকিংটি আর যাচাইয়ের অপেক্ষায় নেই।', 409);
    const rows = await tx`update payments set status = 'verified' where booking_id = ${b.id} and status = 'submitted' returning amount`;
    const paid = rows.reduce((n, r) => n + r.amount, 0);
    await tx`update bookings set status = 'confirmed', paid = paid + ${paid} where id = ${b.id}`;
    await log(tx, b.id, 'admin', 'confirmed');
    return byId(tx, id);
  });
/** The TrxID was not real: free the slot, owe nothing. */
export const adminReject = (sql: Sql, id: unknown) =>
  exclusive(sql, async (tx) => {
    const b = await byId(tx, id);
    if (b.status !== 'review') throw new AppError('state', 'বুকিংটি আর যাচাইয়ের অপেক্ষায় নেই।', 409);
    await tx`update payments set status = 'rejected' where booking_id = ${b.id} and status = 'submitted'`;
    await cancelIn(tx, b, 'admin', 'payment_not_found', false);
    return byId(tx, id);
  });
export const adminCancel = (sql: Sql, id: unknown, refund: boolean) =>
  exclusive(sql, async (tx) => {
    const b = await byId(tx, id);
    if (b.status === 'cancelled' || b.status === 'expired') return b;
    await cancelIn(tx, b, 'admin', 'admin', refund);
    return byId(tx, id);
  });
export const adminCollect = (sql: Sql, id: unknown, amount: unknown) =>
  exclusive(sql, async (tx) => {
    const b = await byId(tx, id);
    const n = Number(amount);
    if (b.status !== 'confirmed' || !Number.isInteger(n) || n <= 0 || b.paid + n > b.total)
      throw new AppError('amount', 'টাকার পরিমাণ সঠিক নয়।', 409);
    await tx`insert into payments (id, booking_id, method, amount, status) values (${newToken()}, ${b.id}, 'cash', ${n}, 'verified')`;
    await tx`update bookings set paid = paid + ${n} where id = ${b.id}`;
    await log(tx, b.id, 'admin', 'collected:' + n);
    return byId(tx, id);
  });
export const adminRefunded = (sql: Sql, paymentId: unknown) =>
  exclusive(sql, async (tx) => {
    const [p] = await tx`update payments set status = 'refunded' where id = ${String(paymentId)} and status = 'refund_due' returning *`;
    if (!p) throw new AppError('state', 'রিফান্ডটি আগেই সম্পন্ন হয়েছে।', 409);
    await tx`update bookings set paid = greatest(0, paid - ${p.amount}) where id = ${p.booking_id}`;
    await log(tx, p.booking_id, 'admin', 'refunded:' + p.amount);
  });
/** Same price, new time. The old hours are only released if the new ones were won. */
export const adminMove = (sql: Sql, id: unknown, day: unknown, rawHours: unknown) =>
  exclusive(sql, async (tx) => {
    const hours = cleanHours(rawHours);
    if (!isDay(day)) throw new AppError('bad_day', 'তারিখ সঠিক নয়।');
    const b = await byId(tx, id);
    if (b.status !== 'confirmed' && b.status !== 'review') throw new AppError('state', 'এই বুকিং সরানো যাবে না।', 409);
    if (hours.length !== b.hours.length) throw new AppError('bad_hours', 'আগের সমান সংখ্যক স্লট বেছে নিন।');
    if (hours.some((h) => slotStart(day, h) <= Date.now())) throw new AppError('slot_past', 'সময়টি পার হয়ে গেছে।', 409);
    await claim(tx, b.id, day, hours);
    await tx`update bookings set day = ${day}, hours = ${hours} where id = ${b.id}`;
    await log(tx, b.id, 'admin', `moved:${b.day}/${b.hours.join('+')}`);
    return byId(tx, id);
  });

/** Phone bookings, weekly regulars and maintenance blocks. Weeks that clash are reported, the rest are booked. */
export async function adminCreate(sql: Sql, input: any) {
  const block = input.kind === 'block';
  const hours = cleanHours(input.hours);
  const name = String(input.name ?? '').trim().slice(0, 60) || (block ? 'মাঠ বন্ধ' : '');
  const phone = block ? '' : cleanPhone(input.phone);
  const weeks = Math.min(26, Math.max(1, Math.round(Number(input.weeks)) || 1));
  if (!name) throw new AppError('bad_name', 'নাম লিখুন।');
  if (phone === null) throw new AppError('bad_phone', 'সঠিক মোবাইল নম্বর দিন।');
  if (!isDay(input.day)) throw new AppError('bad_day', 'তারিখ সঠিক নয়।');
  const made: Booking[] = [], clashes: string[] = [];
  for (let w = 0; w < weeks; w++) {
    const day = addDays(input.day, w * 7);
    try {
      made.push(await exclusive(sql, async (tx) => {
        const s = await getSettings(tx);
        if (hours.some((h) => slotEnd(day, h) <= Date.now())) throw new AppError('slot_past', 'সময়টি পার হয়ে গেছে।', 409);
        const list = hours.reduce((n, h) => n + priceOf(s, day, h), 0);
        const custom = input.price === '' || input.price == null ? list : Math.round(Number(input.price));
        const total = block ? 0 : custom;
        if (!(total >= 0 && total <= 1000000)) throw new AppError('amount', 'দাম সঠিক নয়।');
        const [b] = await tx<Booking[]>`
          insert into bookings (code, token, kind, source, status, name, phone, day, hours, subtotal, total, note)
          values (${newCode()}, ${newToken()}, ${block ? 'block' : 'booking'}, 'admin', 'confirmed', ${name}, ${phone}, ${day}, ${hours},
            ${total}, ${total}, ${String(input.note ?? '').slice(0, 300)}) returning *`;
        await claim(tx, b.id, day, hours);
        await log(tx, b.id, 'admin', 'created');
        return b;
      }));
    } catch (e) {
      if (weeks === 1 || !(e instanceof AppError) || e.code !== 'slot_taken') throw e;
      clashes.push(day);
    }
  }
  return { made, clashes };
}

export async function adminOverview(sql: Sql, day: string) {
  const s = await getSettings(sql);
  const [bookings, review, refunds, [avail], reviews] = await Promise.all([
    sql`select id, code, token, kind, source, status, name, phone, day, hours, total, pay_now, paid, note, hold_expires_at from bookings
      where day = ${day} and (status in ('review','confirmed') or (status = 'held' and hold_expires_at > now())) order by hours[1]`,
    sql`select b.id, b.code, b.token, b.name, b.phone, b.day, b.hours, b.total, b.pay_now, p.method, p.trx_id, p.amount, p.created_at as paid_at
      from bookings b join payments p on p.booking_id = b.id and p.status = 'submitted' where b.status = 'review' order by p.created_at`,
    sql`select p.id, p.amount, p.method, p.trx_id, b.name, b.phone, b.code, b.cancel_reason from payments p join bookings b on b.id = p.booking_id
      where p.status = 'refund_due' order by p.created_at`,
    availability(sql, s, day, 1),
    sql`select booking_id, name, rating, body from reviews where not approved order by created_at`,
  ]);
  return { day, state: avail.state, settings: s, bookings, review, refunds, reviews };
}
export type Overview = Awaited<ReturnType<typeof adminOverview>>;

/** Seven days at a glance: f free, h paying, r waiting for staff, b booked, k closed by staff, p past, x shut. */
export async function adminWeek(sql: Sql, from: string) {
  const s = await getSettings(sql);
  const [days, rows] = await Promise.all([
    availability(sql, s, from, 7),
    sql`select s.day, s.hour, case when b.kind = 'block' then 'k' when b.status = 'review' then 'r' when b.status = 'held' then 'h' else 'b' end as c
      from slots s join bookings b on b.id = s.booking_id
      where s.day >= ${from} and s.day < ${addDays(from, 7)} and not (b.status = 'held' and b.hold_expires_at <= now())`,
  ]);
  const by = new Map(rows.map((r) => [`${r.day}:${r.hour}`, r.c as string]));
  return { days: days.map((d) => ({ day: d.day, state: [...d.state].map((c, i) => by.get(`${d.day}:${i + 6}`) ?? c).join('') })) };
}

export async function adminReport(sql: Sql, from: string, to: string) {
  const [[t], byHour] = await Promise.all([
    sql`select count(*)::int as bookings, coalesce(sum(cardinality(hours)),0)::int as hours, coalesce(sum(total),0)::int as billed,
      -- Counts every payment kept, including advances kept after a late cancellation.
      (select coalesce(sum(p.amount),0)::int from payments p join bookings x on x.id = p.booking_id where p.status = 'verified' and x.day between ${from} and ${to}) as collected
      from bookings where kind = 'booking' and status = 'confirmed' and day between ${from} and ${to}`,
    sql`select h as hour, count(*)::int as n from bookings, unnest(hours) h
      where kind = 'booking' and status = 'confirmed' and day between ${from} and ${to} group by h order by h`,
  ]);
  return { ...t, byHour };
}
/** Who did what to a booking, and every payment on it. */
export async function adminHistory(sql: Sql, id: unknown) {
  const b = await byId(sql, id);
  const [events, payments] = await Promise.all([
    sql`select actor, action, at from events where booking_id = ${b.id} order by id`,
    sql`select method, trx_id, amount, status, created_at from payments where booking_id = ${b.id} and status <> 'initiated' order by created_at`,
  ]);
  return { events, payments };
}
const cell = (v: unknown) => {
  const s = String(v ?? '');
  // A name that starts like a formula must stay text when the file is opened in Excel.
  return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
};
/** A spreadsheet of bookings: for accounts, and as the owner's own copy. */
export async function adminExport(sql: Sql, from: string, to: string) {
  const rows = await sql`select b.*, (select string_agg(p.method || coalesce(' ' || p.trx_id, '') || ' ' || p.amount || ' ' || p.status, '; ' order by p.created_at)
      from payments p where p.booking_id = b.id and p.status <> 'initiated') as payments
    from bookings b where kind = 'booking' and status in ('review', 'confirmed', 'cancelled') and day between ${from} and ${to} order by day, hours[1]`;
  const head = ['Code', 'Date', 'Time', 'Name', 'Phone', 'Status', 'Source', 'Total', 'Discount', 'Coupon', 'Paid', 'Due', 'Payments', 'Note', 'Booked at'];
  const { hoursLabel } = fmt('en');
  return '\ufeff' + [head.map(cell), ...rows.map((b) => [
    ...[b.code, b.day, hoursLabel(b.hours), b.name].map(cell), '"=""' + String(b.phone).replace(/\D/g, '') + '""' + '"',
    ...[b.status, b.source, b.total, b.discount, b.coupon, b.paid, b.status === 'confirmed' ? b.total - b.paid : 0, b.payments, b.note, new Date(b.created_at.getTime() + 6 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')].map(cell),
  ])].map((r) => r.join(',')).join('\r\n');
}
export const adminSearch = (sql: Sql, q: string) => {
  const like = '%' + q.trim().replace(/[%_\\]/g, '\\$&') + '%';
  return sql`select id, code, token, name, phone, day, hours, status, total, paid from bookings where kind = 'booking'
    and (name ilike ${like} or phone like ${like} or code ilike ${like}) order by day desc limit 30`;
};

/** True when under the limit; counts this attempt. */
export async function allow(sql: Sql, key: string, max: number, minutes: number) {
  // Counted one at a time per key, so sending many requests at once does not get around the limit.
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(862102, hashtext(${key}))`;
    await tx`delete from attempts where at < now() - interval '1 day'`;
    const [{ n }] = await tx`select count(*)::int as n from attempts where key = ${key} and at > now() - ${minutes} * interval '1 minute'`;
    if (n >= max) return false;
    await tx`insert into attempts (key) values (${key})`;
    return true;
  }) as Promise<boolean>;
}
