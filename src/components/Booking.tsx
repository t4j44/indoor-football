import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ApiError, api, poll } from '../lib/client';
import { priceOf, type Settings } from '../lib/settings';
import { BANDS, bandOf, bn, cleanPhone, dayLabel, dayNum, hourRange, hoursLabel, lateNote, relDay, taka } from '../lib/time';

type Day = { day: string; state: string };
export interface Props { days: Day[]; day: string; hours: number[]; s: Pick<Settings, 'weekday' | 'weekend' | 'advance' | 'maxSlots' | 'holdMinutes' | 'cancelHours'> }
const WORD: Record<string, string> = { h: 'কেউ পেমেন্ট করছেন', b: 'বুকড', p: 'সময় শেষ' };

export default function Booking({ days: first, day: d0, hours: h0, s }: Props) {
  const [days, setDays] = useState(first);
  const [day, setDay] = useState(d0);
  const [hours, setHours] = useState(h0);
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
    refresh();
    // Arriving from the home page with a slot chosen: bring the day and the slot into view.
    const strip = document.querySelector<HTMLElement>('.book .days'), chip = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (strip && chip) strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - 18;
    if (h0.length) document.querySelector(`[data-hour="${h0[0]}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
    return poll(refresh, 12000);
  }, []);

  const cur = days.find((x) => x.day === day) ?? days[0];
  const at = (h: number) => cur.state[h - 6];
  // Someone else took a chosen slot while this customer was deciding: say so at once.
  useEffect(() => {
    if (busy) return;
    const lost = hours.filter((h) => at(h) !== 'f');
    if (lost.length) {
      setHours(hours.filter((h) => !lost.includes(h))); setCut(null);
      setMsg(`${hoursLabel(lost)} এইমাত্র অন্য কেউ নিয়েছে।`);
      if (lost.length === hours.length) setStep(1);
    }
  }, [days]);

  const subtotal = useMemo(() => hours.reduce((n, h) => n + priceOf(s, day, h), 0), [hours, day]);
  const total = subtotal - (cut?.discount ?? 0);
  const payNow = plan === 'full' ? total : Math.min(total, s.advance);

  const toggle = (h: number) => {
    setMsg(''); setCut(null); setCouponMsg(''); request.current = '';
    if (hours.includes(h)) return setHours(hours.filter((x) => x !== h));
    if (hours.length >= s.maxSlots) return setMsg(`একবারে সর্বোচ্চ ${bn(s.maxSlots)}টি স্লট নেওয়া যায়।`);
    setHours([...hours, h].sort((a, b) => a - b));
  };
  const go = (n: 1 | 2) => { setStep(n); setMsg(''); setTimeout(() => { top.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); }); };
  const applyCoupon = async () => {
    setCouponMsg(''); setCut(null); request.current = '';
    if (!code.trim()) return;
    try { const r = await api('/api/coupon', { code, day, hours }); setCut(r); } catch (e) { setCouponMsg((e as Error).message); }
  };
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) { setMsg('আপনার নাম লিখুন।'); document.getElementById('name')?.focus(); return; }
    if (!cleanPhone(phone)) { setMsg('সঠিক মোবাইল নম্বর দিন, যেমন ০১৭XXXXXXXX।'); document.getElementById('phone')?.focus(); return; }
    setBusy(true); setMsg('');
    // The same id on a retry, so a dropped connection can never create two bookings.
    request.current ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    try {
      try { localStorage.setItem('mda', JSON.stringify({ name, phone })); } catch {}
      const r = await api('/api/hold', { requestId: request.current, day, hours, name, phone, plan, coupon: cut?.code, expected: total });
      location.href = r.url;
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
  const summary = hours.length ? hoursLabel(hours) : 'কোনো স্লট বাছা হয়নি';
  return (
    <div class="book">
      {step === 1 ? (
        <>
          <h1 ref={top} tabIndex={-1}>কখন খেলবেন?</h1>
          <div class="days" role="group" aria-label="খেলার দিন">
            {days.map((x) => {
              const n = x.state.split('f').length - 1;
              return (
                <button key={x.day} type="button" class={'day' + (n ? '' : ' full')} aria-pressed={x.day === day}
                  onClick={() => { if (x.day !== day) { setDay(x.day); setHours([]); setMsg(''); setCut(null); request.current = ''; } }}>
                  <span>{relDay(x.day)}</span><b>{dayNum(x.day)}</b><small>{n ? bn(n) + ' ফাঁকা' : 'সব বুকড'}</small>
                </button>
              );
            })}
          </div>
          <nav class="jump" aria-label="সময়ে যান">{shown.map((b) => <a key={b.id} href={'#' + b.id}>{b.short}</a>)}</nav>
          <p class="when">{dayLabel(day)}</p>
          {msg && <p class="err" role="alert">{msg}</p>}
          {!/[fhb]/.test(cur.state) && <p class="soft">আজকের সব সময় পেরিয়ে গেছে। পরের দিন দেখুন।</p>}
          {shown.map((b) => {
            const list = open(b.id);
            return (
              <section key={b.id} id={b.id} class="part" aria-label={b.name}>
                <h2>{b.name}{b.id === 'late' && <small> {lateNote(day, [24]).replace('রাত ১২টার পরের সময়টি ', '')}</small>}</h2>
                <div class="slots">
                  {list.map((h) => {
                    const st = at(h), free = st === 'f';
                    return (
                      <button key={h} type="button" class={'slot ' + st} disabled={!free} aria-pressed={hours.includes(h)} data-hour={h} onClick={() => toggle(h)}>
                        <b>{hourRange(h)}</b><span>{free ? taka(priceOf(s, day, h)) : WORD[st]}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </>
      ) : (
        <form id="details" onSubmit={submit} class="stack" noValidate>
          <div>
            <button type="button" class="back" onClick={() => go(1)}>← সময় বদলান</button>
            <h1 ref={top} tabIndex={-1}>কার নামে বুকিং?</h1>
          </div>
          <div class="panel recap">
            <b>{dayLabel(day)}</b><span>{summary}</span>
            {lateNote(day, hours) && <small class="soft">{lateNote(day, hours)}</small>}
          </div>
          <label class="field"><span>আপনার নাম</span><input id="name" autoComplete="name" maxLength={60} value={name} onInput={(e) => { setName(e.currentTarget.value); request.current = ''; }} /></label>
          <label class="field"><span>মোবাইল নম্বর</span><input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="০১XXXXXXXXX" value={phone} onInput={(e) => { setPhone(e.currentTarget.value); request.current = ''; }} /></label>
          <fieldset>
            <legend>এখন কত দেবেন?</legend>
            <div class="pick">
              {total > s.advance && <label><input type="radio" name="plan" checked={plan === 'advance'} onChange={() => { setPlan('advance'); request.current = ''; }} /><span><b>অ্যাডভান্স {taka(s.advance)}</b><span class="soft">বাকি {taka(total - s.advance)} মাঠে এসে</span></span></label>}
              <label><input type="radio" name="plan" checked={plan === 'full' || total <= s.advance} onChange={() => { setPlan('full'); request.current = ''; }} /><span><b>পুরো {taka(total)}</b><span class="soft">মাঠে আর কিছু দিতে হবে না</span></span></label>
            </div>
          </fieldset>
          <div class="field">
            <label for="coupon"><b>ডিসকাউন্ট কোড</b> <span class="soft">(থাকলে)</span></label>
            <div class="row"><input id="coupon" value={code} autoCapitalize="characters" autoComplete="off" onInput={(e) => { setCode(e.currentTarget.value); setCut(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} /><button type="button" class="btn plain sm" onClick={applyCoupon}>যোগ করুন</button></div>
            {couponMsg && <p class="err" role="alert">{couponMsg}</p>}
            {cut && cut.discount > 0 && <p role="status"><b>{taka(cut.discount)} ছাড় পেয়েছেন।</b></p>}
          </div>
          <p class="soft small">এগিয়ে গেলে আপনি <a href="/policy" target="_blank">শর্তাবলী ও রিফান্ড নীতি</a> মেনে নিচ্ছেন। খেলা শুরুর {bn(s.cancelHours)} ঘণ্টা আগে পর্যন্ত বাতিল করলে টাকা ফেরত।</p>
          {msg && <p class="err" role="alert">{msg}</p>}
        </form>
      )}
      <div class="bar">
        <div aria-live="polite"><small>{summary}</small><b class="num">{step === 1 ? taka(subtotal) : `এখন দেবেন ${taka(payNow)}`}</b></div>
        {step === 1
          ? <button type="button" class="btn" disabled={!hours.length} onClick={() => go(2)}>এগিয়ে যান</button>
          : <button type="submit" form="details" class="btn" disabled={busy || !hours.length}>{busy ? 'স্লট রাখা হচ্ছে…' : 'স্লট ধরে রাখুন'}</button>}
      </div>
    </div>
  );
}
