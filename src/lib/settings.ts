import { bandOf, weekday, FIRST_HOUR, LAST_HOUR, type Band } from './time';

type Prices = Record<Band, number>;
export interface Settings {
  configured: boolean;
  acceptOnline: boolean;
  phone: string; whatsapp: string;
  address: string; mapUrl: string; directions: string;
  facilities: string;
  bkash: string; nagad: string;
  openFrom: number; openTo: number;
  weekday: Prices; weekend: Prices;
  advance: number; holdMinutes: number; maxSlots: number; daysAhead: number; cancelHours: number;
}
// Prices here are starting points only. Nothing is shown to the public until the owner saves settings once.
export const DEFAULTS: Settings = {
  configured: false, acceptOnline: true,
  phone: '', whatsapp: '', address: '', mapUrl: '', directions: '', facilities: '',
  bkash: '', nagad: '',
  openFrom: FIRST_HOUR, openTo: LAST_HOUR + 1,
  weekday: { morning: 1000, afternoon: 1000, evening: 1800, late: 1200 },
  weekend: { morning: 1200, afternoon: 1200, evening: 2000, late: 1400 },
  advance: 500, holdMinutes: 10, maxSlots: 4, daysAhead: 14, cancelHours: 24,
};
/** Friday and Saturday. */
export const isWeekend = (day: string) => weekday(day) === 5 || weekday(day) === 6;
export const priceOf = (s: Pick<Settings, 'weekday' | 'weekend'>, day: string, hour: number) =>
  (isWeekend(day) ? s.weekend : s.weekday)[bandOf(hour)];

const int = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
/** Coerces anything the admin form sends into a valid settings object. */
export function parseSettings(x: any): Settings {
  const prices = (p: any, d: Prices): Prices => ({
    morning: int(p?.morning, 0, 100000, d.morning), afternoon: int(p?.afternoon, 0, 100000, d.afternoon),
    evening: int(p?.evening, 0, 100000, d.evening), late: int(p?.late, 0, 100000, d.late),
  });
  const openFrom = int(x.openFrom, FIRST_HOUR, LAST_HOUR, FIRST_HOUR);
  const mapUrl = str(x.mapUrl, 500);
  return {
    configured: !!x.configured, acceptOnline: !!x.acceptOnline,
    phone: str(x.phone, 20), whatsapp: str(x.whatsapp, 20),
    address: str(x.address, 300), mapUrl: /^https:\/\//.test(mapUrl) ? mapUrl : '',
    directions: str(x.directions, 1000), facilities: str(x.facilities, 1000),
    bkash: str(x.bkash, 20), nagad: str(x.nagad, 20),
    openFrom, openTo: int(x.openTo, openFrom + 1, LAST_HOUR + 1, LAST_HOUR + 1),
    weekday: prices(x.weekday, DEFAULTS.weekday), weekend: prices(x.weekend, DEFAULTS.weekend),
    advance: int(x.advance, 0, 100000, 500), holdMinutes: int(x.holdMinutes, 3, 60, 10),
    maxSlots: int(x.maxSlots, 1, 12, 4), daysAhead: int(x.daysAhead, 1, 60, 14),
    cancelHours: int(x.cancelHours, 0, 168, 24),
  };
}
