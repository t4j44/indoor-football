import type { Lang } from './time';

// The server answers in Bangla; these are the English versions, by error code.
const EN: Record<string, string> = {
  origin: 'This request was not accepted. Reload the page and try again.', offline: 'No internet connection. Check it and try again.', server: 'Something went wrong. Please try again.', slow_down: 'Too many attempts. Please wait a few minutes.',
  slot_taken: 'Someone just took that slot. Please pick another time.', slot_past: 'That time is no longer available. Please pick another.', closed: 'Online booking is closed right now.',
  bad_name: 'Please enter a name.', bad_phone: 'Enter a valid mobile number, like 017XXXXXXXX.', bad_day: 'We are not taking bookings for that date.', bad_hours: 'Choose a valid set of slots.', too_many: 'That is more slots than one booking allows.',
  phone_limit: 'This number already has two unfinished bookings. Finish those first.', bad_coupon: 'That code is not valid or has run out.', price_changed: 'The price has changed. Check it and confirm again.',
  bad_trx: 'That TrxID is not right. Check the SMS and try again.', bad_method: 'Choose how you paid.', trx_used: 'That TrxID has already been used.', already: 'Payment for this booking is already in.', cancelled: 'This booking was cancelled.', expired: 'Time ran out. Please choose a slot again.',
  gateway: 'The payment page could not be opened. Please try again.', started: 'The game has started, so it can’t be cancelled.', not_yet: 'You can leave a review after the game.', bad_review: 'Choose a rating and write a few words.', not_found: 'We couldn’t find that booking.',
  bad_price: 'Enter a price for every time. Blank or zero would make the slot free.', bad_number: 'The advance and booking rules need numbers above zero.', bad_wallet: 'The bKash, Nagad or WhatsApp number is not right. Use 11 digits.', no_wallet: 'Add at least one bKash or Nagad number to take payment.',
  wrong_password: 'The current password is wrong.', weak_password: 'Use at least 10 characters for the new password.', alert: 'Telegram did not accept the message. Check the bot token and chat id.',
  login: 'Wrong password, or you need to log in again.', state: 'This was already dealt with.', amount: 'That amount is not right.', bad_image: 'That photo could not be read. Try another.', too_many_images: 'You can keep 12 photos. Delete one first.',
};
export class ApiError extends Error { constructor(public code: string, message: string, public data: any = {}) { super(message); } }
export async function api<T = any>(url: string, body?: unknown, lang: Lang = 'bn'): Promise<T> {
  const fail = (code: string, bn: string, data?: any) => new ApiError(code, (lang === 'en' && (EN[code] ?? EN.server)) || bn, data);
  let res: Response;
  try {
    res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw fail('offline', 'ইন্টারনেট সংযোগ নেই। সংযোগ দেখে আবার চেষ্টা করুন।'); }
  const data = await res.json().catch(() => ({ error: 'server', message: 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' }));
  if (!res.ok) throw fail(data.error, data.message, data);
  return data;
}
/** Runs while the tab is visible, and at once when the customer comes back to it. */
export function poll(fn: () => void, ms: number) {
  const tick = () => { if (!document.hidden) fn(); };
  const id = setInterval(tick, ms);
  document.addEventListener('visibilitychange', tick);
  return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
}
