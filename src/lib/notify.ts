import { env } from './env';
import { bn, dayLabel, hoursLabel, taka } from './time';
import type { Booking } from './engine';

/** Tells staff on Telegram. Never lets a messaging problem break a booking. */
export async function notify(title: string, b: Booking, extra = '') {
  const token = env('TELEGRAM_BOT_TOKEN'), chat = env('TELEGRAM_CHAT_ID');
  if (!token || !chat) return;
  const text = `${title}\n${b.name} · ${b.phone}\n${dayLabel(b.day)}\n${hoursLabel(b.hours)}\nমোট ${taka(b.total)}, কোড ${bn(b.code)}${extra ? '\n' + extra : ''}`;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text }), signal: AbortSignal.timeout(4000),
    });
  } catch { console.error('telegram message failed'); }
}
