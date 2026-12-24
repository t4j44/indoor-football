import { AppError } from './engine';
import { cleanPhone, toAscii } from './time';

/** Refuses mistakes that would cost money: a blank price means free bookings, a wrong number means payments to a stranger. */
export function checkSettings(i: any, online: boolean) {
  const out = { ...i };
  for (const w of ['weekday', 'weekend'] as const) for (const b of ['morning', 'afternoon', 'evening', 'late'] as const)
    if (!(Number(toAscii(String(i?.[w]?.[b] ?? ''))) >= 1)) throw new AppError('bad_price', 'প্রতিটি সময়ের দাম লিখুন। খালি বা শূন্য রাখলে স্লট ফ্রি হয়ে যাবে।');
  for (const k of ['advance', 'holdMinutes', 'maxSlots', 'daysAhead']) if (!(Number(i?.[k]) >= 1)) throw new AppError('bad_number', 'অ্যাডভান্স ও বুকিংয়ের নিয়মে শূন্যের বেশি সংখ্যা দিন।');
  if (String(i?.cancelHours ?? '').trim() === '' || !(Number(i.cancelHours) >= 0)) throw new AppError('bad_number', 'অ্যাডভান্স ও বুকিংয়ের নিয়মে শূন্যের বেশি সংখ্যা দিন।');
  for (const k of ['bkash', 'nagad', 'whatsapp']) {
    if (!String(i?.[k] ?? '').trim()) { out[k] = ''; continue; }
    out[k] = cleanPhone(i[k]);
    if (!out[k]) throw new AppError('bad_wallet', 'বিকাশ, নগদ বা হোয়াটসঅ্যাপ নম্বরটি সঠিক নয়। ১১ সংখ্যার নম্বর দিন।');
  }
  if (i?.acceptOnline && !out.bkash && !out.nagad && !online) throw new AppError('no_wallet', 'টাকা নেওয়ার জন্য অন্তত একটি বিকাশ বা নগদ নম্বর দিন।');
  return out;
}
