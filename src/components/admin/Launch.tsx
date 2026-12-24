import { useEffect, useState } from 'preact/hooks';
import { Field, api, t, type Act } from './ui';

/** What still stands between this site and real customers. Disappears from sight once everything is done. */
export function Launch({ go, say, seen }: { go: (tab: 'site' | 'settings') => void; say: (t: string) => void; seen: unknown }) {
  const [c, setC] = useState<any>(null);
  useEffect(() => { api('/api/admin/launch').then(setC).catch(() => {}); }, [seen]);
  if (!c) return null;
  const site = <button class="btn plain sm" onClick={() => go('site')}>{t('যোগ করুন', 'Add')}</button>;
  const rows: [boolean, string, preact.ComponentChildren?][] = [
    [c.prices, t('দাম ও নিয়ম দেখে সেভ করা', 'Prices and rules checked and saved')],
    [c.wallet, t('বিকাশ, নগদ বা অনলাইন পেমেন্ট', 'bKash, Nagad or online payment')],
    [c.phone, t('ফোন নম্বর', 'Phone number')],
    [c.address, t('ঠিকানা', 'Address'), site],
    [c.photos, t('মাঠের ছবি', 'Photos of the arena'), site],
    [c.alerts, t('টেলিগ্রামে বুকিংয়ের খবর', 'Booking alerts on Telegram')],
    [c.https, t('সাইটের আসল ঠিকানা (https)', 'The site’s real https address')],
  ];
  const left = rows.filter(([ok]) => !ok).length;
  return (
    <details class="panel launch" open={left > 0}>
      <summary><h2>{left ? t('চালুর আগে যা বাকি', 'Before you open') : t('সব ঠিক আছে', 'Everything is set')}</h2></summary>
      {c.sandbox && <p class="err" role="alert">{t('অনলাইন পেমেন্ট পরীক্ষামূলক অবস্থায় আছে। এভাবে চালু থাকলে নকল পেমেন্টেও বুকিং নিশ্চিত হবে।', 'Online payment is in test mode. While it is, fake payments confirm real bookings.')}</p>}
      <ul>{rows.map(([ok, name, fix]) => <li key={name} class={ok ? 'ok' : ''}><i aria-hidden="true" /><span>{name}<span class="sr">: {ok ? t('হয়েছে', 'done') : t('বাকি', 'to do')}</span></span>{!ok && fix}</li>)}</ul>
      {c.alerts && <button class="btn plain sm" onClick={() => api('/api/admin/testAlert', {}).then(() => say(t('বার্তা পাঠানো হয়েছে, টেলিগ্রাম দেখুন', 'Sent, check Telegram')), (e) => say(e.message))}>{t('পরীক্ষামূলক বার্তা পাঠান', 'Send a test alert')}</button>}
    </details>
  );
}

export function Password({ act }: { act: Act }) {
  const [msg, setMsg] = useState('');
  return (
    <form class="panel stack" style={{ marginTop: 18 }} onSubmit={async (e) => {
      e.preventDefault(); setMsg('');
      const form = e.currentTarget, d = Object.fromEntries(new FormData(form)) as Record<string, string>;
      if (d.next !== d.again) return setMsg(t('নতুন পাসওয়ার্ড দুটি মেলেনি।', 'The two new passwords do not match.'));
      if (await act('password', { old: d.old, next: d.next }, t('পাসওয়ার্ড বদলেছে। অন্য সব ফোন লগআউট হয়ে গেছে।', 'Password changed. Every other device is logged out.'))) form.reset();
    }}>
      <h2>{t('পাসওয়ার্ড বদলান', 'Change password')}</h2>
      <Field label={t('বর্তমান পাসওয়ার্ড', 'Current password')} name="old" type="password" autoComplete="current-password" required />
      <Field label={t('নতুন পাসওয়ার্ড', 'New password')} name="next" type="password" autoComplete="new-password" minLength={10} required hint={t('অন্তত ১০ অক্ষর। কেউ কাজ ছাড়লে বদলে দিন।', 'At least 10 characters. Change it when someone leaves.')} />
      <Field label={t('নতুন পাসওয়ার্ড আবার', 'New password again')} name="again" type="password" autoComplete="new-password" required />
      {msg && <p class="err" role="alert">{msg}</p>}
      <button class="btn plain">{t('পাসওয়ার্ড বদলান', 'Change password')}</button>
    </form>
  );
}
