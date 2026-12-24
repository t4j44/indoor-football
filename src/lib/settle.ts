import type { Sql } from 'postgres';
import { gatewayPaid } from './engine';
import type { Paid } from './gateway';
import { notify, tell } from './notify';

/** Books a payment the gateway has vouched for, and tells staff. Repeats change nothing. */
export async function settle(sql: Sql, p: Paid) {
  // Money has moved but the gateway suspects fraud: a person decides, in the gateway's own dashboard.
  if (p.risky) { await tell(`ঝুঁকিপূর্ণ অনলাইন পেমেন্ট, SSLCommerz ড্যাশবোর্ডে দেখুন\n${p.trx}, ৳${p.amount}`); return; }
  const { booking, changed } = await gatewayPaid(sql, p.paymentId, p.trx, p.amount);
  if (changed) await notify(booking.status === 'confirmed' ? 'নতুন বুকিং নিশ্চিত, টাকা পেয়েছি' : 'রিফান্ড দিতে হবে', booking);
}
