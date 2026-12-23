// Shared by server and browser. Bangladesh is UTC+6 all year, so plain arithmetic is exact.
// An "arena day" runs 06:00 -> 06:00: Thursday's 1 AM slot is the one after Thursday night.
export const FIRST_HOUR = 6;
export const LAST_HOUR = 29;
const H = 3600_000;

export type Band = 'morning' | 'afternoon' | 'evening' | 'late';
export const BANDS: { id: Band; from: number; name: string; short: string }[] = [
  { id: 'morning', from: 6, name: 'সকাল', short: 'সকাল' },
  { id: 'afternoon', from: 12, name: 'দুপুর ও বিকেল', short: 'দুপুর' },
  { id: 'evening', from: 18, name: 'সন্ধ্যা ও রাত', short: 'সন্ধ্যা' },
  { id: 'late', from: 24, name: 'রাত ১২টার পর', short: 'মাঝরাত' },
];
export const bandOf = (hour: number): Band =>
  hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : hour < 24 ? 'evening' : 'late';

export const bn = (v: number | string) => String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
export const toAscii = (v: string) => v.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
export const taka = (n: number) => {
  const s = String(n);
  const head = s.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',');
  return '৳' + bn(head ? head + ',' + s.slice(-3) : s);
};

export const isDay = (d: unknown): d is string =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 24 * H).toISOString().slice(0, 10);
/** The arena day in progress: Dhaka time (+6h) shifted back 6h for the 6 AM start = the UTC date. */
export const arenaToday = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
/** Real instant a slot starts. */
export const slotStart = (day: string, hour: number) => Date.parse(day) + (hour - 6) * H;
export const slotEnd = (day: string, hour: number) => slotStart(day, hour) + H;

export const weekday = (day: string) => new Date(day).getUTCDay();
const WD = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];
const MO = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
export const wdName = (day: string) => WD[weekday(day)];
export const dayNum = (day: string) => bn(+day.slice(8));
export const monthName = (day: string) => MO[+day.slice(5, 7) - 1];
export const dayLabel = (day: string) => `${wdName(day)}বার, ${dayNum(day)} ${monthName(day)}`;
/** Between midnight and 6 AM the arena day still running is "this night"; "today" is the calendar date. */
export const relDay = (day: string, now = Date.now()) => {
  const today = new Date(now + 6 * H).toISOString().slice(0, 10);
  return day === today ? 'আজ' : day === addDays(today, 1) ? 'কাল' : day === addDays(today, -1) ? 'এই রাত' : wdName(day);
};

const period = (h: number) => {
  h %= 24;
  return h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
};
const clock = (h: number) => bn(h % 12 || 12) + 'টা';
export const hourRange = (h: number, end = h + 1) => `${period(h)} ${clock(h)}–${clock(end)}`;
/** [19,20,22] -> "সন্ধ্যা ৭টা–৯টা, রাত ১০টা–১১টা" */
export const hoursLabel = (hours: number[]) => {
  const s = [...hours].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const a = s[i];
    while (s[i + 1] === s[i] + 1) i++;
    out.push(hourRange(a, s[i] + 1));
  }
  return out.join(', ');
};
/** Spells out the calendar date for after-midnight slots, the usual cause of turning up on the wrong night. */
export const lateNote = (day: string, hours: number[]) =>
  hours.some((h) => h >= 24)
    ? `রাত ১২টার পরের সময়টি ${dayLabel(day)} দিবাগত রাতে, অর্থাৎ ক্যালেন্ডারে ${dayNum(addDays(day, 1))} ${monthName(addDays(day, 1))}।`
    : '';
export const dhakaTime = (iso: string | number | Date) => {
  const d = new Date(new Date(iso).getTime() + 6 * H);
  return `${dayNum(d.toISOString().slice(0, 10))} ${monthName(d.toISOString().slice(0, 10))}, ${period(d.getUTCHours())} ${bn(d.getUTCHours() % 12 || 12)}:${bn(String(d.getUTCMinutes()).padStart(2, '0'))}`;
};

export const cleanPhone = (raw: unknown) => {
  const p = toAscii(String(raw ?? '')).replace(/[\s\-()+]/g, '').replace(/^(00)?880?(?=1)/, '0');
  return /^01[3-9]\d{8}$/.test(p) ? p : null;
};
