import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ApiError, api, poll } from '../lib/client';
import { priceOf, type Settings } from '../lib/settings';
import { BANDS, bandOf, cleanPhone, fmt, tr, type Lang } from '../lib/time';
import { Board, Legend, word } from './Board';

type Day = { day: string; state: string };
export interface Props { lang: Lang; days: Day[]; day: string; s: Pick<Settings, 'weekday' | 'weekend' | 'advance' | 'maxSlots' | 'holdMinutes' | 'cancelHours'> }

export default function Booking({ lang, days: first, day: d0, s }: Props) {
  const { num, taka, dayLabel, dayNum, hourRange, hoursLabel, lateNote, relDay } = fmt(lang), t = tr(lang), home = lang === 'en' ? '/en' : '';
  const [days, setDays] = useState(first);
  const [want, setDay] = useState(d0);
  const [hours, setHours] = useState<number[]>([]);
  const [view, setView] = useState<'day' | 'all'>('day');
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [plan, setPlan] = useState<'advance' | 'full'>('advance');
  const [code, setCode] = useState('');
  const [cut, setCut] = useState<{ code: string; discount: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef('');
  const top = useRef<HTMLHeadingElement>(null);

  const refresh = () => api('/api/slots').then((r) => setDays(r.days)).catch(() => {});
  useEffect(() => {
    try { const c = JSON.parse(localStorage.getItem('mda') || '{}'); setName(c.name || ''); setPhone(c.phone || ''); } catch {}
    // Arriving from the home page with a slot chosen. It sits after the # so every visitor shares one cached page.
    const q = new URLSearchParams(location.hash.slice(1)), h = Number(q.get('h')), d = first.find((x) => x.day === q.get('day'));
    if (d) {
      setDay(d.day);
      const pick = 'fhb'.includes(d.state[h - 6] || 'x');
      if (pick) setHours([h]);
      setTimeout(() => {
        const strip = document.querySelector<HTMLElement>('.book .days'), chip = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
        if (strip && chip) strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - 18;
        if (pick) document.querySelector(`[data-hour="${h}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
    }
    refresh();
    return poll(refresh, 12000);
  }, []);

  const cur = days.find((x) => x.day === want) ?? days[0], day = cur.day;
  const at = (h: number) => cur.state[h - 6];
  // Someone else took a chosen slot while this customer was deciding: say so at once.
  useEffect(() => {
    if (busy) return;
    const lost = hours.filter((h) => at(h) !== 'f');
    if (lost.length) {
      setHours(hours.filter((h) => !lost.includes(h))); setCut(null);
      setMsg(t(`${hoursLabel(lost)} আর ফাঁকা নেই। অন্য সময় বাছুন।`, `${hoursLabel(lost)} is no longer open. Please pick another time.`));
      if (lost.length === hours.length) setStep(1);
    }
  }, [days]);

  const subtotal = useMemo(() => hours.reduce((n, h) => n + priceOf(s, day, h), 0), [hours, day]);
  const total = subtotal - (cut?.discount ?? 0);
  const payNow = plan === 'full' ? total : Math.min(total, s.advance);

  const changeDay = (d: string) => { setDay(d); setHours([]); setMsg(''); setCut(null); request.current = ''; };
  const toggle = (h: number, d = day) => {
    if (d !== day) { changeDay(d); setHours([h]); return; }
    setMsg(''); setCut(null); setCouponMsg(''); request.current = '';
    if (hours.includes(h)) return setHours(hours.filter((x) => x !== h));
    if (hours.length >= s.maxSlots) return setMsg(t(`একবারে সর্বোচ্চ ${num(s.maxSlots)}টি স্লট নেওয়া যায়।`, `You can book up to ${s.maxSlots} slots at once.`));
    setHours([...hours, h].sort((a, b) => a - b));
  };
  const go = (n: 1 | 2) => { setStep(n); setMsg(''); setTimeout(() => { top.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); }); };
  const applyCoupon = async () => {
    setCouponMsg(''); setCut(null); request.current = '';
    if (!code.trim()) return;
    try { const r = await api('/api/coupon', { code, day, hours }, lang); setCut(r); } catch (e) { setCouponMsg((e as Error).message); }
  };
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) { setMsg(t('আপনার নাম লিখুন।', 'Enter your name.')); document.getElementById('name')?.focus(); return; }
    if (!cleanPhone(phone)) { setMsg(t('সঠিক মোবাইল নম্বর দিন, যেমন ০১৭XXXXXXXX।', 'Enter a valid mobile number, like 017XXXXXXXX.')); document.getElementById('phone')?.focus(); return; }
    setBusy(true); setMsg('');
    // The same id on a retry, so a dropped connection can never create two bookings.
    request.current ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    try {
      try { localStorage.setItem('mda', JSON.stringify({ name, phone })); } catch {}
      const r = await api('/api/hold', { requestId: request.current, day, hours, name, phone, plan, coupon: cut?.code, expected: total }, lang);
      location.href = home + r.url;
    } catch (err) {
      const x = err as ApiError;
      setMsg(x.message); setBusy(false);
      if (x.code !== 'offline') request.current = '';
      if (x.code === 'slot_taken' || x.code === 'slot_past') { setHours(hours.filter((h) => !x.data.hours?.includes(h))); setCut(null); setStep(1); refresh(); }
      if (x.code === 'price_changed') setTimeout(() => location.reload(), 2500);
    }
  };

  const open = (id: string) => Array.from({ length: 24 }, (_, i) => i + 6).filter((h) => bandOf(h) === id && !'xp'.includes(at(h)));
  const shown = BANDS.filter((b) => open(b.id).length);
  const summary = hours.length ? hoursLabel(hours) : t('কোনো স্লট বাছা হয়নি', 'No slot chosen yet');
  return (
    <div class="book">
      {step === 1 ? (
        <>
          <h1 ref={top} tabIndex={-1}>{t('কখন খেলবেন?', 'When do you want to play?')}</h1>
          <Legend lang={lang} show="fsbh" />
          <div class="view" role="group" aria-label={t('কীভাবে দেখবেন', 'View')}>
            <button type="button" aria-pressed={view === 'day'} onClick={() => setView('day')}>{t('এক দিন', 'One day')}</button>
            <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>{t('সব দিন একসঙ্গে', 'All days')}</button>
          </div>
          {view === 'all' && <>{msg && <p class="err" role="alert">{msg}</p>}<Board lang={lang} days={days} day={day} picked={hours} onPick={(d, h) => toggle(h, d)} /></>}
          {view === 'day' && <>
          <div class="days" role="group" aria-label={t('খেলার দিন', 'Day')}>
            {days.map((x) => {
              const n = x.state.split('f').length - 1;
              return (
                <button key={x.day} type="button" class={'day' + (n ? '' : ' full')} aria-pressed={x.day === day}
                  onClick={() => x.day !== day && changeDay(x.day)}>
                  <span>{relDay(x.day)}</span><b>{dayNum(x.day)}</b><small>{n ? t(num(n) + ' ফাঁকা', n + ' open') : t('সব বুকড', 'Full')}</small>
                </button>
              );
            })}
          </div>
          <nav class="jump" aria-label={t('সময়ে যান', 'Jump to')}>{shown.map((b) => <a key={b.id} href={'#' + b.id}>{b.short[lang]}</a>)}</nav>
          <p class="when">{dayLabel(day)}</p>
          {msg && <p class="err" role="alert">{msg}</p>}
          {!/[fhb]/.test(cur.state) && <p class="soft">{t('এই দিনের সব সময় পেরিয়ে গেছে। পরের দিন দেখুন।', 'No times left on this day. Try the next one.')}</p>}
          {shown.map((b) => {
            const list = open(b.id);
            return (
              <section key={b.id} id={b.id} class="part" aria-label={b.name[lang]}>
                <h2>{b.name[lang]}{b.id === 'late' && <small>{lateNote(day, [24])}</small>}</h2>
                <div class="slots">
                  {list.map((h) => {
                    const st = at(h), free = st === 'f';
                    return (
                      <button key={h} type="button" class={'slot ' + st} disabled={!free} aria-pressed={hours.includes(h)} data-hour={h} onClick={() => toggle(h)}>
                        <b>{hourRange(h)}</b><span>{free ? taka(priceOf(s, day, h)) : word(lang, st)}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          </>}
        </>
      ) : (
        <form id="details" onSubmit={submit} class="stack" noValidate>
          <div>
            <button type="button" class="back" onClick={() => go(1)}>← {t('সময় বদলান', 'Change time')}</button>
            <h1 ref={top} tabIndex={-1}>{t('কার নামে বুকিং?', 'Who is it for?')}</h1>
          </div>
          <div class="panel recap">
            <b>{dayLabel(day)}</b><span>{summary}</span>
            {lateNote(day, hours) && <small class="soft">{lateNote(day, hours)}</small>}
          </div>
          <label class="field"><span>{t('আপনার নাম', 'Your name')}</span><input id="name" autoComplete="name" maxLength={60} value={name} onInput={(e) => { setName(e.currentTarget.value); request.current = ''; }} /></label>
          <label class="field"><span>{t('মোবাইল নম্বর', 'Mobile number')}</span><input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder={t('০১XXXXXXXXX', '01XXXXXXXXX')} value={phone} onInput={(e) => { setPhone(e.currentTarget.value); request.current = ''; }} /></label>
          <fieldset>
            <legend>{t('এখন কত দেবেন?', 'How much will you pay now?')}</legend>
            <div class="pick">
              {total > s.advance && <label><input type="radio" name="plan" checked={plan === 'advance'} onChange={() => { setPlan('advance'); request.current = ''; }} /><span><b>{t('অ্যাডভান্স', 'Advance')} {taka(s.advance)}</b><span class="soft">{t(`বাকি ${taka(total - s.advance)} মাঠে এসে`, `The other ${taka(total - s.advance)} at the arena`)}</span></span></label>}
              <label><input type="radio" name="plan" checked={plan === 'full' || total <= s.advance} onChange={() => { setPlan('full'); request.current = ''; }} /><span><b>{t('পুরো', 'All of it,')} {taka(total)}</b><span class="soft">{t('মাঠে আর কিছু দিতে হবে না', 'Nothing left to pay at the arena')}</span></span></label>
            </div>
          </fieldset>
          <div class="field">
            <label for="coupon"><b>{t('ডিসকাউন্ট কোড', 'Discount code')}</b> <span class="soft">{t('(থাকলে)', '(if you have one)')}</span></label>
            <div class="row"><input id="coupon" value={code} autoCapitalize="characters" autoComplete="off" onInput={(e) => { setCode(e.currentTarget.value); setCut(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} /><button type="button" class="btn plain sm" onClick={applyCoupon}>{t('যোগ করুন', 'Apply')}</button></div>
            {couponMsg && <p class="err" role="alert">{couponMsg}</p>}
            {cut && cut.discount > 0 && <p role="status"><b>{t(`${taka(cut.discount)} ছাড় পেয়েছেন।`, `You saved ${taka(cut.discount)}.`)}</b></p>}
          </div>
          <p class="soft small">{t('এগিয়ে গেলে আপনি ', 'By continuing you accept the ')}<a href={home + '/policy'} target="_blank">{t('শর্তাবলী ও রিফান্ড নীতি', 'terms and refund policy')}</a>{t(` মেনে নিচ্ছেন। খেলা শুরুর ${num(s.cancelHours)} ঘণ্টা আগে পর্যন্ত বাতিল করলে টাকা ফেরত।`, `. Cancel up to ${s.cancelHours} hours before kick-off for a refund.`)}</p>
          {msg && <p class="err" role="alert">{msg}</p>}
        </form>
      )}
      <div class="bar">
        <div aria-live="polite"><small>{summary}</small><b class="num">{step === 1 ? taka(subtotal) : t(`এখন দেবেন ${taka(payNow)}`, `Pay now ${taka(payNow)}`)}</b></div>
        {step === 1
          ? <button type="button" class="btn" disabled={!hours.length} onClick={() => go(2)}>{t('এগিয়ে যান', 'Continue')}</button>
          : <button type="submit" form="details" class="btn" disabled={busy || !hours.length}>{busy ? t('স্লট রাখা হচ্ছে…', 'Holding…') : t('স্লট ধরে রাখুন', 'Hold my slot')}</button>}
      </div>
    </div>
  );
}
