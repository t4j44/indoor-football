import postgres from 'postgres';
import { env } from './env';

let client: postgres.Sql | undefined;
/** Traffic to a database on another machine is always encrypted, unless the address itself says otherwise. */
const tls = (url: string) => (/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url) || /[?&](ssl|sslmode)=/.test(url) ? {} : { ssl: 'require' });
export const connect = (url: string, max = 5) =>
  postgres(url, {
    max, prepare: false, idle_timeout: 20, connect_timeout: 10, ...tls(url),
    types: { date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x } },
    onnotice: () => {},
  } as any) as unknown as postgres.Sql;
export const db = () => {
  if (!client && !env('DATABASE_URL')) throw new Error('DATABASE_URL is not set. See .env.example.');
  return (client ??= connect(env('DATABASE_URL')));
};
