# মায়ের দোয়া এরিনা (Mayer Dua Arena)

Website and booking system for an indoor football turf. Bangla by default, English at `/en`, mobile first.

## Run it on your computer

Needs Node 22.23.4 or newer. No database to install: the first run sets up a private PostgreSQL inside `.localdb/`.

```
npm install
npm run dev
```

Site: http://127.0.0.1:4321. Staff panel: http://127.0.0.1:4321/admin, local password `mayerdua-local` (works only on your computer).

## Go live

1. **Database.** Create a PostgreSQL database (Supabase works; choose Singapore). Copy its connection string; on Supabase use the *Transaction pooler* one.
2. **Tables.** Run `npm run db:migrate` with `DATABASE_URL` set to that string. Run it again after any update that adds a file to `db/`.
3. **Password.** `npm run admin:password -- "a long password"` prints `ADMIN_PASSWORD_HASH` and `SESSION_SECRET`.
4. **Host.** Import this repository in Vercel and add the variables from `.env.example`. `SITE_URL` must be the real address.
5. **Open the doors.** Log in at `/admin`, open সেটিংস, check every price, enter the phone and bKash/Nagad numbers and save. Address, map, photos and wording are under ওয়েবসাইট. Until this first save the public site shows no prices and takes no bookings.

6. **Clear the list.** সেটিংস starts with a list of what is still missing before real customers arrive. Work through it, then make one real booking yourself, pay it, and approve it.

To host on your own server instead: `npm run build`, then `npm start` with the same variables, behind HTTPS.

### Change the site without code

Staff panel → ওয়েবসাইট (Website): colours, headline, notice bar, and every section of the home page. Sections can be switched off, moved, or added; questions, facilities and photos can be added and removed. Each text has a Bangla and an English box; an empty one falls back to the other. The live site follows within about a minute (pages are cached for speed; slots are always checked live).

### Look after it

- **Backups.** Turn on daily backups at your database host; on Supabase they come with the paid plan. On any plan, `pg_dump "$DATABASE_URL" > backup.sql` makes a full copy, and হিসাব → "Excel-এ নামান" saves the bookings of a week or month. Try restoring a copy into an empty database once before you rely on it.
- **Is it up?** Point a free uptime monitor at `/api/health`. It answers 200 when bookings can be taken and 503 when the database cannot be reached.
- **Staff password.** Change it in সেটিংস; every other device is logged out. Forgotten? Run `delete from staff_password;` in the database and the password from `ADMIN_PASSWORD_HASH` works again.
- **Disagreements.** Open a booking and tap "কে কী করেছেন" to see each step, each payment and when it happened.
- **Updates.** GitHub runs every check on each push. Merge only when it is green, then run `npm run db:migrate` if `db/` changed.

### Payments

- **By hand (default):** the customer sends money to your bKash/Nagad number and types the TrxID; staff check it in the app and approve. No merchant account needed.
- **Automatic:** set the `SSLCZ_*` variables from an SSLCommerz merchant account. Bookings then confirm themselves. Test in `sandbox` mode before switching `SSLCZ_MODE` to `live`; in sandbox mode fake payments confirm bookings, so never leave a public site that way. If a confirmation from the bank gets lost, the customer's ticket page asks the gateway again.

### Staff alerts

Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for an instant message on every booking. An open staff panel also chimes.

## How double booking is prevented

- One database row exists per occupied hour, and `(day, hour)` is its primary key. PostgreSQL refuses a second row, whatever the code above it does.
- Changes to bookings run one at a time under a single lock, and a booking of several hours gets all of them or none.
- Entering name and number holds the slot (10 minutes by default). Expired holds free themselves; no background job is involved.
- Money that arrives late takes the slot if it is still free, otherwise it goes to the staff refund list.
- One TrxID can pay for only one booking. Gateway payments are checked with the gateway itself, and repeated notifications count once.
- The arena day runs 6 AM to 6 AM, so Thursday's 1 AM slot is the one after Thursday night. Tickets also state the calendar date.

## Code map

| Path | What |
| --- | --- |
| `db/` | Database schema |
| `src/lib/engine.ts` | All booking rules |
| `src/lib/time.ts` | Arena days, hours, formatting in both languages |
| `src/lib/site.ts` | Themes, sections and default wording the owner can change |
| `src/scene/` | The 3D arena (one shader, runs in a worker) |
| `src/components/` | Booking, ticket and staff screens |
| `tests/` | Rules under heavy contention, and full browser journeys |

`npm test` checks the rules, `npm run build && npm run test:e2e` runs the browser journeys (needs Chrome), `npm run check` checks types.

Fonts: Anek Bangla and Galada, both under the SIL Open Font License.
