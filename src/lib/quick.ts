// The home page's slot picker. The server draws it first, the browser redraws it on taps, with this same code.
import { priceOf, type Settings } from './settings';
import { bandOf, fmt, slotStart, tr, type Band, type Lang } from './time';

export type Day = { day: string; state: string };
type Prices = Pick<Settings, 'weekday' | 'weekend'>;
const now = (d: Day, i: number) => (d.state[i] === 'f' && slotStart(d.day, i + 6) <= Date.now() ? 'p' : d.state[i]);
const open = (d: Day, band?: Band) => [...d.state].filter((_, i) => now(d, i) === 'f' && (!band || bandOf(i + 6) === band)).length;
export const firstDay = (days: Day[], band: Band) => (days.find((d) => open(d, band)) ?? days[0]).day;

export const daysHtml = (l: Lang, days: Day[], day: string) => days.map((d) => {
  const f = fmt(l), t = tr(l), n = open(d);
  return `<button type="button" class="day${n ? '' : ' full'}" data-day="${d.day}" aria-pressed="${d.day === day}"><span>${f.relDay(d.day)}</span><b>${f.dayNum(d.day)}</b><small>${n ? t(f.num(n) + ' ফাঁকা', n + ' open') : t('সব বুকড', 'Full')}</small></button>`;
}).join('');

export const slotsHtml = (l: Lang, days: Day[], day: string, band: Band, p: Prices) => {
  const f = fmt(l), t = tr(l), d = days.find((x) => x.day === day) ?? days[0];
  const word: Record<string, string> = { b: t('বুকড', 'Booked'), h: t('কেউ পেমেন্ট করছেন', 'Someone is paying'), p: t('সময় শেষ', 'Past') };
  return [...d.state].map((_, i) => {
    const h = i + 6, c = now(d, i);
    if (c === 'x' || bandOf(h) !== band) return '';
    return c === 'f'
      ? `<a class="slot f" href="${l === 'en' ? '/en' : ''}/booking#day=${d.day}&h=${h}"><b>${f.hourRange(h)}</b><span>${f.taka(priceOf(p, d.day, h))}</span></a>`
      : `<div class="slot ${c}"><b>${f.hourRange(h)}</b><span>${word[c]}</span></div>`;
  }).join('');
};
