import { migrate } from './pg.mjs';
if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL first.'); process.exit(1); }
await migrate(process.env.DATABASE_URL);
console.log('Database is up to date.');
