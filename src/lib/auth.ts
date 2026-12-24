import type { Sql } from 'postgres';
import { createHmac, randomBytes, scrypt as slow, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AppError } from './engine';
import { env } from './env';

const DAYS = 14;
const scrypt = promisify(slow) as (pw: string, salt: string, len: number) => Promise<Buffer>;
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** The password set in the panel, or the one from the environment if it was never changed. */
const current = async (sql: Sql) => {
  const [r] = await sql`select hash from staff_password where id = 1`;
  const hash: string = r?.hash ?? env('ADMIN_PASSWORD_HASH');
  return env('SESSION_SECRET').length >= 16 && hash.includes(':') ? hash : null;
};
// The password hash is part of the key, so changing the password signs everyone out.
const sign = (v: string, hash: string) => createHmac('sha256', env('SESSION_SECRET') + hash).update(v).digest('hex');
const matches = async (pw: string, stored: string) => {
  const [salt, hash] = stored.split(':');
  return same((await scrypt(pw, salt, 32)).toString('hex'), hash);
};

export const SESSION = 'mda_admin';
export const sessionAge = DAYS * 86400;
const issue = (hash: string) => { const exp = String(Date.now() + sessionAge * 1000); return `${exp}.${sign(exp, hash)}`; };

/** A new session for the right password, otherwise null. */
export async function logIn(sql: Sql, pw: string) {
  const hash = await current(sql);
  return hash && (await matches(pw, hash)) ? issue(hash) : null;
}
export async function validSession(sql: Sql, v?: string) {
  const [exp, mac] = (v ?? '').split('.');
  if (!mac || !(Number(exp) > Date.now())) return false;
  const hash = await current(sql);
  return !!hash && same(mac, sign(exp, hash));
}
export async function changePassword(sql: Sql, old: string, next: string) {
  if (!(await logIn(sql, old))) throw new AppError('wrong_password', 'বর্তমান পাসওয়ার্ড ভুল।', 403);
  if (next.length < 10 || next.length > 200) throw new AppError('weak_password', 'নতুন পাসওয়ার্ড অন্তত ১০ অক্ষরের দিন।');
  const salt = randomBytes(16).toString('hex'), hash = `${salt}:${(await scrypt(next, salt, 32)).toString('hex')}`;
  await sql`insert into staff_password (id, hash) values (1, ${hash}) on conflict (id) do update set hash = excluded.hash, changed_at = now()`;
  return issue(hash);
}
