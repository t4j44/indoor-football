// Whole journeys in a real browser against the built site: `npm run build && npm run test:e2e`
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { scryptSync } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import puppeteer from 'puppeteer-core';
import { migrate, startPg } from '../scripts/pg.mjs';

const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const SITE = 'http://127.0.0.1:4331', GW = 'http://127.0.0.1:4332', shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const pg = await startPg('.localdb/e2e', 5442, '-c fsync=off');
const sql = postgres(pg.url, { max: 3, onnotice: () => {} });
await sql`drop schema public cascade`; await sql`create schema public`;
await migrate(pg.url);

// Stand-in for SSLCommerz: same endpoints, no money.
const sessions = new Map(), paidLate = new Set();
const gw = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const u = new URL(req.url, GW), send = (o) => res.end(JSON.stringify(o));
  if (u.pathname.endsWith('/api.php')) { const f = new URLSearchParams(body); sessions.set(f.get('tran_id'), f); return send({ status: 'SUCCESS', GatewayPageURL: `${GW}/pay?t=${f.get('tran_id')}` }); }
  if (u.pathname.endsWith('/merchantTransIDvalidationAPI.php')) { const t = u.searchParams.get('tran_id'); return send({ APIConnect: 'DONE', element: paidLate.has(t) ? [{ val_id: 'val-' + t, status: 'VALID', tran_id: t }] : [] }); }
  if (u.pathname.endsWith('.php')) { const f = sessions.get(u.searchParams.get('val_id').slice(4)); return send(f && u.searchParams.get('val_id').startsWith('val-') ? { status: 'VALID', tran_id: f.get('tran_id'), amount: f.get('total_amount') + '.00', currency_type: 'BDT', bank_tran_id: 'BNK1', risk_level: '0' } : { status: 'INVALID_TRANSACTION' }); }
  const t = u.searchParams.get('t');
  res.setHeader('content-type', 'text/html');
  res.end(`<form method=post action="${sessions.get(t)?.get('success_url')}"><input name=val_id value="val-${t}"><input name=tran_id value="${t}"><button>pay</button></form>`);
}).listen(4332);

const server = spawn(process.execPath, ['dist/server/entry.mjs'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: '4331', HOST: '127.0.0.1', DATABASE_URL: pg.url, TRUST_PROXY: '1', SESSION_SECRET: 'test-session-secret', ADMIN_PASSWORD_HASH: 's:' + scryptSync('test-password', 's', 32).toString('hex'), SSLCZ_STORE_ID: 'x', SSLCZ_STORE_PASSWORD: 'x', SSLCZ_BASE_URL: GW } });
for (let i = 0; i < 60; i++) { if (await fetch(SITE).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const errors = [];
const person = async (w = 390, h = 844) => {
  const ctx = await browser.createBrowserContext(), p = await ctx.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < 700, hasTouch: w < 700 });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  p.setDefaultTimeout(15000);
  return p;
};
const shot = async (p, name) => { if (shots) { await new Promise((r) => setTimeout(r, 350)); await p.screenshot({ path: `${shots}/${name}.png` }); } };
const text = (p, t) => p.waitForFunction((t) => document.body.innerText.includes(t), {}, t);
const press = async (p, t) => { const h = await p.waitForFunction((t) => [...document.querySelectorAll('button,a')].find((b) => b.offsetParent && !b.disabled && b.textContent.trim().includes(t)), {}, t); await h.evaluate((b) => b.click()); };
const post = (path, body, headers = {}) => fetch(SITE + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, ...headers }, body: JSON.stringify(body) });
const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok  ${name} (${Date.now() - t}ms)`); };
const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const fill = async (p, name, phone) => { await p.waitForSelector('#name'); await p.locator('#name').fill(name); await p.locator('#phone').fill(phone); };
const pick = async (p, h) => { await p.waitForFunction((h) => { const b = document.querySelector(`[data-hour="${h}"]`); return b && !b.disabled && !document.querySelector('astro-island[ssr]'); }, {}, h); await p.$eval(`[data-hour="${h}"]`, (b) => b.click()); };
let code = 1;
try {
  const [admin, rakib, sumon] = await Promise.all([person(), person(), person()]);

  await step('closed until the owner saves settings', async () => {
    await rakib.goto(SITE + '/booking'); await text(rakib, 'বন্ধ আছে');
    assert.equal((await post('/api/hold', { name: 'aa', phone: '01711111111', day, hours: [19] })).status, 403);
  });
  await step('strangers are kept out of the admin API', async () => {
    assert.equal((await fetch(SITE + '/api/admin/overview')).status, 401);
    assert.equal((await post('/api/admin/confirm', { id: 1 })).status, 401);
    assert.equal((await post('/api/admin/login', { password: 'wrong' })).status, 401);
    assert.equal((await post('/api/hold', {}, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await post('/api/hold', {}, { 'content-type': 'text/plain' })).status, 403);
    assert.equal((await fetch(SITE + '/api/admin/overview', { headers: { cookie: 'mda_admin=9999999999999.abc' } })).status, 401);
  });
  await step('owner logs in and opens online booking', async () => {
    await admin.goto(SITE + '/admin'); await shot(admin, 'admin-login');
    await admin.waitForSelector('[name=password]'); await admin.locator('[name=password]').fill('test-password'); await press(admin, 'লগইন');
    await text(admin, 'এখনো বন্ধ'); await press(admin, 'সেটিংসে যান');
    const f = await admin.evaluateHandle(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('বিকাশ নম্বর')).querySelector('input'));
    await f.type('01700000000'); await shot(admin, 'admin-settings'); await press(admin, 'সেটিংস সেভ করুন'); await text(admin, 'সেটিংস সেভ হয়েছে');
  });
  await step('customer: home -> slot -> details -> held with countdown', async () => {
    await rakib.goto(SITE);
    await rakib.waitForSelector(`[data-day="${day}"]`); await rakib.$eval(`[data-day="${day}"]`, (b) => b.click());
    await rakib.waitForSelector(`a[href*="day=${day}&h=19"]`); await rakib.$eval(`a[href*="day=${day}&h=19"]`, (b) => b.click());
    await rakib.waitForSelector('[data-hour="19"][aria-pressed=true]');
    await pick(rakib, 20); await shot(rakib, 'booking');
    await press(rakib, 'এগিয়ে যান'); await fill(rakib, 'রাকিব হাসান', '০১৭১১২২৩৩৪৪'); await shot(rakib, 'details');
  });
  await step('a rival with the same slot open loses politely and is told why', async () => {
    await sumon.goto(`${SITE}/booking#day=${day}&h=20`); await pick(sumon, 21);
    await press(sumon, 'এগিয়ে যান'); await fill(sumon, 'সুমন', '01811223344');
    await press(rakib, 'স্লট ধরে রাখুন'); await text(rakib, 'রাখা আছে'); await shot(rakib, 'pay');
    await press(sumon, 'স্লট ধরে রাখুন'); await text(sumon, 'নিয়ে নিয়েছে');
    await sumon.waitForFunction(() => document.querySelector('[data-hour="20"]')?.disabled); await shot(sumon, 'taken');
    assert.equal(await sumon.$eval('[data-hour="21"]', (b) => b.getAttribute('aria-pressed')), 'true');
  });
  await step('customer sends TrxID; staff approve; ticket appears by itself', async () => {
    await rakib.type('.tick .field input', 'bka7h2k9qx'); await press(rakib, 'TrxID জমা দিন'); await text(rakib, 'মিলিয়ে দেখছি');
    await press(admin, 'যাচাই'); await admin.reload(); await press(admin, 'যাচাই'); await text(admin, 'BKA7H2K9QX'); await shot(admin, 'admin-review');
    await press(admin, 'টাকা পেয়েছি'); await text(admin, 'গ্রাহককে জানান'); await shot(admin, 'admin-tell');
    await rakib.bringToFront(); await text(rakib, 'মাঠে দেখা হবে'); await shot(rakib, 'ticket');
  });
  await step('find a booking by phone and code', async () => {
    const [b] = await sql`select code from bookings where phone = '01711223344'`;
    await sumon.goto(SITE + '/find'); await sumon.type('[name=phone]', '01711223344'); await sumon.type('[name=code]', b.code.toLowerCase());
    await press(sumon, 'বুকিং দেখুন'); await text(sumon, 'মাঠে দেখা হবে');
    assert.equal((await post('/api/find', { phone: '01711223345', code: b.code })).status, 404);
  });
  await step('staff: schedule, collect balance, move, block', async () => {
    await admin.bringToFront(); await admin.reload(); await admin.waitForSelector('.nav input');
    await admin.$eval('.nav input', (i, d) => { i.value = d; i.dispatchEvent(new Event('input', { bubbles: true })); }, day);
    await text(admin, 'রাকিব'); await shot(admin, 'admin-day');
    await admin.$eval('[data-hour="19"]', (b) => b.click()); await press(admin, 'বুঝে পেয়েছি'); await text(admin, 'জমা হয়েছে');
    await admin.$eval('[data-hour="19"]', (b) => b.click()); await shot(admin, 'admin-detail'); await press(admin, 'সময় বদলান');
    await admin.waitForSelector('.chips button');
    await admin.$$eval('.chips button', (l) => l.at(-2).click()); await admin.waitForSelector('.chips [aria-pressed=true]');
    await admin.$$eval('.chips button', (l) => l.at(-1).click()); await admin.waitForSelector('dialog .btn:not(:disabled)'); await admin.$$eval('dialog .btn', (l) => l.at(-1).click());
    await text(admin, 'সময় বদলানো হয়েছে');
    assert.equal((await sql`select hour from slots`).length, 2);
    assert.equal((await sql`select 1 from slots where hour in (19, 20)`).length, 0);
    await admin.keyboard.press('Escape');
    await admin.waitForFunction(() => !document.querySelector('[data-hour="7"]').disabled); await admin.$eval('[data-hour="7"]', (b) => b.click());
    await press(admin, 'বন্ধ রাখুন'); await press(admin, 'সেভ করুন'); await admin.waitForSelector('.line.block');
    for (const t of ['হিসাব', 'কুপন']) { await press(admin, t); await shot(admin, 'admin-' + (t === 'কুপন' ? 'coupons' : 'report')); }
  });
  await step('customer cancels in time; refund lands on the staff list', async () => {
    await rakib.bringToFront(); await rakib.reload(); await rakib.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await press(rakib, 'বুকিং বাতিল করুন'); await text(rakib, 'ফেরত দেওয়া হবে'); await press(rakib, 'হ্যাঁ, বাতিল করুন'); await text(rakib, 'বাতিল হয়েছে'); await shot(rakib, 'cancelled');
    assert.ok((await sql`select sum(amount)::int as n from payments where status = 'refund_due'`)[0].n > 500);
  });
  await step('automatic gateway: pay, return, confirmed, replay changes nothing, forgery refused', async () => {
    await sumon.goto(`${SITE}/booking#day=${day}&h=23`); await sumon.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await press(sumon, 'এগিয়ে যান'); await fill(sumon, 'সুমন', '01811223344'); await press(sumon, 'স্লট ধরে রাখুন'); await press(sumon, 'অনলাইনে দিন');
    await sumon.waitForFunction(() => location.port === '4332');
    const t = new URL(sumon.url()).searchParams.get('t');
    const send = (val) => fetch(SITE + '/api/pay/ipn', { method: 'POST', body: new URLSearchParams({ val_id: val, tran_id: t }) });
    await send('forged'); assert.equal((await sql`select status from payments where id = ${t}`)[0].status, 'initiated');
    await Promise.all([press(sumon, 'pay'), send('val-' + t), send('val-' + t)]);
    await text(sumon, 'মাঠে দেখা হবে');
    assert.deepEqual([...await sql`select status, paid from bookings where phone = '01811223344'`], [{ status: 'confirmed', paid: 500 }]);
  });
  await step('English: whole booking, colours, all-days board', async () => {
    const p = await person();
    await p.goto(SITE); await p.$eval('.lang', (a) => a.click()); await text(p, 'See every slot'); await shot(p, 'en-home');
    assert.equal(await p.$eval('html', (h) => h.lang), 'en');
    await p.goto(SITE + '/en/booking'); await p.waitForFunction(() => !document.querySelector('astro-island[ssr]')); await press(p, 'All days');
    await p.waitForSelector(`[data-cell="${day}:23"].c-b:disabled`); await p.$eval(`[data-cell="${day}:14"].c-f`, (b) => b.click());
    await p.waitForSelector(`[data-cell="${day}:14"][aria-pressed=true]`); await shot(p, 'en-board');
    await press(p, 'Continue'); await fill(p, 'Karim', '01511223344'); await shot(p, 'en-details'); await press(p, 'Hold my slot'); await text(p, 'Your slot is on hold');
    assert.match(p.url(), /\/en\/b\//); await shot(p, 'en-pay');
    await p.type('.tick .field input', 'bka7h2k9qx'); await press(p, 'Submit TrxID'); await text(p, 'already been used');
    assert.equal(/[\u0985-\u09B9]/.test(await p.evaluate(() => document.querySelector('main').innerText)), false, 'Bangla left on an English page');
    await press(p, 'Cancel booking'); await press(p, 'Yes, cancel'); await text(p, 'Booking cancelled'); await p.browserContext().close();
  });
  await step('owner customises the website: colours, sections, questions, photos', async () => {
    await admin.bringToFront(); await press(admin, 'ওয়েবসাইট'); await text(admin, 'ওয়েবসাইট সাজান');
    const put = (label, v) => admin.$eval(`[aria-label="${label}"]`, (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const up = '.secs > li:has([aria-label="শিরোনাম, বাংলা"]) [aria-label="উপরে নিন"]';
    await admin.$$eval('.themes input', (l) => l[1].click());
    await put('বড় শিরোনাম, বাংলা', 'চলো খেলি'); await put('বড় শিরোনাম, English', 'Let us play'); await put('উপরের নোটিশ, বাংলা', 'ঈদে খোলা');
    await press(admin, 'সুবিধা'); await press(admin, 'সুবিধা যোগ করুন'); await admin.waitForSelector('[aria-label="সুবিধা ১, বাংলা"]'); await put('সুবিধা ১, বাংলা', 'পার্কিং <b>');
    await press(admin, 'জিজ্ঞাসা'); await admin.waitForSelector('.tools .red'); const n = (await admin.$$('.tools .red')).length;
    await admin.$eval('.tools .red', (b) => b.click()); await press(admin, 'হ্যাঁ, মুছুন'); await admin.waitForFunction((n) => document.querySelectorAll('.tools .red').length === n - 1, {}, n);
    await press(admin, 'নতুন অংশ যোগ করুন'); await admin.waitForSelector('[aria-label="শিরোনাম, বাংলা"]'); await put('শিরোনাম, বাংলা', 'টুর্নামেন্ট'); await put('লেখা, বাংলা', 'প্রতি শুক্রবার।');
    while (await admin.$eval(up, (b) => !b.disabled)) { await admin.$eval(up, (b) => b.click()); await new Promise((r) => setTimeout(r, 40)); }
    await admin.$$eval('.switch', (l) => l.find((x) => x.ariaLabel.includes('দাম')).click()); await shot(admin, 'admin-site');
    await press(admin, 'সেভ করুন'); await text(admin, 'ওয়েবসাইট সেভ হয়েছে');
    const html = await (await fetch(SITE)).text(), en = await (await fetch(SITE + '/en')).text();
    for (const x of ['--pitch:#0b4a75', 'চলো খেলি', 'ঈদে খোলা', 'পার্কিং &lt;b&gt;', 'টুর্নামেন্ট']) assert.ok(html.includes(x), x);
    for (const x of ['id="price"', 'স্লট বুক করতে কত সময় লাগে']) assert.ok(!html.includes(x), x);
    assert.ok(en.includes('Let us play') && en.includes('পার্কিং'));
    assert.ok(html.indexOf('টুর্নামেন্ট') < html.indexOf('তিন ধাপে মাঠ'), 'the new section moved to the top');
    assert.equal((await sql`select data from settings`)[0].data.bkash, '01700000000');
    await press(admin, 'ছবি'); const file = await admin.waitForSelector('input[type=file]'); await file.uploadFile('public/arena-d.webp'); await admin.waitForSelector('.thumbs img');
    const [img] = await sql`select id, octet_length(large) as l, octet_length(small) as s from images`; assert.ok(img.s < img.l && img.s < 120000);
    assert.ok((await (await fetch(SITE)).text()).includes(`/img/${img.id}-s`));
    const r = await fetch(`${SITE}/img/${img.id}-s`); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.match(r.headers.get('cache-control'), /immutable/);
    await admin.$eval('.thumbs .red', (b) => b.click()); await press(admin, 'হ্যাঁ, মুছুন'); await admin.waitForFunction(() => !document.querySelector('.thumbs')); assert.equal((await fetch(`${SITE}/img/${img.id}-s`)).status, 404);
    for (const a of ['site', 'image', 'imageDelete', 'couponDelete']) assert.equal((await post('/api/admin/' + a, {})).status, 401);
    await rakib.bringToFront(); await rakib.goto(SITE); await shot(rakib, 'home-themed');
  });
  await step('staff: week board, coupons added and removed, panel in English', async () => {
    await admin.bringToFront(); await press(admin, 'সময়সূচি'); await press(admin, 'পুরো সপ্তাহ'); await admin.waitForSelector('.board .c-k'); await admin.waitForSelector('.board .c-b'); await shot(admin, 'admin-week');
    await admin.$eval('.board .c-k', (b) => b.click()); await admin.waitForSelector('.line.block');
    admin.on('dialog', (d) => d.accept());
    await press(admin, 'কুপন'); await admin.waitForSelector('[name=code]'); await admin.type('[name=code]', 'EID10'); await admin.type('[name=value]', '10'); await press(admin, 'কুপন তৈরি করুন'); await text(admin, '১০% ছাড়');
    await admin.$eval('.cpn .red', (b) => b.click()); await admin.waitForFunction(() => !document.querySelector('.cpn')); assert.equal((await sql`select 1 from coupons`).length, 0);
    await press(admin, 'EN'); await text(admin, 'Schedule');
    for (const x of ['Verify', 'Report', 'Coupons', 'Website', 'Settings', 'Schedule']) {
      await press(admin, x); await new Promise((r) => setTimeout(r, 250)); await shot(admin, 'admin-en-' + x);
      const left = await admin.evaluate(() => [...document.querySelectorAll('.adm h2, .adm h3, .adm button:not([lang]):not(.line), .adm .field > span')].map((e) => e.innerText.replace(/রাকিব হাসান|সুমন|টুর্নামেন্ট/g, '')).filter((x) => /[\u0985-\u09B9]/.test(x)));
      assert.deepEqual(left, [], x);
    }
    await admin.setViewport({ width: 1280, height: 800 }); await shot(admin, 'admin-desktop');
  });
  await step('nothing is wider than a phone', async () => {
    const p = await person(320, 640);
    for (const u of ['/', '/en', '/booking', '/en/booking', '/find', '/en/policy', '/en/nope']) { await p.goto(SITE + u); const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 320, `${u} is ${w}px wide`); }
  });
  await step('online payment whose confirmation never arrived is found again', async () => {
    const p = await person();
    await p.goto(`${SITE}/booking#day=${day}&h=9`); await p.waitForFunction(() => !document.querySelector('astro-island[ssr]')); await press(p, 'এগিয়ে যান');
    await fill(p, 'জাহিদ', '01611223344'); await press(p, 'স্লট ধরে রাখুন'); await text(p, 'রাখা আছে'); const ticket = p.url(); await press(p, 'অনলাইনে দিন');
    await p.waitForFunction(() => location.port === '4332'); const t = new URL(p.url()).searchParams.get('t');
    await p.goto(ticket); await text(p, 'মিলিয়ে দেখুন'); assert.equal((await sql`select status from payments where id = ${t}`)[0].status, 'initiated');
    paidLate.add(t); await press(p, 'মিলিয়ে দেখুন'); await text(p, 'মাঠে দেখা হবে');
    assert.deepEqual([...await sql`select status, paid from bookings where phone = '01611223344'`], [{ status: 'confirmed', paid: 500 }]); await p.browserContext().close();
  });
  await step('wrong addresses, search engines, icons and the uptime check', async () => {
    const get = async (u) => { const r = await fetch(SITE + u); return [r.status, await r.text(), r.headers]; };
    const [a, bn] = await get('/nope'), [b, en] = await get('/en/nope'); assert.deepEqual([a, b], [404, 404]); assert.ok(bn.includes('খুঁজে পাওয়া যায়নি') && en.includes('find that page') && en.includes('/en/booking'));
    assert.match((await get('/robots.txt'))[1], /Disallow: \/admin[\s\S]*sitemap\.xml/); assert.equal((await get('/sitemap.xml'))[1].match(/<url>/g).length, 8);
    const [, home, sent] = await get('/'); assert.match(sent.get('content-security-policy'), /script-src 'self'[^;]*'sha256-/); assert.doesNotMatch(sent.get('content-security-policy'), /script-src[^;]*unsafe/); assert.equal(JSON.parse(home.match(/ld\+json">(.*?)<\/script>/)[1])['@type'], 'SportsActivityLocation');
    for (const u of ['/icon-180.png', '/icon-512.png', '/site.webmanifest', '/admin.webmanifest', '/api/health']) assert.equal((await get(u))[0], 200, u);
    for (const u of ['/api/admin/export?from=2026-01-01&to=2027-01-01', '/api/admin/history?id=1', '/api/admin/launch']) assert.equal((await get(u))[0], 401, u);
  });
  await step('owner: launch list, unsafe settings refused, history, spreadsheet, new password', async () => {
    const p = await person(); await p.goto(SITE + '/admin'); await p.waitForSelector('[name=password]'); await p.locator('[name=password]').fill('test-password'); await press(p, 'লগইন');
    await press(p, 'সেটিংস'); await text(p, 'চালুর আগে যা বাকি'); await text(p, 'পরীক্ষামূলক অবস্থায়'); await shot(p, 'admin-launch');
    const price = '.adm td input'; const old = await p.$eval(price, (i) => i.value);
    await p.click(price, { count: 3 }); await p.keyboard.press('Backspace'); await press(p, 'সেটিংস সেভ করুন'); await text(p, 'প্রতিটি সময়ের দাম লিখুন'); await p.locator(price).fill(old); await press(p, 'সেটিংস সেভ করুন'); await text(p, 'সেটিংস সেভ হয়েছে');
    const csv = await p.evaluate((d) => fetch(`/api/admin/export?from=${d}&to=${d}`).then((r) => r.text()), day); assert.ok(csv.includes('জাহিদ') && csv.includes('""01611223344""'));
    await press(p, 'সময়সূচি'); await p.waitForSelector('.nav input'); await p.$eval('.nav input', (i, d) => { i.value = d; i.dispatchEvent(new Event('input', { bubbles: true })); }, day);
    await text(p, 'জাহিদ'); await p.$eval('[data-hour="9"]', (b) => b.click()); await p.waitForSelector('.hist summary'); await p.$eval('.hist summary', (s) => s.click()); await text(p, 'অনলাইন পেমেন্ট: বুকিং নিশ্চিত'); await shot(p, 'admin-history'); await p.keyboard.press('Escape');
    await press(p, 'সেটিংস'); await p.waitForSelector('[name=old]'); await p.type('[name=old]', 'test-password'); await p.type('[name=next]', 'much-better-password'); await p.type('[name=again]', 'much-better-password'); await p.$eval('[name=again]', (i) => i.form.requestSubmit()); await text(p, 'পাসওয়ার্ড বদলেছে');
    assert.equal((await post('/api/admin/login', { password: 'test-password' })).status, 401); assert.equal(await p.evaluate(() => fetch('/api/admin/overview').then((r) => r.status)), 200); assert.equal(await admin.evaluate(() => fetch('/api/admin/overview').then((r) => r.status)), 401);
  });
  await step('60 password guesses at once get no more than 8 tries', async () => {
    const r = await Promise.all(Array.from({ length: 60 }, () => post('/api/admin/login', { password: 'guess' }, { 'x-forwarded-for': '9.9.9.9' }).then((r) => r.status)));
    assert.equal(r.filter((s) => s === 401).length, 8); assert.equal(r.filter((s) => s === 429).length, 52);
  });
  await step('40 people hit the API for one slot at once: one gets it', async () => {
    await sql`truncate attempts`;
    const r = await Promise.all(Array.from({ length: 40 }, (_, i) => post('/api/hold', { name: 'দল ' + i, phone: '019' + (10000000 + i), day, hours: [12], plan: 'advance' }, { 'x-forwarded-for': '10.0.0.' + i }).then((r) => r.status)));
    assert.equal(r.filter((s) => s === 200).length, 1); assert.equal(r.filter((s) => s === 409).length, 39);
  });
  await step('database down: friendly page and an alarm, then recovery by itself', async () => {
    pg.stop(); await new Promise((r) => setTimeout(r, 5200));
    const home = await fetch(SITE + '/en'), health = await fetch(SITE + '/api/health'); assert.deepEqual([home.status, health.status, (await fetch(SITE + '/api/admin/overview', { headers: { cookie: 'mda_admin=9999999999999.x' } })).status], [500, 503, 503]); assert.match(await home.text(), /Something went wrong/);
    await startPg('.localdb/e2e', 5442, '-c fsync=off');
    for (let i = 0; i < 40 && !(await fetch(SITE + '/api/health')).ok; i++) await new Promise((r) => setTimeout(r, 250));
    assert.equal((await fetch(SITE)).status, 200);
  });
  assert.deepEqual(errors, []);
  console.log('all journeys passed'); code = 0;
} catch (e) { console.error(e); if (shots) for (const [i, p] of (await Promise.all((await browser.browserContexts()).map((c) => c.pages()))).flat().entries()) await p.screenshot({ path: `${shots}/fail-${i}.png` }).catch(() => {}); }
await browser.close(); server.kill(); gw.close(); await sql.end(); pg.stop(); process.exit(code);
