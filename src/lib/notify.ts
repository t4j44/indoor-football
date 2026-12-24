import { env } from './env';
import { bn, dayLabel, hoursLabel, taka } from './time';
import type { Booking } from './engine';

export const alertsOn = () => !!(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_CHAT_ID'));
/** Tells staff on Telegram. Never lets a messaging problem break a booking. */
export const notify = (title: string, b: Booking, extra = '') =>
  tell(`${title}\n${b.name} · ${b.phone}\n${dayLabel(b.day)}\n${hoursLabel(b.hours)}\nমোট ${taka(b.total)}, কোড ${bn(b.code)}${extra ? '\n' + extra : ''}`);

export async function tell(text: string) {
  const token = env('TELEGRAM_BOT_TOKEN'), chat = env('TELEGRAM_CHAT_ID');
  if (!token || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text }), signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) console.error('telegram refused the message', r.status);
    return r.ok;
  } catch { console.error('telegram message failed'); return false; }
}
