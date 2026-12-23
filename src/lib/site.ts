// Everything the owner can change about the site itself: words, colours, sections, their order.
import type { Lang } from './time';

export interface T { bn: string; en: string }
export interface Section { id: string; on: boolean; title?: T; body?: T }
export interface Site { theme: string; headline: T; intro: T; notice: T; address: T; directions: T; mapUrl: string; sections: Section[]; faq: { q: T; a: T }[]; facilities: T[] }

/** Falls back to the other language, so a missing translation never leaves a gap. */
export const say = (l: Lang, t: T) => (l === 'en' ? t.en || t.bn : t.bn || t.en);
const t = (bn: string, en: string): T => ({ bn, en });

// Fixed sets rather than a free colour picker, so text stays readable whichever is chosen.
export const THEMES: { id: string; name: T; pitch: string; deep: string; plate: string; bg: string; line: string; soft: string }[] = [
  { id: 'turf', name: t('টার্ফ সবুজ', 'Turf green'), pitch: '#0a4a35', deep: '#052019', plate: '#075f78', bg: '#f1f7f3', line: '#cfe0d8', soft: '#46635a' },
  { id: 'river', name: t('নদী নীল', 'River blue'), pitch: '#0b4a75', deep: '#062135', plate: '#0a5f8c', bg: '#f0f6fa', line: '#cbdde8', soft: '#446073' },
  { id: 'rani', name: t('রানি গোলাপি', 'Rani pink'), pitch: '#7d1147', deep: '#2f0a1d', plate: '#0a5f74', bg: '#fbf3f7', line: '#ead2de', soft: '#73495d' },
  { id: 'night', name: t('রাতের বেগুনি', 'Night violet'), pitch: '#33307d', deep: '#121031', plate: '#4a2380', bg: '#f4f4fb', line: '#d6d5ea', soft: '#565478' },
  { id: 'brick', name: t('ইটের লাল', 'Brick red'), pitch: '#7f2c14', deep: '#2d1009', plate: '#095c70', bg: '#fbf4f1', line: '#ebd6cd', soft: '#74514a' },
];
export const themeOf = (id: string) => THEMES.find((x) => x.id === id) ?? THEMES[0];

export const BUILT_IN: Record<string, T> = {
  price: t('দাম', 'Prices'), how: t('তিন ধাপে বুকিং', 'How booking works'), facilities: t('সুবিধা', 'Facilities'), gallery: t('ছবি', 'Photos'),
  location: t('ঠিকানা', 'Location'), reviews: t('খেলোয়াড়দের মতামত', 'Reviews'), faq: t('জিজ্ঞাসা', 'Questions'),
};
export const DEFAULT_SITE: Site = {
  theme: 'turf',
  headline: t('আজ রাতে খেলা হোক', 'Game on tonight'),
  intro: t('ইনডোর টার্ফ, নিজের দল, নিজের সময়। ফাঁকা স্লট দেখে মোবাইল থেকেই বুক করুন।', 'Indoor turf, your team, your time. See what’s open and book from your phone.'),
  notice: t('', ''), address: t('', ''), directions: t('', ''), mapUrl: '',
  sections: Object.keys(BUILT_IN).map((id) => ({ id, on: true })),
  facilities: [],
  faq: [
    { q: t('স্লট বুক করতে কত সময় লাগে?', 'How long does booking take?'), a: t('এক মিনিটের মতো। দিন আর সময় বেছে নাম ও মোবাইল নম্বর দিন, তারপর অ্যাডভান্স পাঠান। কোনো অ্যাকাউন্ট খুলতে হয় না।', 'About a minute. Pick a day and time, enter your name and mobile number, then send the advance. No account needed.') },
    { q: t('পুরো টাকা কি আগে দিতে হবে?', 'Do I have to pay in full first?'), a: t('না। {advance} অ্যাডভান্স দিলেই হয়, বাকিটা মাঠে এসে দেবেন। চাইলে পুরো টাকা একসঙ্গেও দিতে পারেন।', 'No. An advance of {advance} is enough and you pay the rest at the arena. You can also pay it all at once.') },
    { q: t('টাকা দেওয়ার সময় অন্য কেউ স্লট নিয়ে নিলে?', 'What if someone takes my slot while I pay?'), a: t('নিতে পারবে না। নাম ও নম্বর দেওয়ার সঙ্গে সঙ্গে স্লটটি {hold} মিনিট শুধু আপনার জন্য রাখা থাকে।', 'They can’t. Once you enter your name and number the slot is yours alone for {hold} minutes.') },
    { q: t('রাত ১টার স্লট কোন তারিখে ধরব?', 'Which date is a 1 AM slot on?'), a: t('যে রাতে খেলতে আসছেন, সেই দিনটাই বাছুন। বৃহস্পতিবার রাত ১টা মানে বৃহস্পতিবার দিবাগত রাত। বুকিংয়ের সময় ক্যালেন্ডারের তারিখও লেখা থাকে।', 'Choose the night you are coming out. Thursday 1 AM means late on Thursday night. The calendar date is also shown when you book.') },
    { q: t('বুকিং বাতিল করলে টাকা ফেরত পাব?', 'Do I get my money back if I cancel?'), a: t('খেলা শুরুর অন্তত {cancel} ঘণ্টা আগে বাতিল করলে টাকা ফেরত পাবেন। আপনার বুকিং পেজ থেকেই বাতিল করা যায়।', 'Yes, if you cancel at least {cancel} hours before kick-off. You can cancel from your booking page.') },
  ],
};

const text = (x: any, max: number): T => ({ bn: String(x?.bn ?? '').trim().slice(0, max), en: String(x?.en ?? '').trim().slice(0, max) });
const filled = (x: T) => !!(x.bn || x.en);
const list = (x: any, max: number): any[] => (Array.isArray(x) ? x.slice(0, max) : []);

export function parseSite(x: any): Site {
  if (!x) return DEFAULT_SITE;
  const seen = new Set<string>();
  const sections: Section[] = [];
  for (const s of list(x.sections, 30)) {
    const id = String(s?.id);
    if (seen.has(id) || !(Object.hasOwn(BUILT_IN, id) || /^c[a-z0-9]{4,12}$/.test(id))) continue;
    seen.add(id);
    sections.push(Object.hasOwn(BUILT_IN, id) ? { id, on: !!s.on } : { id, on: !!s.on, title: text(s.title, 120), body: text(s.body, 3000) });
  }
  for (const id in BUILT_IN) if (!seen.has(id)) sections.push({ id, on: false });
  const headline = text(x.headline, 60), mapUrl = String(x.mapUrl ?? '').trim().slice(0, 500);
  return {
    theme: themeOf(x.theme).id, headline: filled(headline) ? headline : DEFAULT_SITE.headline,
    intro: text(x.intro, 200), notice: text(x.notice, 200), address: text(x.address, 300), directions: text(x.directions, 1000),
    mapUrl: /^https:\/\//.test(mapUrl) ? mapUrl : '', sections,
    faq: list(x.faq, 30).map((f) => ({ q: text(f?.q, 200), a: text(f?.a, 1000) })).filter((f) => filled(f.q) && filled(f.a)),
    facilities: list(x.facilities, 30).map((f) => text(f, 100)).filter(filled),
  };
}
