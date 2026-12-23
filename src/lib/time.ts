// Shared by server and browser. Bangladesh is UTC+6 all year, so plain arithmetic is exact.
// An "arena day" runs 06:00 -> 06:00: Thursday's 1 AM slot is the one after Thursday night.
export const FIRST_HOUR = 6;
export const LAST_HOUR = 29;
const H = 3600_000;

export type Band = 'morning' | 'afternoon' | 'evening' | 'late';
export type Lang = 'bn' | 'en';
/** t('বাংলা', 'English'): both languages sit side by side in the code, so neither can go missing. */
export const tr = (l: Lang) => (b: string, e: string) => (l === 'en' ? e : b);
export const BANDS: { id: Band; from: number; name: Record<Lang, string>; short: Record<Lang, string> }[] = [
  { id: 'morning', from: 6, name: { bn: 'সকাল', en: 'Morning' }, short: { bn: 'সকাল', en: 'Morning' } },
  { id: 'afternoon', from: 12, name: { bn: 'দুপুর ও বিকেল', en: 'Afternoon' }, short: { bn: 'দুপুর', en: 'Midday' } },
  { id: 'evening', from: 18, name: { bn: 'সন্ধ্যা ও রাত', en: 'Evening' }, short: { bn: 'সন্ধ্যা', en: 'Evening' } },
  { id: 'late', from: 24, name: { bn: 'রাত ১২টার পর', en: 'After midnight' }, short: { bn: 'মাঝরাত', en: 'Late' } },
];
export const bandOf = (hour: number): Band =>
  hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : hour < 24 ? 'evening' : 'late';

export const bn = (v: number | string) => String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
export const toAscii = (v: string) => v.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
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
const WD = {
  bn: ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};
const MO = {
  bn: ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const period = (h: number) => {
  h %= 24;
  return h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
};
const ampm = (h: number) => (h % 24 < 12 ? 'AM' : 'PM');

/** Every date, time, number and price the public sees, in the chosen language. */
export const fmt = (l: Lang) => {
  const en = l === 'en';
  const num = (v: number | string) => (en ? String(v) : bn(v));
  const taka = (n: number) => {
    const s = String(n);
    const head = s.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',');
    return '৳' + num(head ? head + ',' + s.slice(-3) : s);
  };
  const wdName = (day: string) => (en ? WD.en[weekday(day)].slice(0, 3) : WD.bn[weekday(day)]);
  const dayNum = (day: string) => num(+day.slice(8));
  const monthName = (day: string) => MO[l][+day.slice(5, 7) - 1];
  const dayLabel = (day: string) => (en ? WD.en[weekday(day)] : WD.bn[weekday(day)] + 'বার') + `, ${dayNum(day)} ${monthName(day)}`;
  /** Between midnight and 6 AM the arena day still running is "this night"; "today" is the calendar date. */
  const relDay = (day: string, now = Date.now()) => {
    const today = new Date(now + 6 * H).toISOString().slice(0, 10);
    return day === today ? (en ? 'Today' : 'আজ') : day === addDays(today, 1) ? (en ? 'Tomorrow' : 'কাল') : day === addDays(today, -1) ? (en ? 'Tonight' : 'এই রাত') : wdName(day);
  };
  const hourShort = (h: number) => (en ? `${h % 12 || 12} ${ampm(h)}` : `${period(h)} ${bn(h % 12 || 12)}টা`);
  const hourRange = (h: number, end = h + 1) => en
    ? `${h % 12 || 12}${ampm(h) === ampm(end) ? '' : ' ' + ampm(h)}–${end % 12 || 12} ${ampm(end)}`
    : `${period(h)} ${bn(h % 12 || 12)}টা–${bn(end % 12 || 12)}টা`;
  /** [19,20,22] -> "সন্ধ্যা ৭টা–৯টা, রাত ১০টা–১১টা" */
  const hoursLabel = (hours: number[]) => {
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
  const lateNote = (day: string, hours: number[]) => {
    if (!hours.some((h) => h >= 24)) return '';
    const next = addDays(day, 1);
    return en
      ? `After midnight means the night of ${dayLabel(day)}, so the calendar will say ${dayNum(next)} ${monthName(next)}.`
      : `রাত ১২টার পরের সময়টি ${dayLabel(day)} দিবাগত রাতে, অর্থাৎ ক্যালেন্ডারে ${dayNum(next)} ${monthName(next)}।`;
  };
  const dhakaTime = (iso: string | number | Date) => {
    const d = new Date(new Date(iso).getTime() + 6 * H), day = d.toISOString().slice(0, 10), h = d.getUTCHours();
    const clock = `${num(h % 12 || 12)}:${num(String(d.getUTCMinutes()).padStart(2, '0'))}`;
    return `${dayNum(day)} ${monthName(day)}, ${en ? `${clock} ${ampm(h)}` : `${period(h)} ${clock}`}`;
  };
  return { num, taka, wdName, dayNum, monthName, dayLabel, relDay, hourShort, hourRange, hoursLabel, lateNote, dhakaTime };
};
export type Fmt = ReturnType<typeof fmt>;
export const { taka, dayLabel, relDay, hoursLabel } = fmt('bn');

export const cleanPhone = (raw: unknown) => {
  const p = toAscii(String(raw ?? '')).replace(/[\s\-()+]/g, '').replace(/^(00)?880?(?=1)/, '0');
  return /^01[3-9]\d{8}$/.test(p) ? p : null;
};
