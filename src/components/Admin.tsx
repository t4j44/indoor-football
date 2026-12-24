import { useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, poll } from '../lib/client';
import type { Overview } from '../lib/engine';
import type { Settings } from '../lib/settings';
import { BANDS, addDays, arenaToday, isDay, toAscii } from '../lib/time';
import { Board, Legend } from './Board';
import { Launch, Password } from './admin/Launch';
import SiteEditor from './admin/SiteEditor';
import { Field, Icon, NAMES, STATUS, Sheet, WEEK, api, confirmText, f, lang, switchLang, t, wa, type Act } from './admin/ui';

const { num, taka, dayLabel, dhakaTime, hourRange, hourShort, hoursLabel, relDay } = f;
type Tab = 'day' | 'review' | 'report' | 'coupons' | 'site' | 'settings';
const TITLE = t('এরিনা অ্যাডমিন', 'Arena admin'), ARENA = t('মায়ের দোয়া এরিনা', 'Mayer Dua Arena');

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
function Login({ done }: { done: () => void }) {
  const [msg, setMsg] = useState('');
  return (
    <form class="login stack" onSubmit={async (e) => {
      e.preventDefault(); setMsg('');
      try { await api('/api/admin/login', { password: new FormData(e.currentTarget).get('password') }); done(); } catch (x) { setMsg((x as Error).message); }
    }}>
      <span class="plate">{ARENA}</span>
      <h1>{t('স্টাফ লগইন', 'Staff login')}</h1>
      <Field label={t('পাসওয়ার্ড', 'Password')} name="password" type="password" autoComplete="current-password" autoFocus />
      {msg && <p class="err" role="alert">{msg}</p>}
      <button class="btn">{t('লগইন', 'Log in')}</button>
    </form>
  );
}

export default function Admin() {
  const [auth, setAuth] = useState<'?' | 'no' | 'yes'>('?');
  const [tab, setTab] = useState<Tab>('day');
  const [day, setDay] = useState(arenaToday());
  const [o, setO] = useState<Overview | null>(null);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState('');
  const [open, setOpen] = useState<any>(null);
  const [sent, setSent] = useState<any>(null);
  const seen = useRef(-1);
  const want = useRef(day);

  const say = (x: string) => { setToast(x); setTimeout(() => setToast(''), 3500); };
  const load = async (d = want.current) => {
    try {
      const r = await api<Overview>('/api/admin/overview?day=' + d);
      if (d !== want.current) return;
      setO(r); setAuth('yes');
      if (seen.current >= 0 && r.review.length > seen.current) beep();
      seen.current = r.review.length;
      document.title = (r.review.length ? `(${num(r.review.length)}) ` : '') + TITLE;
    } catch (e) { if ((e as ApiError).code === 'login') setAuth('no'); else say((e as Error).message); }
  };
  useEffect(() => { load(); return poll(() => load(), 10000); }, []);
  const show = (d: string) => { if (!isDay(d)) return; want.current = d; setDay(d); setOpen(null); load(d); };
  /** Runs an action, then always reloads so the screen can never drift from the database. */
  const busy = useRef(false);
  const act = async (name: string, data: object, ok: string) => {
    // A second tap while the first is still travelling does nothing.
    if (busy.current) return null;
    busy.current = true; document.documentElement.classList.add('busy');
    try { const r = await api('/api/admin/' + name, data); await load(); say(ok); return r; }
    catch (e) { say((e as Error).message); if ((e as ApiError).code === 'login') setAuth('no'); else await load(); return null; }
    finally { busy.current = false; document.documentElement.classList.remove('busy'); }
  };

  if (auth === 'no') return <Login done={() => load()} />;
  if (!o) return <p class="login">{t('লোড হচ্ছে…', 'Loading…')}</p>;
  const tabs: [Tab, string][] = [['day', t('সময়সূচি', 'Schedule')], ['review', t('যাচাই', 'Verify')], ['report', t('হিসাব', 'Report')], ['coupons', t('কুপন', 'Coupons')], ['site', t('ওয়েবসাইট', 'Website')], ['settings', t('সেটিংস', 'Settings')]];
  const go = (id: Tab) => {
    if (id === tab || (dirty && !confirm(t('সেভ করা হয়নি। বদল বাদ দিয়ে অন্য পাতায় যাবেন?', 'You have unsaved changes. Leave without saving?')))) return;
    setDirty(false); setTab(id); scrollTo(0, 0);
  };
  const waiting = o.review.length + o.refunds.length + o.reviews.length;
  return (
    <div class="adm">
      <header class="top">
        <a class="plate" href={t("/", "/en")}>{ARENA}</a>
        <span class="row"><button class="btn sm plain" lang={t('en', 'bn')} onClick={switchLang}>{t('EN', 'বাংলা')}</button><button class="btn sm dark" onClick={async () => { await api('/api/admin/logout', {}); setAuth('no'); setO(null); }}>{t('লগআউট', 'Log out')}</button></span>
      </header>
      <nav class="tabs" aria-label={t('অ্যাডমিন', 'Admin')}>{tabs.map(([id, name]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon n={id} />{name}{id === 'review' && waiting > 0 && <i>{num(waiting)}</i>}</button>)}</nav>
      {!o.settings.configured && tab !== 'settings' && <p class="note">{t('অনলাইন বুকিং এখনো বন্ধ। সেটিংসে দাম, ফোন আর বিকাশ/নগদ নম্বর দিয়ে সেভ করলেই চালু হবে।', 'Online booking is still off. It opens once you save prices, phone and a bKash or Nagad number in Settings.')} <button class="btn sm" onClick={() => go('settings')}>{t('সেটিংসে যান', 'Open settings')}</button></p>}

      {tab === 'day' && <DayView o={o} day={day} show={show} act={act} openIt={setOpen} sent={setSent} say={say} />}
      {tab === 'review' && <ReviewView o={o} act={act} sent={setSent} />}
      {tab === 'report' && <Report say={say} />}
      {tab === 'coupons' && <Coupons act={act} />}
      {tab === 'site' && <SiteEditor site={o.settings.site} act={act} say={say} dirty={dirty} setDirty={setDirty} />}
      {tab === 'settings' && <Launch go={go} say={say} seen={o.settings} />}
      {tab === 'settings' && <SettingsView s={o.settings} act={act} setDirty={setDirty} />}
      {tab === 'settings' && <Password act={act} />}

      {open && <Detail b={open} act={act} close={() => setOpen(null)} sent={setSent} />}
      {sent && (
        <Sheet title={t('গ্রাহককে জানান', 'Tell the customer')} onClose={() => setSent(null)}>
          <p>{sent.name}, {num(sent.phone)}</p><pre>{confirmText(sent)}</pre>
          <a class="btn" href={wa(sent.phone, confirmText(sent))} target="_blank" rel="noopener">{t('হোয়াটসঅ্যাপে পাঠান', 'Send on WhatsApp')}</a>
        </Sheet>
      )}
      <p class="toast" role="status" hidden={!toast}>{toast}</p>
    </div>
  );
}

function DayView({ o, day, show, act, openIt, sent, say }: { o: Overview; day: string; show: (d: string) => void; act: Act; openIt: (b: any) => void; sent: (b: any) => void; say: (t: string) => void }) {
  const [sel, setSel] = useState<number[]>([]);
  const [form, setForm] = useState<'' | 'booking' | 'block'>('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[] | null>(null);
  const [view, setView] = useState(localStorage.getItem('mda-view') === 'week' ? 'week' : 'day');
  const [week, setWeek] = useState<any>(null);
  const look = (x: string) => { setView(x); localStorage.setItem('mda-view', x); };
  // Reloads with every refresh of the panel, so the boxes stay live.
  useEffect(() => {
    if (view !== 'week') return;
    let on = true;
    api('/api/admin/week?day=' + day).then((r) => on && setWeek(r)).catch(() => {});
    return () => { on = false; };
  }, [view, day, o]);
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
        <input type="search" aria-label={t('নাম, নম্বর বা কোড দিয়ে খুঁজুন', 'Search by name, number or code')} placeholder={t('নাম, নম্বর বা কোড', 'Name, number or code')} value={q} onInput={(e) => { setQ(e.currentTarget.value); if (!e.currentTarget.value) setFound(null); }} />
        <button class="btn plain sm">{t('খুঁজুন', 'Search')}</button>
      </form>
      {found && <ul class="list">{found.length === 0 && <li>{t('কিছু পাওয়া যায়নি।', 'Nothing found.')}</li>}{found.map((b) => <li key={b.id}><button onClick={() => openIt(b)}><b>{b.name}</b> <span class="soft">{dayLabel(b.day)}, {hoursLabel(b.hours)}, {STATUS[b.status]}</span></button></li>)}</ul>}
      <div class="view" role="group" aria-label={t('কীভাবে দেখবেন', 'View')}><button aria-pressed={view === 'day'} onClick={() => look('day')}>{t('এক দিন', 'One day')}</button><button aria-pressed={view === 'week'} onClick={() => look('week')}>{t('পুরো সপ্তাহ', 'Whole week')}</button></div>
      <div class="nav">
        <button class="btn plain sm" aria-label={t('আগের দিন', 'Previous day')} onClick={() => show(addDays(day, view === 'week' ? -7 : -1))}>←</button>
        <label><b>{relDay(day)}</b><span>{dayLabel(day)}</span><input type="date" aria-label={t('তারিখ', 'Date')} value={day} onInput={(e) => show(e.currentTarget.value)} /></label>
        <button class="btn plain sm" aria-label={t('পরের দিন', 'Next day')} onClick={() => show(addDays(day, view === 'week' ? 7 : 1))}>→</button>
      </div>
      {due > 0 && <p class="soft">{t('মাঠে আদায় বাকি ', 'To collect at the arena: ')}<b class="num">{taka(due)}</b></p>}
      {view === 'week' ? <><Legend lang={lang} show="fbrhkp" />{week && <Board lang={lang} any days={week.days} onPick={(d) => { look('day'); show(d); }} />}</> : <><Legend lang={lang} show="fbrhk" />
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
              {b ? <span class="who"><b>{b.name}</b>{!cont && b.kind !== 'block' && <small class="num">{num(b.phone)}</small>}</span> : <span class="who soft">{free ? t('ফাঁকা', 'Open') : t('পার হয়েছে', 'Past')}</span>}
              {b && b.kind !== 'block' && !cont && <span class="st">{b.status === 'confirmed' ? (b.total > b.paid ? t(`বাকি ${taka(b.total - b.paid)}`, `${taka(b.total - b.paid)} due`) : t('পরিশোধ', 'Paid')) : STATUS[b.status]}</span>}
            </button>
          );
        })}
      </div></>}
      {sel.length > 0 && view === 'day' && (
        <div class="bar"><div><small>{hoursLabel(sel)}</small></div><span class="row"><button class="btn plain sm" onClick={() => setForm('block')}>{t('বন্ধ রাখুন', 'Close slots')}</button><button class="btn sm" onClick={() => setForm('booking')}>{t('বুকিং দিন', 'Add booking')}</button></span></div>
      )}
      {form && (
        <Sheet title={form === 'block' ? t('মাঠ বন্ধ রাখুন', 'Close the arena') : t('বুকিং যোগ করুন', 'Add a booking')} onClose={() => setForm('')}>
          <p>{dayLabel(day)}, {hoursLabel(sel)}</p>
          <form class="stack" onSubmit={async (e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            const r = await act('create', { ...d, price: d.price ? toAscii(String(d.price)) : '', kind: form, day, hours: sel }, t('সেভ হয়েছে', 'Saved'));
            if (!r) return;
            setForm(''); setSel([]);
            if (r.clashes.length) say(t(`${num(r.made.length)} সপ্তাহ বুক হয়েছে। আগে থেকে বুকড: ${r.clashes.map(dayLabel).join('; ')}`, `${r.made.length} weeks booked. Already taken: ${r.clashes.map(dayLabel).join('; ')}`));
            else if (form === 'booking') sent(r.made[0]);
          }}>
            {form === 'booking' && <><Field label={t('নাম', 'Name')} name="name" required maxLength={60} /><Field label={t('মোবাইল নম্বর', 'Mobile number')} name="phone" type="tel" inputMode="tel" required /><Field label={t('মোট দাম', 'Total price')} name="price" inputMode="numeric" hint={t('খালি রাখলে সেটিংসের দাম বসবে।', 'Leave empty to use the price in Settings.')} /></>}
            {form === 'block' && <Field label={t('কারণ', 'Reason')} name="name" placeholder={t('যেমন মেরামত', 'e.g. repairs')} maxLength={60} />}
            <Field label={t('কত সপ্তাহ চলবে?', 'For how many weeks?')} name="weeks" type="number" min={1} max={26} defaultValue="1" hint={t('প্রতি সপ্তাহে একই দিন ও সময়ে।', 'Same day and time every week.')} />
            <button class="btn">{t('সেভ করুন', 'Save')}</button>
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
    <Sheet title={b.kind === 'block' ? t('মাঠ বন্ধ', 'Closed') : b.name} onClose={close}>
      <p><b>{dayLabel(b.day)}</b><br />{hoursLabel(b.hours)}</p>
      {b.kind !== 'block' && <p class="num">{num(b.phone)}, {b.code}, {STATUS[b.status]}<br />{t('মোট', 'Total')} {taka(b.total)}, {t('পেয়েছি', 'received')} {taka(b.paid)}{b.status === 'confirmed' && due > 0 && <b>, {t('বাকি', 'due')} {taka(due)}</b>}</p>}
      {b.note && <p class="soft">{b.note}</p>}
      {mode === '' && <>
        {b.status === 'confirmed' && due > 0 && <button class="btn" onClick={async () => { if (await act('collect', { id: b.id, amount: due }, t('টাকা জমা হয়েছে', 'Payment recorded'))) close(); }}>{t(`${taka(due)} বুঝে পেয়েছি`, `Received ${taka(due)}`)}</button>}
        {b.kind !== 'block' && <div class="two"><a class="btn plain sm" href={'tel:' + b.phone}>{t('কল করুন', 'Call')}</a>{b.status === 'confirmed' ? <button class="btn plain sm" onClick={() => { close(); sent(b); }}>{t('হোয়াটসঅ্যাপ', 'WhatsApp')}</button> : <a class="btn plain sm" href={wa(b.phone, `মায়ের দোয়া এরিনা, বুকিং ${b.code}\n`)} target="_blank" rel="noopener">{t('হোয়াটসঅ্যাপ', 'WhatsApp')}</a>}</div>}
        {active && <div class="two">{<button class="btn plain sm" onClick={() => setMode('move')}>{t('সময় বদলান', 'Change time')}</button>}<button class="btn bad sm" onClick={() => setMode('cancel')}>{b.kind === 'block' ? t('খুলে দিন', 'Open up') : t('বাতিল', 'Cancel')}</button></div>}
      <History id={b.id} />
      </>}
      {mode === 'cancel' && (b.kind === 'block' || (b.paid === 0 && b.status !== 'review')
        ? <button class="btn bad" onClick={async () => { if (await act('cancel', { id: b.id }, t('স্লট খুলে দেওয়া হয়েছে', 'Slot opened'))) close(); }}>{t('হ্যাঁ, স্লট খুলে দিন', 'Yes, open the slot')}</button>
        : <><p>{t('গ্রাহকের দেওয়া টাকা কি ফেরত দেবেন?', 'Refund what the customer paid?')}</p><div class="two"><button class="btn sm" onClick={async () => { if (await act('cancel', { id: b.id, refund: true }, t('বাতিল হয়েছে, রিফান্ড তালিকায় আছে', 'Cancelled, on the refund list'))) close(); }}>{t('ফেরত দেব', 'Refund')}</button><button class="btn bad sm" onClick={async () => { if (await act('cancel', { id: b.id, refund: false }, t('বাতিল হয়েছে', 'Cancelled'))) close(); }}>{t('ফেরত নয়', 'No refund')}</button></div></>)}
      {mode === 'move' && <>
        <Field label={t('নতুন দিন', 'New day')} type="date" value={d} onInput={(e) => setD(e.currentTarget.value)} />
        <p class="soft">{t(`${num(b.hours.length)}টি স্লট বাছুন। দাম আগেরটাই থাকবে।`, `Choose ${b.hours.length} slot(s). The price stays the same.`)}</p>
        <div class="chips">{[...state].map((c, i) => i + 6).filter((h) => state[h - 6] === 'f' || own(h)).map((h) => <button key={h} type="button" aria-pressed={pick.includes(h)} onClick={() => setPick(pick.includes(h) ? pick.filter((x) => x !== h) : [...pick, h].slice(-b.hours.length))}>{hourRange(h)}</button>)}</div>
        <button class="btn" disabled={pick.length !== b.hours.length} onClick={async () => { const r = await act('move', { id: b.id, day: d, hours: pick }, t('সময় বদলানো হয়েছে', 'Time changed')); if (r) { close(); if (r.kind !== 'block' && r.status === 'confirmed') sent(r); } }}>{t('সময় বদলান', 'Change time')}</button>
      </>}
    </Sheet>
  );
}

const DID: Record<string, string> = {
  held: t('স্লট রেখেছেন', 'held the slot'), confirmed: t('বুকিং নিশ্চিত', 'confirmed'), trx_submitted: t('TrxID দিয়েছেন', 'sent a TrxID'), late_payment: t('দেরিতে পেমেন্ট', 'paid too late'), refund_due: t('রিফান্ড পাওনা', 'refund owed'),
  expired: t('সময় শেষ', 'ran out of time'), created: t('বুকিং দিয়েছেন', 'added the booking'), cancelled: t('বাতিল', 'cancelled'), collected: t('টাকা নিয়েছেন', 'collected'), refunded: t('ফেরত দিয়েছেন', 'refunded'), moved: t('সময় বদলেছেন, আগে ছিল', 'moved it from'),
};
const WHO: Record<string, string> = { customer: t('গ্রাহক', 'Customer'), admin: t('স্টাফ', 'Staff'), gateway: t('অনলাইন পেমেন্ট', 'Online payment'), system: t('নিজে থেকে', 'Automatic') };
const did = (action: string) => {
  const [a, x = ''] = action.split(':'), [d, h = ''] = x.split('/');
  return DID[a] + (a === 'collected' || a === 'refunded' ? ' ' + taka(+x) : a === 'moved' ? ` ${dayLabel(d)}, ${hoursLabel(h.split('+').map(Number))}` : '');
};
function History({ id }: { id: string }) {
  const [r, setR] = useState<any>(null);
  return (
    <details class="hist" onToggle={(e) => { if (e.currentTarget.open && !r) api('/api/admin/history?id=' + id).then(setR).catch(() => {}); }}>
      <summary>{t('কে কী করেছেন', 'History')}</summary>
      {r && <ul>{r.payments.map((p: any) => <li key={p.created_at}><b>{NAMES[p.method]} {taka(p.amount)}</b> {p.trx_id}</li>)}{r.events.map((e: any) => <li key={e.at}>{WHO[e.actor] ?? e.actor}: {did(e.action)}<small class="soft">{dhakaTime(e.at)}</small></li>)}</ul>}
    </details>
  );
}

function ReviewView({ o, act, sent }: { o: Overview; act: Act; sent: (b: any) => void }) {
  const [no, setNo] = useState('');
  if (!o.review.length && !o.refunds.length && !o.reviews.length) return <p class="empty">{t('সব যাচাই শেষ। নতুন বুকিং এলে এখানে শব্দসহ দেখাবে।', 'All done. New bookings appear here with a sound.')}</p>;
  return (
    <section class="stack">
      {o.review.map((b) => (
        <article key={b.id} class="panel stack">
          <div><h3>{b.name}</h3><p>{dayLabel(b.day)}, {hoursLabel(b.hours)}</p><a class="num" href={'tel:' + b.phone}>{num(b.phone)}</a></div>
          <div class="trx"><span>{NAMES[b.method]} <b class="num">{taka(b.amount)}</b></span><code>{b.trx_id}</code><small class="soft">{dhakaTime(b.paid_at)}</small></div>
          <p class="soft small">{t(`${NAMES[b.method]} অ্যাপে এই TrxID আর টাকার পরিমাণ মিলিয়ে নিন।`, `Match this TrxID and amount in the ${NAMES[b.method]} app.`)}</p>
          {no === b.id ? <div class="two"><button class="btn bad sm" onClick={() => act('reject', { id: b.id }, t('বাতিল হয়েছে, স্লট খুলে গেছে', 'Cancelled, slot is open again'))}>{t('হ্যাঁ, টাকা আসেনি', 'Yes, no money came')}</button><button class="btn plain sm" onClick={() => setNo('')}>{t('ফিরে যান', 'Go back')}</button></div>
            : <div class="two"><button class="btn sm" onClick={async () => { const r = await act('confirm', { id: b.id }, t('বুকিং নিশ্চিত হয়েছে', 'Booking confirmed')); if (r) sent(r); }}>{t('টাকা পেয়েছি', 'Money received')}</button><button class="btn bad sm" onClick={() => setNo(b.id)}>{t('টাকা আসেনি', 'No money')}</button></div>}
        </article>
      ))}
      {o.refunds.length > 0 && <h2>{t('রিফান্ড দিতে হবে', 'Refunds to send')}</h2>}
      {o.refunds.map((r) => (
        <article key={r.id} class="panel stack"><div><h3>{r.name} <span class="num">{taka(r.amount)}</span></h3><p class="num">{num(r.phone)}, {NAMES[r.method]} {r.trx_id}</p></div>
          <button class="btn plain sm" onClick={() => act('refunded', { id: r.id }, t('রিফান্ড সম্পন্ন', 'Refund done'))}>{t('টাকা ফেরত পাঠিয়েছি', 'Refund sent')}</button></article>
      ))}
      {o.reviews.length > 0 && <h2>{t('গ্রাহকের মতামত', 'Customer reviews')}</h2>}
      {o.reviews.map((r) => (
        <article key={r.booking_id} class="panel stack"><div><h3>{r.name}, {num(r.rating)}/{num(5)}</h3><p>{r.body}</p></div>
          <div class="two"><button class="btn sm" onClick={() => act('review', { id: r.booking_id, approve: true }, t('সাইটে দেখানো হচ্ছে', 'Now on the site'))}>{t('সাইটে দেখান', 'Show on site')}</button><button class="btn bad sm" onClick={() => act('review', { id: r.booking_id }, t('মুছে ফেলা হয়েছে', 'Deleted'))}>{t('মুছুন', 'Delete')}</button></div></article>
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
      <div class="two"><Field label={t('থেকে', 'From')} type="date" value={from} onInput={(e) => setFrom(e.currentTarget.value)} /><Field label={t('পর্যন্ত', 'To')} type="date" value={to} onInput={(e) => setTo(e.currentTarget.value)} /></div>
      {r && <>
        <a class="btn plain sm add" href={`/api/admin/export?from=${from}&to=${to}`} download>{t('Excel-এ নামান', 'Download for Excel')}</a>
        <dl class="panel sums num"><div><dt>{t('বুকিং', 'Bookings')}</dt><dd>{num(r.bookings)}{t('টি', '')}</dd></div><div><dt>{t('খেলার সময়', 'Hours played')}</dt><dd>{num(r.hours)} {t('ঘণ্টা', 'hours')}</dd></div><div><dt>{t('মোট বিল', 'Billed')}</dt><dd>{taka(r.billed)}</dd></div><div><dt>{t('হাতে এসেছে', 'Received')}</dt><dd>{taka(r.collected)}</dd></div></dl>
        {r.byHour.length > 0 && <div class="panel"><h3>{t('কোন সময়ে চাহিদা বেশি', 'Busiest times')}</h3><ul class="bars">{r.byHour.map((x: any) => <li key={x.hour}><span>{hourRange(x.hour)}</span><i style={{ width: (x.n / max) * 100 + '%' }} /><b class="num">{num(x.n)}</b></li>)}</ul></div>}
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
      <form class="panel stack" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; if (await act('coupon', Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, toAscii(String(v))])), t('কুপন সেভ হয়েছে', 'Coupon saved'))) { f.reset(); load(); } }}>
        <h2>{t('নতুন কুপন', 'New coupon')}</h2>
        <Field label={t('কোড', 'Code')} name="code" required placeholder="EID10" autoCapitalize="characters" hint={t('ইংরেজি অক্ষর ও সংখ্যা', 'English letters and numbers')} />
        <div class="two"><label class="field"><span>{t('ধরন', 'Type')}</span><select name="kind"><option value="percent">{t('শতাংশ %', 'Percent %')}</option><option value="flat">{t('টাকা ৳', 'Taka ৳')}</option></select></label><Field label={t('ছাড়', 'Discount')} name="value" inputMode="numeric" required /></div>
        <div class="two"><Field label={t('সর্বোচ্চ ব্যবহার', 'Maximum uses')} name="maxUses" inputMode="numeric" placeholder={t('সীমা নেই', 'No limit')} /><Field label={t('শেষ তারিখ', 'Last day')} name="expires" type="date" /></div>
        <button class="btn">{t('কুপন তৈরি করুন', 'Create coupon')}</button>
      </form>
      {rows.map((c) => <div key={c.code} class="panel row cpn"><div><b>{c.code}</b><p class="soft">{c.kind === 'percent' ? num(c.value) + t('% ছাড়', '% off') : taka(c.value) + t(' ছাড়', ' off')}{c.max_uses && t(`, সর্বোচ্চ ${num(c.max_uses)} বার`, `, up to ${c.max_uses} uses`)}{c.expires_on && t(`, ${dayLabel(c.expires_on)} পর্যন্ত`, `, until ${dayLabel(c.expires_on)}`)}</p></div>
        <button class="btn plain sm" onClick={async () => { await act('coupon', { code: c.code, kind: c.kind, value: c.value, maxUses: c.max_uses, expires: c.expires_on, active: !c.active }, c.active ? t('কুপন বন্ধ', 'Coupon off') : t('কুপন চালু', 'Coupon on')); load(); }}>{c.active ? t('বন্ধ করুন', 'Turn off') : t('চালু করুন', 'Turn on')}</button>
        <button class="ic red" aria-label={t('মুছুন', 'Remove') + ': ' + c.code} onClick={async () => { if (!confirm(t(`${c.code} কুপন মুছবেন?`, `Remove coupon ${c.code}?`))) return; await act('couponDelete', { code: c.code }, t('কুপন মুছে ফেলা হয়েছে', 'Coupon removed')); load(); }}><Icon n="bin" /></button></div>)}
    </section>
  );
}

function SettingsView({ s, act, setDirty }: { s: Settings; act: Act; setDirty: (d: boolean) => void }) {
  const [v, setV] = useState<any>(s);
  useEffect(() => { if (v !== s) setDirty(true); }, [v]);
  const set = (k: string) => (e: any) => setV({ ...v, [k]: e.currentTarget.value });
  const price = (w: 'weekday' | 'weekend', b: string) => (e: any) => setV({ ...v, [w]: { ...v[w], [b]: toAscii(e.currentTarget.value) } });
  const hour = (h: number) => <option key={h} value={h}>{hourShort(h)}{h === 30 ? t(' (সারারাত)', ' (all night)') : ''}</option>;
  return (
    <form class="stack" onSubmit={async (e) => {
      e.preventDefault();
      const n = (x: any) => toAscii(String(x));
      if (await act('settings', { ...v, ...Object.fromEntries(['advance', 'holdMinutes', 'maxSlots', 'daysAhead', 'cancelHours'].map((k) => [k, n(v[k])])) }, t('সেটিংস সেভ হয়েছে', 'Settings saved'))) setDirty(false);
    }}>
      <div class="panel stack"><h2>{t('ঘণ্টাপ্রতি দাম (৳)', 'Price per hour (৳)')}</h2>
        <table><thead><tr><th scope="col">{t('সময়', 'Time')}</th><th scope="col">{WEEK.weekday}</th><th scope="col">{WEEK.weekend}</th></tr></thead><tbody>
          {BANDS.map((b) => <tr key={b.id}><th scope="row">{b.name[lang]}</th>{(['weekday', 'weekend'] as const).map((w) => <td key={w}><input class="num" inputMode="numeric" aria-label={`${b.name[lang]}, ${WEEK[w]}`} value={v[w][b.id]} onInput={price(w, b.id)} /></td>)}</tr>)}
        </tbody></table></div>
      <div class="panel stack"><h2>{t('টাকা নেওয়া', 'Taking payment')}</h2>
        <Field label={t('বিকাশ নম্বর (Send Money)', 'bKash number (Send Money)')} inputMode="tel" value={v.bkash} onInput={set('bkash')} /><Field label={t('নগদ নম্বর (Send Money)', 'Nagad number (Send Money)')} inputMode="tel" value={v.nagad} onInput={set('nagad')} />
        <Field label={t('অ্যাডভান্স (৳)', 'Advance (৳)')} inputMode="numeric" value={v.advance} onInput={set('advance')} /></div>
      <div class="panel stack"><h2>{t('যোগাযোগ', 'Contact')}</h2>
        <Field label={t('ফোন', 'Phone')} inputMode="tel" value={v.phone} onInput={set('phone')} /><Field label={t('হোয়াটসঅ্যাপ', 'WhatsApp')} inputMode="tel" value={v.whatsapp} onInput={set('whatsapp')} /><p class="soft small">{t('ঠিকানা ও ম্যাপ ওয়েবসাইট পাতায় বদলানো যায়।', 'Address and map are on the Website screen.')}</p></div>
      <div class="panel stack"><h2>{t('বুকিংয়ের নিয়ম', 'Booking rules')}</h2>
        <label class="check"><input type="checkbox" checked={v.acceptOnline} onChange={(e) => setV({ ...v, acceptOnline: e.currentTarget.checked })} /> {t('অনলাইনে বুকিং নেওয়া চালু', 'Take bookings online')}</label>
        <div class="two"><label class="field"><span>{t('খোলে', 'Opens')}</span><select value={v.openFrom} onChange={(e) => setV({ ...v, openFrom: +e.currentTarget.value })}>{Array.from({ length: 24 }, (_, i) => hour(i + 6))}</select></label>
          <label class="field"><span>{t('বন্ধ হয়', 'Closes')}</span><select value={v.openTo} onChange={(e) => setV({ ...v, openTo: +e.currentTarget.value })}>{Array.from({ length: 24 }, (_, i) => hour(i + 7))}</select></label></div>
        <div class="two"><Field label={t('স্লট ধরে রাখা (মিনিট)', 'Hold a slot for (minutes)')} inputMode="numeric" value={v.holdMinutes} onInput={set('holdMinutes')} /><Field label={t('একবারে সর্বোচ্চ স্লট', 'Most slots at once')} inputMode="numeric" value={v.maxSlots} onInput={set('maxSlots')} /></div>
        <div class="two"><Field label={t('কত দিন আগে পর্যন্ত', 'Days bookable ahead')} inputMode="numeric" value={v.daysAhead} onInput={set('daysAhead')} /><Field label={t('রিফান্ডের সীমা (ঘণ্টা)', 'Refund limit (hours)')} inputMode="numeric" value={v.cancelHours} onInput={set('cancelHours')} /></div></div>
      <button class="btn">{t('সেটিংস সেভ করুন', 'Save settings')}</button>
    </form>
  );
}
