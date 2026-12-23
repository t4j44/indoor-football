import { useEffect, useState } from 'preact/hooks';
import { api, poll } from '../lib/client';
import type { PublicBooking } from '../lib/engine';
import { bn, dayLabel, hoursLabel, lateNote, slotEnd, slotStart, taka, toAscii } from '../lib/time';

interface Props { token: string; first: PublicBooking; ways: { bkash: string; nagad: string; gateway: boolean }; whatsapp: string; phone: string; address: string; cancelHours: number }
const NAMES = { bkash: 'বিকাশ', nagad: 'নগদ' } as const;

export default function Ticket({ token, first, ways, whatsapp, phone, address, cancelHours }: Props) {
  const [b, setB] = useState(first);
  const [end, setEnd] = useState(0);
  const [left, setLeft] = useState(first.msLeft);
  const manual = (['bkash', 'nagad'] as const).filter((m) => ways[m]);
  const [method, setMethod] = useState<'bkash' | 'nagad'>(manual[0] ?? 'bkash');
  const [trx, setTrx] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState('');

  const take = (n: PublicBooking) => { setB(n); setEnd(Date.now() + n.msLeft); };
  const refresh = () => api('/api/b/' + token).then(take).catch(() => {});
  useEffect(() => { setEnd(Date.now() + first.msLeft); return poll(refresh, 8000); }, []);
  useEffect(() => {
    if (b.status !== 'held' || !end) return;
    const tick = () => { const ms = end - Date.now(); setLeft(Math.max(0, ms)); if (ms <= 0) { clearInterval(id); refresh(); } };
    const id = setInterval(tick, 500); tick();
    return () => clearInterval(id);
  }, [b.status, end]);

  const act = async (action: string, data: object = {}) => {
    if (busy) return;
    setBusy(action); setMsg('');
    try {
      const r = await api('/api/b/' + token, { action, ...data });
      if (r.url) { location.href = r.url; return; }
      take(r); setSure(false);
    } catch (e) { setMsg((e as Error).message); refresh(); }
    setBusy('');
  };
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote('কপি হয়নি। চেপে ধরে কপি করুন।'); }
    setTimeout(() => setNote(''), 2500);
  };
  const share = async () => {
    const text = `খেলা আছে! মায়ের দোয়া এরিনা\n${dayLabel(b.day)}\n${hoursLabel(b.hours)}${address ? '\n' + address : ''}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch {} } else copy(text, 'কপি হয়েছে');
  };
  const calendar = () => {
    const z = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
    const runs = b.hours.filter((h) => !b.hours.includes(h - 1)).map((h) => { let e = h; while (b.hours.includes(e + 1)) e++; return [slotStart(b.day, h), slotEnd(b.day, e)]; });
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mayer Dua Arena//BN', ...runs.flatMap(([s, e], i) => ['BEGIN:VEVENT', `UID:${b.code}-${i}@mayerdua`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`, 'SUMMARY:ফুটবল, মায়ের দোয়া এরিনা', `DESCRIPTION:${b.code}`, ...(address ? ['LOCATION:' + address.replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ')] : []), 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:খেলা ১ ঘণ্টা পরে', 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = b.code + '.ics'; a.click();
  };

  const mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
  const live = b.status === 'held' || b.status === 'review' || b.status === 'confirmed';
  const head = {
    held: 'স্লট আপনার জন্য রাখা আছে', review: 'পেমেন্ট মিলিয়ে দেখছি', confirmed: 'বুকিং নিশ্চিত, মাঠে দেখা হবে!', expired: 'সময় শেষ হয়ে গেছে', cancelled: 'বুকিং বাতিল হয়েছে',
  }[b.status];
  const lead = {
    held: 'সময় শেষ হওয়ার আগে টাকা পাঠিয়ে TrxID দিন।',
    review: 'TrxID পেয়েছি, স্লটটি আপনারই থাকছে। নিশ্চিত হলে এই পেজেই টিকিট দেখাবে।',
    confirmed: b.total > b.paid ? `মাঠে এসে বাকি ${taka(b.total - b.paid)} দেবেন।` : 'পুরো টাকা পরিশোধ হয়েছে।',
    expired: 'টাকা না পাঠিয়ে থাকলে আবার স্লট বাছুন। পাঠিয়ে থাকলে নিচে TrxID দিন, স্লট ফাঁকা থাকলে সেটাই পাবেন, না হলে টাকা ফেরত।',
    cancelled: b.payment?.status === 'refund_due' ? 'আপনার টাকা ফেরত দেওয়া হবে।' : b.payment?.status === 'refunded' ? 'আপনার টাকা ফেরত দেওয়া হয়েছে।'
      : b.reason === 'payment_not_found' ? 'দেওয়া TrxID-তে কোনো পেমেন্ট পাইনি। টাকা পাঠিয়ে থাকলে আমাদের জানান।' : 'স্লটটি এখন অন্যদের জন্য খোলা।',
  }[b.status];
  const late = lateNote(b.day, b.hours);

  return (
    <div class="tick">
      <div aria-live="polite">
        <h1>{head}</h1>
        <p class="soft">{b.reason === 'late_payment' ? 'পেমেন্ট আসার আগেই স্লটটি অন্য কেউ নিয়েছেন। আপনার টাকা ফেরত দেওয়া হবে।' : lead}</p>
      </div>
      {b.status === 'held' && <p class={'clock num' + (left < 120000 ? ' hot' : '')} role="timer">{bn(mm)}:{bn(String(ss).padStart(2, '0'))}</p>}

      <article class={'stub ' + b.status}>
        <div class="band" aria-hidden="true" />
        <div class="in">
          <p class="d">{dayLabel(b.day)}</p>
          <p class="t">{hoursLabel(b.hours)}</p>
          {late && <p class="soft small">{late}</p>}
          <dl class="num">
            <div><dt>নাম</dt><dd>{b.name}</dd></div>
            <div><dt>বুকিং কোড</dt><dd class="code">{b.code}</dd></div>
            {b.discount > 0 && <div><dt>ছাড়</dt><dd>{taka(b.discount)}</dd></div>}
            <div><dt>মোট</dt><dd>{taka(b.total)}</dd></div>
            <div><dt>পরিশোধ</dt><dd>{taka(b.paid)}{b.status === 'review' && ' (যাচাই চলছে)'}</dd></div>
          </dl>
        </div>
      </article>
      {note && <p role="status" class="toast">{note}</p>}

      {(b.status === 'held' || b.status === 'expired') && (
        <section class="stack">
          {b.status === 'held' && ways.gateway && <button class="btn wide" disabled={!!busy} onClick={() => act('gateway')}>{busy === 'gateway' ? 'পেমেন্ট পেজ খুলছে…' : `${taka(b.payNow)} অনলাইনে দিন`}</button>}
          {manual.length > 0 && (
            <form class="panel stack" onSubmit={(e) => { e.preventDefault(); act('trx', { method, trx: toAscii(trx) }); }}>
              {ways.gateway && <h2 class="h">অথবা নিজে টাকা পাঠান</h2>}
              {manual.length > 1 && <fieldset><legend class="sr">পেমেন্ট মাধ্যম</legend><div class="two">{manual.map((m) => <label key={m}><input type="radio" name="m" checked={method === m} onChange={() => setMethod(m)} /><b>{NAMES[m]}</b></label>)}</div></fieldset>}
              {b.status === 'held' && (
                <ol class="steps">
                  <li>{NAMES[method]} অ্যাপে <b>Send Money</b> খুলুন।
                    <span class="cp"><b class="num">{ways[method]}</b><button type="button" class="btn plain sm" onClick={() => copy(ways[method], 'নম্বর কপি হয়েছে')}>কপি</button></span></li>
                  <li>ঠিক <b class="num">{taka(b.payNow)}</b> পাঠান।</li>
                  <li>SMS থেকে TrxID এখানে লিখুন।</li>
                </ol>
              )}
              <label class="field"><span>TrxID</span><input value={trx} onInput={(e) => setTrx(e.currentTarget.value)} autoCapitalize="characters" autoComplete="off" spellcheck={false} maxLength={14} placeholder="যেমন BKA7H2K9QX" /></label>
              {msg && <p class="err" role="alert">{msg}</p>}
              <button class="btn wide" disabled={!!busy || trx.trim().length < 8}>{busy === 'trx' ? 'জমা হচ্ছে…' : 'TrxID জমা দিন'}</button>
            </form>
          )}
          {b.status === 'expired' && <a class="btn plain wide" href="/booking">আবার স্লট বাছুন</a>}
        </section>
      )}
      {b.status === 'confirmed' && !b.ended && <div class="two"><button class="btn" onClick={share}>দলকে পাঠান</button><button class="btn plain" onClick={calendar}>ক্যালেন্ডারে রাখুন</button></div>}
      {b.status === 'cancelled' && <a class="btn wide" href="/booking">নতুন বুকিং করুন</a>}
      {(whatsapp || phone) && live && (
        <p class="soft">দরকার হলে {whatsapp && <a href={`https://wa.me/${whatsapp.replace(/\D/g, '').replace(/^0/, '880')}?text=${encodeURIComponent('বুকিং কোড ' + b.code)}`} target="_blank" rel="noopener">হোয়াটসঅ্যাপ করুন</a>}{whatsapp && phone && ' বা '}{phone && <a href={'tel:' + phone}>কল করুন</a>}।</p>
      )}
      {b.status === 'confirmed' && b.ended && !b.reviewed && (
        <form class="panel stack" onSubmit={(e) => { e.preventDefault(); act('review', { rating: stars, body: words }); }}>
          <h2 class="h">খেলা কেমন হলো?</h2>
          <div class="stars" role="group" aria-label="রেটিং">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={bn(n) + ' তারা'} aria-pressed={stars === n} class={n <= stars ? 'on' : ''} onClick={() => setStars(n)}>★</button>)}</div>
          <label class="field"><span>আপনার মতামত</span><textarea rows={3} maxLength={500} value={words} onInput={(e) => setWords(e.currentTarget.value)} /></label>
          {msg && <p class="err" role="alert">{msg}</p>}
          <button class="btn" disabled={!!busy}>মতামত দিন</button>
        </form>
      )}
      {b.reviewed && <p role="status">মতামতের জন্য ধন্যবাদ।</p>}
      {live && !b.started && (sure ? (
        <div class="panel stack">
          <p><b>বুকিং বাতিল করবেন?</b> {b.status === 'held' ? 'স্লটটি সঙ্গে সঙ্গে ছেড়ে দেওয়া হবে।' : b.refundable ? 'আপনার টাকা ফেরত দেওয়া হবে।' : `খেলার ${bn(cancelHours)} ঘণ্টার কম বাকি, তাই অ্যাডভান্স ফেরত পাবেন না।`}</p>
          <div class="two"><button class="btn bad" disabled={!!busy} onClick={() => act('cancel')}>হ্যাঁ, বাতিল করুন</button><button class="btn plain" onClick={() => setSure(false)}>না, থাক</button></div>
        </div>
      ) : <button class="back" onClick={() => setSure(true)}>বুকিং বাতিল করুন</button>)}
    </div>
  );
}
