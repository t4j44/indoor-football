// A real PostgreSQL for this machine, no install needed. Used by `npm run dev` and the tests.
import postgres from 'postgres';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const platform = process.platform === 'win32' ? 'windows' : process.platform;

export async function startPg(dir, port, flags = '') {
  const { initdb, pg_ctl } = await import(`@embedded-postgres/${platform}-${process.arch}`);
  dir = resolve(dir);
  if (!existsSync(dir + '/PG_VERSION')) {
    // Built beside its final place, so an interrupted first run can never leave a half-made database.
    const fresh = dir + '.new', pw = dir + '.pw';
    rmSync(fresh, { recursive: true, force: true });
    mkdirSync(fresh, { recursive: true });
    writeFileSync(pw, 'local');
    execFileSync(initdb, ['-D', fresh, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', pw, '-E', 'UTF8', '--locale=C', '--no-sync'], { stdio: 'ignore' });
    renameSync(fresh, dir);
  }
  const ctl = (...args) => spawnSync(pg_ctl, ['-D', dir, '-w', ...args], { stdio: 'ignore' }).status;
  // Already running (say, a crashed earlier run)? Then restart it cleanly.
  if (ctl('status') === 0) ctl('stop', '-m', 'fast');
  if (ctl('start', '-l', dir + '.log', '-o', `-p ${port} -c listen_addresses=127.0.0.1 ${flags}`) !== 0)
    throw new Error(`Postgres did not start; see ${dir}.log`);
  return { url: `postgres://postgres:local@127.0.0.1:${port}/postgres`, stop: () => ctl('stop', '-m', 'fast') };
}
export async function migrate(url) {
  const tls = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url) || /[?&](ssl|sslmode)=/.test(url) ? {} : { ssl: 'require' };
  const sql = postgres(url, { max: 1, prepare: false, ...tls, onnotice: () => {} });
  const dir = new URL('../db/', import.meta.url);
  try {
    await sql`create table if not exists migrations (name text primary key, at timestamptz not null default now())`;
    await sql`alter table migrations enable row level security`;
    const done = new Set((await sql`select name from migrations`).map((r) => r.name));
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await sql.begin(async (tx) => {
        // Two deploys at once: the second waits, then finds the work done.
        await tx`select pg_advisory_xact_lock(862103)`;
        if ((await tx`select 1 from migrations where name = ${f}`).length) return;
        await tx.unsafe(readFileSync(new URL(f, dir), 'utf8'));
        await tx`insert into migrations (name) values (${f})`;
      });
      console.log('applied', f);
    }
  } finally { await sql.end(); }
}
