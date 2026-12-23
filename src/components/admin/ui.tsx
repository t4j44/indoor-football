import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { api as call } from '../../lib/client';
import { fmt, tr, type Lang } from '../../lib/time';

// The panel only ever runs in the browser, so its language is settled once, on load.
export const lang: Lang = localStorage.getItem('mda-admin-lang') === 'en' ? 'en' : 'bn';
export const switchLang = () => { localStorage.setItem('mda-admin-lang', lang === 'en' ? 'bn' : 'en'); location.reload(); };
export const t = tr(lang), f = fmt(lang);
export const api = <T = any,>(url: string, body?: unknown) => call<T>(url, body, lang);
export type Act = (name: string, data: object, ok: string) => Promise<any>;

export const NAMES: Record<string, string> = { bkash: t('বিকাশ', 'bKash'), nagad: t('নগদ', 'Nagad'), gateway: t('অনলাইন', 'Online'), cash: t('ক্যাশ', 'Cash') };
export const STATUS: Record<string, string> = { held: t('পেমেন্ট করছেন', 'Paying now'), review: t('যাচাই বাকি', 'To verify'), confirmed: t('নিশ্চিত', 'Confirmed'), cancelled: t('বাতিল', 'Cancelled'), expired: t('সময় শেষ', 'Expired') };
export const WEEK = { weekday: t('রবি–বৃহস্পতি', 'Sun–Thu'), weekend: t('শুক্র–শনি', 'Fri–Sat') };

export const wa = (phone: string, text: string) => `https://wa.me/88${phone}?text=${encodeURIComponent(text)}`;
const B = fmt('bn');
/** Always Bangla: it goes to the customer, whatever language the staff use. */
export const confirmText = (b: any) => `মায়ের দোয়া এরিনা\nআপনার বুকিং নিশ্চিত।\n${B.dayLabel(b.day)}\n${B.hoursLabel(b.hours)}\nকোড ${b.code}${b.total > b.paid ? `\nমাঠে বাকি ${B.taka(b.total - b.paid)}` : ''}\n${location.origin}/b/${b.token}`;

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current!.close()} aria-label={title}>
      <div class="stack"><div class="row"><h2>{title}</h2><button class="x" aria-label={t('বন্ধ করুন', 'Close')} onClick={() => ref.current!.close()}>×</button></div>{children}</div>
    </dialog>
  );
}
export const Field = ({ label, hint, ...p }: { label: string; hint?: string } & JSX.IntrinsicElements['input']) => (
  <label class="field"><span>{label}</span><input {...p} />{hint && <small class="soft">{hint}</small>}</label>
);

const PATHS: Record<string, string> = {
  day: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4', review: 'M4 12l5 5L20 6', report: 'M5 20V11M12 20V4M19 20v-6', coupons: 'M4 7h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4zM14 7v10',
  site: 'M4 5h16v14H4zM4 9h16M10 9v10', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', bin: 'M5 7h14M10 4h4M7 7l1 13h8l1-13', plus: 'M12 5v14M5 12h14',
};
export const Icon = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>;
