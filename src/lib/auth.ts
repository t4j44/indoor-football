import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from './env';

const DAYS = 14;
// The password hash is part of the key, so changing the password signs everyone out.
const sign = (v: string) => createHmac('sha256', env('SESSION_SECRET') + env('ADMIN_PASSWORD_HASH')).update(v).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ready = () => env('SESSION_SECRET').length >= 16 && env('ADMIN_PASSWORD_HASH').includes(':');

export function checkPassword(pw: string) {
  if (!ready()) return false;
  const [salt, hash] = env('ADMIN_PASSWORD_HASH').split(':');
  return same(scryptSync(pw, salt, 32).toString('hex'), hash);
}
export const SESSION = 'mda_admin';
export const sessionAge = DAYS * 86400;
export const newSession = () => {
  const exp = String(Date.now() + sessionAge * 1000);
  return `${exp}.${sign(exp)}`;
};
export const validSession = (v?: string) => {
  const [exp, mac] = (v ?? '').split('.');
  return ready() && !!mac && Number(exp) > Date.now() && same(mac, sign(exp));
};
