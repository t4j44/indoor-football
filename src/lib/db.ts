import postgres from 'postgres';
import { env } from './env';

let client: postgres.Sql | undefined;
export const connect = (url: string, max = 5) =>
  postgres(url, {
    max, prepare: false, idle_timeout: 20, connect_timeout: 10,
    types: { date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x } },
    onnotice: () => {},
  } as any) as unknown as postgres.Sql;
export const db = () => (client ??= connect(env('DATABASE_URL')));
