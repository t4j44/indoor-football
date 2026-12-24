import { useEffect, useState } from 'preact/hooks';
import { api, poll } from '../lib/client';
import type { PublicBooking } from '../lib/engine';
import { fmt, slotEnd, slotStart, toAscii, tr, type Lang } from '../lib/time';

interface Props { lang: Lang; token: string; first: PublicBooking; ways: { bkash: string; nagad: string; gateway: boolean }; whatsapp: string; phone: string; address: string; cancelHours: number }

export default function Ticket({ lang, token, first, ways, whatsapp, phone, address, cancelHours }: Props) {
  const { num, taka, dayLabel, hoursLabel, lateNote } = fmt(lang), t = tr(lang), home = lang === 'en' ? '/en' : '';
  const NAMES = { bkash: t('বিকাশ', 'bKash'), nagad: t('নগদ', 'Nagad') }, ARENA = t('মায়ের দোয়া এরিনা', 'Mayer Dua Arena');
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
  useEffect(() => {
    setEnd(Date.now() + first.msLeft);
    // Back from the bank without a confirmation: ask the gateway once, quietly.
    if (first.unsettled) api('/api/b/' + token, { action: 'recheck' }, lang).then(take).catch(() => {});
    return poll(refresh, 8000);
  }, []);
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
      const r = await api('/api/b/' + token, { action, lang, ...data }, lang);
      if (r.url) { location.href = r.url; return; }
      take(r); setSure(false);
    } catch (e) { setMsg((e as Error).message); refresh(); }
    setBusy('');
  };
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote(t('কপি হয়নি। চেপে ধরে কপি করুন।', 'Copy failed. Press and hold to copy.')); }
    setTimeout(() => setNote(''), 2500);
  };
  const share = async () => {
    const text = `${t('খেলা আছে!', 'Game on!')} ${ARENA}\n${dayLabel(b.day)}\n${hoursLabel(b.hours)}${address ? '\n' + address : ''}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch {} } else copy(text, t('কপি হয়েছে', 'Copied'));
  };
  const calendar = () => {
    const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
    const runs = b.hours.filter((h) => !b.hours.includes(h - 1)).map((h) => { let e = h; while (b.hours.includes(e + 1)) e++; return [slotStart(b.day, h), slotEnd(b.day, e)]; });
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mayer Dua Arena//BN', ...runs.flatMap(([s, e], i) => ['BEGIN:VEVENT', `UID:${b.code}-${i}@mayerdua`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`, `SUMMARY:${t('ফুটবল', 'Football')}, ${ARENA}`, `DESCRIPTION:${b.code}`, ...(address ? ['LOCATION:' + address.replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ')] : []), 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + t('খেলা ১ ঘণ্টা পরে', 'Kick-off in 1 hour'), 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = b.code + '.ics'; a.click();
  };

  const mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
  const live = b.status === 'held' || b.status === 'review' || b.status === 'confirmed';
  const head = {
    held: t('স্লট আপনার জন্য রাখা আছে', 'Your slot is on hold'), review: t('পেমেন্ট মিলিয়ে দেখছি', 'Checking your payment'), confirmed: t('বুকিং নিশ্চিত, মাঠে দেখা হবে!', 'You’re booked. See you there!'),
    expired: t('সময় শেষ হয়ে গেছে', 'Time ran out'), cancelled: t('বুকিং বাতিল হয়েছে', 'Booking cancelled'),
  }[b.status];
  const lead = {
    held: t('সময় শেষ হওয়ার আগে টাকা পাঠিয়ে TrxID দিন।', 'Send the money and enter the TrxID before the time runs out.'),
    review: t('TrxID পেয়েছি, স্লটটি আপনারই থাকছে। নিশ্চিত হলে এই পেজেই টিকিট দেখাবে।', 'We have your TrxID and the slot stays yours. Your ticket will appear here once we confirm.'),
    confirmed: b.total > b.paid ? t(`মাঠে এসে বাকি ${taka(b.total - b.paid)} দেবেন।`, `Pay the remaining ${taka(b.total - b.paid)} at the arena.`) : t('পুরো টাকা পরিশোধ হয়েছে।', 'Paid in full.'),
    expired: t('টাকা না পাঠিয়ে থাকলে আবার স্লট বাছুন। পাঠিয়ে থাকলে নিচে TrxID দিন, স্লট ফাঁকা থাকলে সেটাই পাবেন, না হলে টাকা ফেরত।', 'If you haven’t paid, choose a slot again. If you have, enter the TrxID below: you get the slot if it’s still open, or your money back.'),
    cancelled: b.payment?.status === 'refund_due' ? t('আপনার টাকা ফেরত দেওয়া হবে।', 'Your money will be refunded.') : b.payment?.status === 'refunded' ? t('আপনার টাকা ফেরত দেওয়া হয়েছে।', 'Your money has been refunded.')
      : b.reason === 'payment_not_found' ? t('দেওয়া TrxID-তে কোনো পেমেন্ট পাইনি। টাকা পাঠিয়ে থাকলে আমাদের জানান।', 'We found no payment for that TrxID. If you did pay, please contact us.') : t('স্লটটি এখন অন্যদের জন্য খোলা।', 'The slot is open to others again.'),
  }[b.status];
  const late = lateNote(b.day, b.hours);

  return (
    <div class="tick">
      <div aria-live="polite">
        <h1>{head}</h1>
        <p class="soft">{b.reason === 'late_payment' ? t('পেমেন্ট আসার আগেই স্লটটি অন্য কেউ নিয়েছেন। আপনার টাকা ফেরত দেওয়া হবে।', 'Someone took the slot before your payment arrived. Your money will be refunded.') : lead}</p>
      </div>
      {b.status === 'held' && <p class={'clock num' + (left < 120000 ? ' hot' : '')} role="timer">{num(mm)}:{num(String(ss).padStart(2, '0'))}</p>}

      <article class={'stub ' + b.status}>
        <div class="band" aria-hidden="true" />
        <div class="in">
          <p class="d">{dayLabel(b.day)}</p>
          <p class="t">{hoursLabel(b.hours)}</p>
          {late && <p class="soft small">{late}</p>}
          <dl class="num">
            <div><dt>{t('নাম', 'Name')}</dt><dd>{b.name}</dd></div>
            <div><dt>{t('বুকিং কোড', 'Booking code')}</dt><dd class="code">{b.code}</dd></div>
            {b.discount > 0 && <div><dt>{t('ছাড়', 'Discount')}</dt><dd>{taka(b.discount)}</dd></div>}
            <div><dt>{t('মোট', 'Total')}</dt><dd>{taka(b.total)}</dd></div>
            <div><dt>{t('পরিশোধ', 'Paid')}</dt><dd>{taka(b.paid)}{b.status === 'review' && t(' (যাচাই চলছে)', ' (checking)')}</dd></div>
          </dl>
        </div>
      </article>
      {note && <p role="status" class="toast">{note}</p>}

      {(b.status === 'held' || b.status === 'expired') && (
        <section class="stack">
          {b.status === 'held' && ways.gateway && <button class="btn wide" disabled={!!busy} onClick={() => act('gateway')}>{busy === 'gateway' ? t('পেমেন্ট পেজ খুলছে…', 'Opening payment…') : t(`${taka(b.payNow)} অনলাইনে দিন`, `Pay ${taka(b.payNow)} online`)}</button>}
          {manual.length > 0 && (
            <form class="panel stack" onSubmit={(e) => { e.preventDefault(); act('trx', { method, trx: toAscii(trx) }); }}>
              {ways.gateway && <h2 class="h">{t('অথবা নিজে টাকা পাঠান', 'Or send the money yourself')}</h2>}
              {manual.length > 1 && <fieldset><legend class="sr">{t('পেমেন্ট মাধ্যম', 'Payment method')}</legend><div class="two">{manual.map((m) => <label key={m}><input type="radio" name="m" checked={method === m} onChange={() => setMethod(m)} /><b>{NAMES[m]}</b></label>)}</div></fieldset>}
              {b.status === 'held' && (
                <ol class="steps">
                  <li>{t(`${NAMES[method]} অ্যাপে `, 'Open ')}<b>Send Money</b>{t(' খুলুন।', ` in the ${NAMES[method]} app.`)}
                    <span class="cp"><b class="num">{ways[method]}</b><button type="button" class="btn plain sm" onClick={() => copy(ways[method], t('নম্বর কপি হয়েছে', 'Number copied'))}>{t('কপি', 'Copy')}</button></span></li>
                  <li>{t('ঠিক ', 'Send exactly ')}<b class="num">{taka(b.payNow)}</b>{t(' পাঠান।', '.')}</li>
                  <li>{t('SMS থেকে TrxID এখানে লিখুন।', 'Enter the TrxID from the SMS here.')}</li>
                </ol>
              )}
              <label class="field"><span>TrxID</span><input value={trx} onInput={(e) => setTrx(e.currentTarget.value)} autoCapitalize="characters" autoComplete="off" spellcheck={false} maxLength={14} placeholder={t('যেমন BKA7H2K9QX', 'e.g. BKA7H2K9QX')} /></label>
              {msg && <p class="err" role="alert">{msg}</p>}
              <button class="btn wide" disabled={!!busy || trx.trim().length < 8}>{busy === 'trx' ? t('জমা হচ্ছে…', 'Submitting…') : t('TrxID জমা দিন', 'Submit TrxID')}</button>
            </form>
          )}
          {b.unsettled && <button class="btn plain wide" disabled={!!busy} onClick={async () => { await act('recheck'); setNote(t('ব্যাংকের সঙ্গে মিলিয়ে দেখা হয়েছে', 'Checked with the bank')); setTimeout(() => setNote(''), 3000); }}>{busy === 'recheck' ? t('মিলিয়ে দেখছি…', 'Checking…') : t('অনলাইনে টাকা দিয়েছি, মিলিয়ে দেখুন', 'I paid online, check again')}</button>}
          {!manual.length && msg && <p class="err" role="alert">{msg}</p>}
          {b.status === 'expired' && <a class="btn plain wide" href={home + '/booking'}>{t('আবার স্লট বাছুন', 'Choose a slot again')}</a>}
        </section>
      )}
      {b.status === 'confirmed' && !b.ended && <div class="two"><button class="btn" onClick={share}>{t('দলকে পাঠান', 'Send to team')}</button><button class="btn plain" onClick={calendar}>{t('ক্যালেন্ডারে রাখুন', 'Add to calendar')}</button></div>}
      {b.status === 'cancelled' && <a class="btn wide" href={home + '/booking'}>{t('নতুন বুকিং করুন', 'Make a new booking')}</a>}
      {(whatsapp || phone) && live && (
        <p class="soft">{t('দরকার হলে ', 'Need help? ')}{whatsapp && <a href={`https://wa.me/${whatsapp.replace(/\D/g, '').replace(/^0/, '880')}?text=${encodeURIComponent(t('বুকিং কোড ', 'Booking code ') + b.code)}`} target="_blank" rel="noopener">{t('হোয়াটসঅ্যাপ করুন', 'WhatsApp us')}</a>}{whatsapp && phone && t(' বা ', ' or ')}{phone && <a href={'tel:' + phone}>{t('কল করুন', 'call')}</a>}{t('।', '.')}</p>
      )}
      {b.status === 'confirmed' && b.ended && !b.reviewed && (
        <form class="panel stack" onSubmit={(e) => { e.preventDefault(); act('review', { rating: stars, body: words }); }}>
          <h2 class="h">{t('খেলা কেমন হলো?', 'How was the game?')}</h2>
          <div class="stars" role="group" aria-label={t('রেটিং', 'Rating')}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={t(num(n) + ' তারা', n + ' stars')} aria-pressed={stars === n} class={n <= stars ? 'on' : ''} onClick={() => setStars(n)}>★</button>)}</div>
          <label class="field"><span>{t('আপনার মতামত', 'Your review')}</span><textarea rows={3} maxLength={500} value={words} onInput={(e) => setWords(e.currentTarget.value)} /></label>
          {msg && <p class="err" role="alert">{msg}</p>}
          <button class="btn" disabled={!!busy}>{t('মতামত দিন', 'Send review')}</button>
        </form>
      )}
      {b.reviewed && <p role="status">{t('মতামতের জন্য ধন্যবাদ।', 'Thanks for your review.')}</p>}
      {live && !b.started && (sure ? (
        <div class="panel stack">
          <p><b>{t('বুকিং বাতিল করবেন?', 'Cancel this booking?')}</b> {b.status === 'held' ? t('স্লটটি সঙ্গে সঙ্গে ছেড়ে দেওয়া হবে।', 'The slot is released right away.') : b.refundable ? t('আপনার টাকা ফেরত দেওয়া হবে।', 'Your money will be refunded.') : t(`খেলার ${num(cancelHours)} ঘণ্টার কম বাকি, তাই অ্যাডভান্স ফেরত পাবেন না।`, `Kick-off is less than ${cancelHours} hours away, so the advance is not refunded.`)}</p>
          <div class="two"><button class="btn bad" disabled={!!busy} onClick={() => act('cancel')}>{t('হ্যাঁ, বাতিল করুন', 'Yes, cancel')}</button><button class="btn plain" onClick={() => setSure(false)}>{t('না, থাক', 'No, keep it')}</button></div>
        </div>
      ) : <button class="back" onClick={() => setSure(true)}>{t('বুকিং বাতিল করুন', 'Cancel booking')}</button>)}
    </div>
  );
}
