import { db } from '../../lib/db';
import { json } from '../../lib/http';

/** For an uptime monitor: 200 when the site can take bookings, 503 when the database is out of reach. */
export async function GET() {
  const late = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000));
  try { await Promise.race([db()`select 1 from settings limit 1`, late]); return json({ ok: true }); }
  catch (e) { console.error('health', e); return json({ ok: false }, 503); }
}
