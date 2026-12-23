// Starts local Postgres, fills in demo settings the first time, then runs the site.
import { spawn } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { migrate, startPg } from './pg.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const pg = await startPg('.localdb/dev', 5439);
await migrate(pg.url);
const sql = postgres(pg.url, { max: 1 });
const demo = {
  configured: true, acceptOnline: true, phone: '01XXX-XXXXXX', whatsapp: '', bkash: '01XXX-XXXXXX', nagad: '01XXX-XXXXXX',
  address: '', mapUrl: '', directions: '', facilities: '',
};
await sql`insert into settings (id, data) values (1, ${sql.json(demo)}) on conflict do nothing`;
await sql.end();

const cmd = process.argv[2] === 'start' ? ['dist/server/entry.mjs'] : ['node_modules/astro/bin/astro.mjs', 'dev', '--port', '4321'];
const site = spawn(process.execPath, cmd, {
  stdio: 'inherit',
  env: {
    PORT: '4321', HOST: '127.0.0.1', SESSION_SECRET: 'local-development-only',
    ADMIN_PASSWORD_HASH: 'local:' + scryptSync('mayerdua-local', 'local', 32).toString('hex'), // local only, never used in production
    ...process.env, DATABASE_URL: pg.url,
  },
});
const stop = async () => { site.kill(); await pg.stop(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); site.on('exit', stop);
