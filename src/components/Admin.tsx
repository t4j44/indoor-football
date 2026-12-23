import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { ApiError, api, poll } from '../lib/client';
import type { Overview } from '../lib/engine';
import type { Settings } from '../lib/settings';
import { BANDS, addDays, arenaToday, bn, dayLabel, dhakaTime, hourRange, hoursLabel, isDay, relDay, taka, toAscii } from '../lib/time';

const NAMES: Record<string, string> = { bkash: 'বিকাশ', nagad: 'নগদ', gateway: 'অনলাইন', cash: 'ক্যাশ' };
const STATUS: Record<string, string> = { held: 'পেমেন্ট করছেন', review: 'যাচাই বাকি', confirmed: 'নিশ্চিত', cancelled: 'বাতিল', expired: 'সময় শেষ' };
type Tab = 'day' | 'review' | 'report' | 'coupons' | 'settings';

const wa = (phone: string, text: string) => `https://wa.me/88${phone}?text=${encodeURIComponent(text)}`;
const link = (b: any) => `${location.origin}/b/${b.token}`;
const confirmText = (b: any) => `মায়ের দোয়া এরিনা\nআপনার বুকিং নিশ্চিত।\n${dayLabel(b.day)}\n${hoursLabel(b.hours)}\nকোড ${b.code}${b.total > b.paid ? `\nমাঠে বাকি ${taka(b.total - b.paid)}` : ''}\n${link(b)}`;

function beep() {
  try {
    const c = new AudioContext();
    [660, 880].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f; g.gain.setValueAtTime(0.2, c.currentTime + i * 0.18); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + i * 0.18 + 0.3);
      o.connect(g).connect(c.destination); o.start(c.currentTime + i * 0.18); o.stop(c.currentTime + i * 0.18 + 0.3);
    });
  } catch {}
}
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current!.close()} aria-label={title}>
      <div class="stack"><div class="row"><h2>{title}</h2><button class="x" aria-label="বন্ধ করুন" onClick={() => ref.current!.close()}>×</button></div>{children}</div>
    </dialog>
  );
}
const Field = ({ label, hint, ...p }: { label: string; hint?: string } & JSX.IntrinsicElements['input']) => (
  <label class="field"><span>{label}</span><input {...p} />{hint && <small class="soft">{hint}</small>}</label>
);

function Login({ done }: { done: () => void }) {
  const [msg, setMsg] = useState('');
  return (
    <form class="login stack" onSubmit={async (e) => {
      e.preventDefault(); setMsg('');
      try { await api('/api/admin/login', { password: new FormData(e.currentTarget).get('password') }); done(); } catch (x) { setMsg((x as Error).message); }
    }}>
      <span class="plate">মায়ের দোয়া এরিনা</span>
      <h1>স্টাফ লগইন</h1>
      <Field label="পাসওয়ার্ড" name="password" type="password" autoComplete="current-password" autoFocus />
      {msg && <p class="err" role="alert">{msg}</p>}
      <button class="btn">লগইন</button>
    </form>
  );
}

export default function Admin() {
  const [auth, setAuth] = useState<'?' | 'no' | 'yes'>('?');
  const [tab, setTab] = useState<Tab>('day');
  const [day, setDay] = useState(arenaToday());
  const [o, setO] = useState<Overview | null>(null);
  const [toast, setToast] = useState('');
  const [open, setOpen] = useState<any>(null);
  const [sent, setSent] = useState<any>(null);
  const seen = useRef(-1);
  const want = useRef(day);

  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 3500); };
  const load = async (d = want.current) => {
    try {
      const r = await api<Overview>('/api/admin/overview?day=' + d);
      if (d !== want.current) return;
      setO(r); setAuth('yes');
      if (seen.current >= 0 && r.review.length > seen.current) beep();
      seen.current = r.review.length;
      document.title = (r.review.length ? `(${bn(r.review.length)}) ` : '') + 'এরিনা অ্যাডমিন';
    } catch (e) { if ((e as ApiError).code === 'login') setAuth('no'); else say((e as Error).message); }
  };
  useEffect(() => { load(); return poll(() => load(), 10000); }, []);
  const show = (d: string) => { if (!isDay(d)) return; want.current = d; setDay(d); setOpen(null); load(d); };
  /** Runs an action, then always reloads so the screen can never drift from the database. */
  const act = async (name: string, data: object, ok: string) => {
    try { const r = await api('/api/admin/' + name, data); say(ok); await load(); return r; }
    catch (e) { say((e as Error).message); if ((e as ApiError).code === 'login') setAuth('no'); else await load(); return null; }
  };

  if (auth === 'no') return <Login done={() => load()} />;
  if (!o) return <p class="login">লোড হচ্ছে…</p>;
  const tabs: [Tab, string][] = [['day', 'সময়সূচি'], ['review', 'যাচাই'], ['report', 'হিসাব'], ['coupons', 'কুপন'], ['settings', 'সেটিংস']];
  const waiting = o.review.length + o.refunds.length + o.reviews.length;
  return (
    <div class="adm">
      <header class="top">
        <a class="plate" href="/">মায়ের দোয়া এরিনা</a>
        <button class="btn sm dark" onClick={async () => { await api('/api/admin/logout', {}); setAuth('no'); setO(null); }}>লগআউট</button>
      </header>
      <nav class="tabs" aria-label="অ্যাডমিন">{tabs.map(([id, t]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{t}{id === 'review' && waiting > 0 && <i>{bn(waiting)}</i>}</button>)}</nav>
      {!o.settings.configured && tab !== 'settings' && <p class="note">অনলাইন বুকিং এখনো বন্ধ। সেটিংসে দাম, ফোন আর বিকাশ/নগদ নম্বর দিয়ে সেভ করলেই চালু হবে। <button class="btn sm" onClick={() => setTab('settings')}>সেটিংসে যান</button></p>}

      {tab === 'day' && <DayView o={o} day={day} show={show} act={act} openIt={setOpen} sent={setSent} say={say} />}
      {tab === 'review' && <ReviewView o={o} act={act} sent={setSent} />}
      {tab === 'report' && <Report say={say} />}
      {tab === 'coupons' && <Coupons act={act} />}
      {tab === 'settings' && <SettingsView s={o.settings} act={act} />}

      {open && <Detail b={open} act={act} close={() => setOpen(null)} sent={setSent} />}
      {sent && (
        <Sheet title="গ্রাহককে জানান" onClose={() => setSent(null)}>
          <p>{sent.name}, {bn(sent.phone)}</p><pre>{confirmText(sent)}</pre>
          <a class="btn" href={wa(sent.phone, confirmText(sent))} target="_blank" rel="noopener">হোয়াটসঅ্যাপে পাঠান</a>
        </Sheet>
      )}
      <p class="toast" role="status" hidden={!toast}>{toast}</p>
    </div>
  );
}

type Act = (name: string, data: object, ok: string) => Promise<any>;

function DayView({ o, day, show, act, openIt, sent, say }: { o: Overview; day: string; show: (d: string) => void; act: Act; openIt: (b: any) => void; sent: (b: any) => void; say: (t: string) => void }) {
  const [sel, setSel] = useState<number[]>([]);
  const [form, setForm] = useState<'' | 'booking' | 'block'>('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[] | null>(null);
  useEffect(() => setSel([]), [day]);
  // A slot that was free when ticked may have been sold online since.
  useEffect(() => setSel((x) => x.filter((h) => o.state[h - 6] === 'f')), [o]);
  const fresh = o.day === day;
  const by = new Map<number, any>();
  if (fresh) for (const b of o.bookings) for (const h of b.hours) by.set(h, b);
  const due = o.bookings.filter((b) => b.status === 'confirmed').reduce((n, b) => n + b.total - b.paid, 0);
  return (
    <section>
      <form class="row find" onSubmit={async (e) => { e.preventDefault(); if (!q.trim()) return setFound(null); try { setFound((await api('/api/admin/search?q=' + encodeURIComponent(toAscii(q)))).rows); } catch (x) { say((x as Error).message); } }}>
        <input type="search" aria-label="নাম, নম্বর বা কোড দিয়ে খুঁজুন" placeholder="নাম, নম্বর বা কোড" value={q} onInput={(e) => { setQ(e.currentTarget.value); if (!e.currentTarget.value) setFound(null); }} />
        <button class="btn plain sm">খুঁজুন</button>
      </form>
      {found && <ul class="list">{found.length === 0 && <li>কিছু পাওয়া যায়নি।</li>}{found.map((b) => <li key={b.id}><button onClick={() => openIt(b)}><b>{b.name}</b> <span class="soft">{dayLabel(b.day)}, {hoursLabel(b.hours)}, {STATUS[b.status]}</span></button></li>)}</ul>}
      <div class="nav">
        <button class="btn plain sm" aria-label="আগের দিন" onClick={() => show(addDays(day, -1))}>←</button>
        <label><b>{relDay(day)}</b><span>{dayLabel(day)}</span><input type="date" aria-label="তারিখ" value={day} onInput={(e) => show(e.currentTarget.value)} /></label>
        <button class="btn plain sm" aria-label="পরের দিন" onClick={() => show(addDays(day, 1))}>→</button>
      </div>
      {due > 0 && <p class="soft">মাঠে আদায় বাকি <b class="num">{taka(due)}</b></p>}
      <div class="rows" aria-busy={!fresh}>
        {Array.from({ length: 24 }, (_, i) => i + 6).map((h) => {
          const b = by.get(h), st = fresh ? o.state[h - 6] : 'x';
          if (!b && st === 'x') return null;
          const cont = b && by.get(h - 1) === b;
          const free = !b && st === 'f';
          return (
            <button key={h} data-hour={h} disabled={!b && !free} class={'line ' + (b ? (b.kind === 'block' ? 'block' : b.status) : st)} aria-pressed={free ? sel.includes(h) : undefined}
              onClick={() => (b ? openIt(b) : setSel(sel.includes(h) ? sel.filter((x) => x !== h) : [...sel, h].sort((a, c) => a - c)))}>
              <span class="tm num">{hourRange(h)}</span>
              {b ? <span class="who"><b>{b.name}</b>{!cont && b.kind !== 'block' && <small class="num">{bn(b.phone)}</small>}</span> : <span class="who soft">{free ? 'ফাঁকা' : 'পার হয়েছে'}</span>}
              {b && b.kind !== 'block' && !cont && <span class="st">{b.status === 'confirmed' ? (b.total > b.paid ? `বাকি ${taka(b.total - b.paid)}` : 'পরিশোধ') : STATUS[b.status]}</span>}
            </button>
          );
        })}
      </div>
      {sel.length > 0 && (
        <div class="bar"><div><small>{hoursLabel(sel)}</small></div><span class="row"><button class="btn plain sm" onClick={() => setForm('block')}>বন্ধ রাখুন</button><button class="btn sm" onClick={() => setForm('booking')}>বুকিং দিন</button></span></div>
      )}
      {form && (
        <Sheet title={form === 'block' ? 'মাঠ বন্ধ রাখুন' : 'বুকিং যোগ করুন'} onClose={() => setForm('')}>
          <p>{dayLabel(day)}, {hoursLabel(sel)}</p>
          <form class="stack" onSubmit={async (e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            const r = await act('create', { ...d, price: d.price ? toAscii(String(d.price)) : '', kind: form, day, hours: sel }, 'সেভ হয়েছে');
            if (!r) return;
            setForm(''); setSel([]);
            if (r.clashes.length) say(`${bn(r.made.length)} সপ্তাহ বুক হয়েছে। আগে থেকে বুকড: ${r.clashes.map(dayLabel).join('; ')}`);
            else if (form === 'booking') sent(r.made[0]);
          }}>
            {form === 'booking' && <><Field label="নাম" name="name" required maxLength={60} /><Field label="মোবাইল নম্বর" name="phone" type="tel" inputMode="tel" required /><Field label="মোট দাম" name="price" inputMode="numeric" hint="খালি রাখলে সেটিংসের দাম বসবে।" /></>}
            {form === 'block' && <Field label="কারণ" name="name" placeholder="যেমন মেরামত" maxLength={60} />}
            <Field label="কত সপ্তাহ চলবে?" name="weeks" type="number" min={1} max={26} defaultValue="1" hint="প্রতি সপ্তাহে একই দিন ও সময়ে।" />
            <button class="btn">সেভ করুন</button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

function Detail({ b, act, close, sent }: { b: any; act: Act; close: () => void; sent: (b: any) => void }) {
  const [mode, setMode] = useState<'' | 'cancel' | 'move'>('');
  const [d, setD] = useState(b.day);
  const [pick, setPick] = useState<number[]>([]);
  const [state, setState] = useState('');
  const due = b.total - b.paid;
  const active = b.status === 'confirmed' || b.status === 'review';
  useEffect(() => {
    if (mode !== 'move' || !isDay(d)) return;
    let on = true; setPick([]); setState('');
    api<Overview>('/api/admin/overview?day=' + d).then((r) => on && setState(r.state)).catch(() => {});
    return () => { on = false; };
  }, [mode, d]);
  const own = (h: number) => d === b.day && b.hours.includes(h);
  return (
    <Sheet title={b.kind === 'block' ? 'মাঠ বন্ধ' : b.name} onClose={close}>
      <p><b>{dayLabel(b.day)}</b><br />{hoursLabel(b.hours)}</p>
      {b.kind !== 'block' && <p class="num">{bn(b.phone)}, {b.code}, {STATUS[b.status]}<br />মোট {taka(b.total)}, পেয়েছি {taka(b.paid)}{b.status === 'confirmed' && due > 0 && <b>, বাকি {taka(due)}</b>}</p>}
      {b.note && <p class="soft">{b.note}</p>}
      {mode === '' && <>
        {b.status === 'confirmed' && due > 0 && <button class="btn" onClick={async () => { if (await act('collect', { id: b.id, amount: due }, 'টাকা জমা হয়েছে')) close(); }}>{taka(due)} বুঝে পেয়েছি</button>}
        {b.kind !== 'block' && <div class="two"><a class="btn plain sm" href={'tel:' + b.phone}>কল করুন</a>{b.status === 'confirmed' ? <button class="btn plain sm" onClick={() => { close(); sent(b); }}>হোয়াটসঅ্যাপ</button> : <a class="btn plain sm" href={wa(b.phone, `মায়ের দোয়া এরিনা, বুকিং ${b.code}\n`)} target="_blank" rel="noopener">হোয়াটসঅ্যাপ</a>}</div>}
        {active && <div class="two">{<button class="btn plain sm" onClick={() => setMode('move')}>সময় বদলান</button>}<button class="btn bad sm" onClick={() => setMode('cancel')}>{b.kind === 'block' ? 'খুলে দিন' : 'বাতিল'}</button></div>}
      </>}
      {mode === 'cancel' && (b.kind === 'block' || (b.paid === 0 && b.status !== 'review')
        ? <button class="btn bad" onClick={async () => { if (await act('cancel', { id: b.id }, 'স্লট খুলে দেওয়া হয়েছে')) close(); }}>হ্যাঁ, স্লট খুলে দিন</button>
        : <><p>গ্রাহকের দেওয়া টাকা কি ফেরত দেবেন?</p><div class="two"><button class="btn sm" onClick={async () => { if (await act('cancel', { id: b.id, refund: true }, 'বাতিল হয়েছে, রিফান্ড তালিকায় আছে')) close(); }}>ফেরত দেব</button><button class="btn bad sm" onClick={async () => { if (await act('cancel', { id: b.id, refund: false }, 'বাতিল হয়েছে')) close(); }}>ফেরত নয়</button></div></>)}
      {mode === 'move' && <>
        <Field label="নতুন দিন" type="date" value={d} onInput={(e) => setD(e.currentTarget.value)} />
        <p class="soft">{bn(b.hours.length)}টি স্লট বাছুন। দাম আগেরটাই থাকবে।</p>
        <div class="chips">{[...state].map((c, i) => i + 6).filter((h) => state[h - 6] === 'f' || own(h)).map((h) => <button key={h} type="button" aria-pressed={pick.includes(h)} onClick={() => setPick(pick.includes(h) ? pick.filter((x) => x !== h) : [...pick, h].slice(-b.hours.length))}>{hourRange(h)}</button>)}</div>
        <button class="btn" disabled={pick.length !== b.hours.length} onClick={async () => { const r = await act('move', { id: b.id, day: d, hours: pick }, 'সময় বদলানো হয়েছে'); if (r) { close(); if (r.kind !== 'block' && r.status === 'confirmed') sent(r); } }}>সময় বদলান</button>
      </>}
    </Sheet>
  );
}

function ReviewView({ o, act, sent }: { o: Overview; act: Act; sent: (b: any) => void }) {
  const [no, setNo] = useState('');
  if (!o.review.length && !o.refunds.length && !o.reviews.length) return <p class="empty">সব যাচাই শেষ। নতুন বুকিং এলে এখানে শব্দসহ দেখাবে।</p>;
  return (
    <section class="stack">
      {o.review.map((b) => (
        <article key={b.id} class="panel stack">
          <div><h3>{b.name}</h3><p>{dayLabel(b.day)}, {hoursLabel(b.hours)}</p><a class="num" href={'tel:' + b.phone}>{bn(b.phone)}</a></div>
          <div class="trx"><span>{NAMES[b.method]} <b class="num">{taka(b.amount)}</b></span><code>{b.trx_id}</code><small class="soft">{dhakaTime(b.paid_at)}</small></div>
          <p class="soft small">{NAMES[b.method]} অ্যাপে এই TrxID আর টাকার পরিমাণ মিলিয়ে নিন।</p>
          {no === b.id ? <div class="two"><button class="btn bad sm" onClick={() => act('reject', { id: b.id }, 'বাতিল হয়েছে, স্লট খুলে গেছে')}>হ্যাঁ, টাকা আসেনি</button><button class="btn plain sm" onClick={() => setNo('')}>ফিরে যান</button></div>
            : <div class="two"><button class="btn sm" onClick={async () => { const r = await act('confirm', { id: b.id }, 'বুকিং নিশ্চিত হয়েছে'); if (r) sent(r); }}>টাকা পেয়েছি</button><button class="btn bad sm" onClick={() => setNo(b.id)}>টাকা আসেনি</button></div>}
        </article>
      ))}
      {o.refunds.length > 0 && <h2>রিফান্ড দিতে হবে</h2>}
      {o.refunds.map((r) => (
        <article key={r.id} class="panel stack"><div><h3>{r.name} <span class="num">{taka(r.amount)}</span></h3><p class="num">{bn(r.phone)}, {NAMES[r.method]} {r.trx_id}</p></div>
          <button class="btn plain sm" onClick={() => act('refunded', { id: r.id }, 'রিফান্ড সম্পন্ন')}>টাকা ফেরত পাঠিয়েছি</button></article>
      ))}
      {o.reviews.length > 0 && <h2>গ্রাহকের মতামত</h2>}
      {o.reviews.map((r) => (
        <article key={r.booking_id} class="panel stack"><div><h3>{r.name}, {bn(r.rating)}/৫</h3><p>{r.body}</p></div>
          <div class="two"><button class="btn sm" onClick={() => act('review', { id: r.booking_id, approve: true }, 'সাইটে দেখানো হচ্ছে')}>সাইটে দেখান</button><button class="btn bad sm" onClick={() => act('review', { id: r.booking_id }, 'মুছে ফেলা হয়েছে')}>মুছুন</button></div></article>
      ))}
    </section>
  );
}

function Report({ say }: { say: (t: string) => void }) {
  const [from, setFrom] = useState(addDays(arenaToday(), -29));
  const [to, setTo] = useState(arenaToday());
  const [r, setR] = useState<any>(null);
  useEffect(() => { if (isDay(from) && isDay(to)) api(`/api/admin/report?from=${from}&to=${to}`).then(setR).catch((e) => say(e.message)); }, [from, to]);
  const max = Math.max(1, ...(r?.byHour ?? []).map((x: any) => x.n));
  return (
    <section class="stack">
      <div class="two"><Field label="থেকে" type="date" value={from} onInput={(e) => setFrom(e.currentTarget.value)} /><Field label="পর্যন্ত" type="date" value={to} onInput={(e) => setTo(e.currentTarget.value)} /></div>
      {r && <>
        <dl class="panel sums num"><div><dt>বুকিং</dt><dd>{bn(r.bookings)}টি</dd></div><div><dt>খেলার সময়</dt><dd>{bn(r.hours)} ঘণ্টা</dd></div><div><dt>মোট বিল</dt><dd>{taka(r.billed)}</dd></div><div><dt>হাতে এসেছে</dt><dd>{taka(r.collected)}</dd></div></dl>
        {r.byHour.length > 0 && <div class="panel"><h3>কোন সময়ে চাহিদা বেশি</h3><ul class="bars">{r.byHour.map((x: any) => <li key={x.hour}><span>{hourRange(x.hour)}</span><i style={{ width: (x.n / max) * 100 + '%' }} /><b class="num">{bn(x.n)}</b></li>)}</ul></div>}
      </>}
    </section>
  );
}

function Coupons({ act }: { act: Act }) {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => api('/api/admin/coupons').then((r) => setRows(r.rows)).catch(() => {});
  useEffect(() => { load(); }, []);
  return (
    <section class="stack">
      <form class="panel stack" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; if (await act('coupon', Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, toAscii(String(v))])), 'কুপন সেভ হয়েছে')) { f.reset(); load(); } }}>
        <h2>নতুন কুপন</h2>
        <Field label="কোড" name="code" required placeholder="EID10" autoCapitalize="characters" hint="ইংরেজি অক্ষর ও সংখ্যা" />
        <div class="two"><label class="field"><span>ধরন</span><select name="kind"><option value="percent">শতাংশ %</option><option value="flat">টাকা ৳</option></select></label><Field label="ছাড়" name="value" inputMode="numeric" required /></div>
        <div class="two"><Field label="সর্বোচ্চ ব্যবহার" name="maxUses" inputMode="numeric" placeholder="সীমা নেই" /><Field label="শেষ তারিখ" name="expires" type="date" /></div>
        <button class="btn">কুপন তৈরি করুন</button>
      </form>
      {rows.map((c) => <div key={c.code} class="panel row cpn"><div><b>{c.code}</b><p class="soft">{c.kind === 'percent' ? bn(c.value) + '% ছাড়' : taka(c.value) + ' ছাড়'}{c.max_uses && `, সর্বোচ্চ ${bn(c.max_uses)} বার`}{c.expires_on && `, ${dayLabel(c.expires_on)} পর্যন্ত`}</p></div>
        <button class="btn plain sm" onClick={async () => { await act('coupon', { code: c.code, kind: c.kind, value: c.value, maxUses: c.max_uses, expires: c.expires_on, active: !c.active }, c.active ? 'কুপন বন্ধ' : 'কুপন চালু'); load(); }}>{c.active ? 'বন্ধ করুন' : 'চালু করুন'}</button></div>)}
    </section>
  );
}

function SettingsView({ s, act }: { s: Settings; act: Act }) {
  const [v, setV] = useState<any>(s);
  const [msg, setMsg] = useState('');
  const set = (k: string) => (e: any) => setV({ ...v, [k]: e.currentTarget.value });
  const price = (w: 'weekday' | 'weekend', b: string) => (e: any) => setV({ ...v, [w]: { ...v[w], [b]: toAscii(e.currentTarget.value) } });
  const area = (label: string, k: string, hint: string) => <label class="field"><span>{label}</span><textarea rows={3} value={v[k]} onInput={set(k)} /><small class="soft">{hint}</small></label>;
  const hour = (h: number) => <option key={h} value={h}>{hourRange(h).split('–')[0]}{h === 30 ? ' (সারারাত)' : ''}</option>;
  return (
    <form class="stack" onSubmit={async (e) => {
      e.preventDefault(); setMsg('');
      if (v.acceptOnline && !v.bkash && !v.nagad) return setMsg('টাকা নেওয়ার জন্য অন্তত একটি বিকাশ বা নগদ নম্বর দিন।');
      const n = (x: any) => toAscii(String(x));
      await act('settings', { ...v, ...Object.fromEntries(['advance', 'holdMinutes', 'maxSlots', 'daysAhead', 'cancelHours'].map((k) => [k, n(v[k])])) }, 'সেটিংস সেভ হয়েছে');
    }}>
      <div class="panel stack"><h2>ঘণ্টাপ্রতি দাম (৳)</h2>
        <table><thead><tr><th scope="col">সময়</th><th scope="col">রবি–বৃহস্পতি</th><th scope="col">শুক্র–শনি</th></tr></thead><tbody>
          {BANDS.map((b) => <tr key={b.id}><th scope="row">{b.name}</th>{(['weekday', 'weekend'] as const).map((w) => <td key={w}><input class="num" inputMode="numeric" aria-label={`${b.name}, ${w === 'weekday' ? 'রবি–বৃহস্পতি' : 'শুক্র–শনি'}`} value={v[w][b.id]} onInput={price(w, b.id)} /></td>)}</tr>)}
        </tbody></table></div>
      <div class="panel stack"><h2>টাকা নেওয়া</h2>
        <Field label="বিকাশ নম্বর (Send Money)" inputMode="tel" value={v.bkash} onInput={set('bkash')} /><Field label="নগদ নম্বর (Send Money)" inputMode="tel" value={v.nagad} onInput={set('nagad')} />
        <Field label="অ্যাডভান্স (৳)" inputMode="numeric" value={v.advance} onInput={set('advance')} /></div>
      <div class="panel stack"><h2>যোগাযোগ ও ঠিকানা</h2>
        <Field label="ফোন" inputMode="tel" value={v.phone} onInput={set('phone')} /><Field label="হোয়াটসঅ্যাপ" inputMode="tel" value={v.whatsapp} onInput={set('whatsapp')} /><Field label="ঠিকানা" value={v.address} onInput={set('address')} />
        <Field label="গুগল ম্যাপ লিংক" type="url" value={v.mapUrl} onInput={set('mapUrl')} />
        {area('আসার পথ', 'directions', 'প্রতি লাইনে একটি ধাপ।')}{area('সুবিধা', 'facilities', 'প্রতি লাইনে একটি, যেমন পার্কিং। খালি রাখলে সাইটে দেখাবে না।')}</div>
      <div class="panel stack"><h2>বুকিংয়ের নিয়ম</h2>
        <label class="check"><input type="checkbox" checked={v.acceptOnline} onChange={(e) => setV({ ...v, acceptOnline: e.currentTarget.checked })} /> অনলাইনে বুকিং নেওয়া চালু</label>
        <div class="two"><label class="field"><span>খোলে</span><select value={v.openFrom} onChange={(e) => setV({ ...v, openFrom: +e.currentTarget.value })}>{Array.from({ length: 24 }, (_, i) => hour(i + 6))}</select></label>
          <label class="field"><span>বন্ধ হয়</span><select value={v.openTo} onChange={(e) => setV({ ...v, openTo: +e.currentTarget.value })}>{Array.from({ length: 24 }, (_, i) => hour(i + 7))}</select></label></div>
        <div class="two"><Field label="স্লট ধরে রাখা (মিনিট)" inputMode="numeric" value={v.holdMinutes} onInput={set('holdMinutes')} /><Field label="একবারে সর্বোচ্চ স্লট" inputMode="numeric" value={v.maxSlots} onInput={set('maxSlots')} /></div>
        <div class="two"><Field label="কত দিন আগে পর্যন্ত" inputMode="numeric" value={v.daysAhead} onInput={set('daysAhead')} /><Field label="রিফান্ডের সীমা (ঘণ্টা)" inputMode="numeric" value={v.cancelHours} onInput={set('cancelHours')} /></div></div>
      {msg && <p class="err" role="alert">{msg}</p>}
      <button class="btn">সেটিংস সেভ করুন</button>
    </form>
  );
}
