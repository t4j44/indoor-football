import { useEffect, useState } from 'preact/hooks';
import { BUILT_IN, THEMES, say, type Site, type T } from '../../lib/site';
import { Field, Icon, Sheet, api, f, lang, t, type Act } from './ui';

const blank = (): T => ({ bn: '', en: '' });
/** One thing to write, in both languages. English is optional: the site falls back to Bangla. */
function Both({ label, v, set, rows, hint }: { label: string; v: T; set: (v: T) => void; rows?: number; hint?: string }) {
  const Box = (k: 'bn' | 'en', name: string) => rows
    ? <textarea lang={k} rows={rows} aria-label={`${label}, ${name}`} placeholder={name} value={v[k]} onInput={(e) => set({ ...v, [k]: e.currentTarget.value })} />
    : <input lang={k} aria-label={`${label}, ${name}`} placeholder={name} value={v[k]} onInput={(e) => set({ ...v, [k]: e.currentTarget.value })} />;
  return <div class="field both"><span>{label}</span>{Box('bn', 'বাংলা')}{Box('en', 'English')}{hint && <small class="soft">{hint}</small>}</div>;
}

/** Shrinks a photo on the phone itself, so uploads are quick and the site stays fast. */
async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const make = async (max: number, q: number) => {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const as = (type: string) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));
    let b = await as('image/webp');
    if (b?.type !== 'image/webp') b = await as('image/jpeg');
    const url = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b!); });
    return { data: url.slice(url.indexOf(',') + 1), width: c.width, height: c.height };
  };
  const large = await make(1600, 0.78), small = await make(640, 0.72);
  return { large: large.data, small: small.data, width: small.width, height: small.height };
}

export default function SiteEditor({ site, act, say: tell, dirty, setDirty }: { site: Site; act: Act; say: (t: string) => void; dirty: boolean; setDirty: (d: boolean) => void }) {
  const [v, setV] = useState(site);
  const [open, setOpen] = useState('');
  const [images, setImages] = useState<{ id: string; width: number; height: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [drop, setDrop] = useState<{ what: string; go: () => void } | null>(null);
  const loadImages = () => api('/api/admin/images').then((r) => setImages(r.rows)).catch(() => {});
  useEffect(() => { loadImages(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [dirty]);

  const put = (p: Partial<Site>) => { setV({ ...v, ...p }); setDirty(true); };
  const at = <X,>(list: X[], i: number, x: X) => list.map((y, j) => (j === i ? x : y));
  const without = <X,>(list: X[], i: number) => list.filter((_, j) => j !== i);
  const swap = <X,>(list: X[], i: number, j: number) => { const l = [...list]; [l[i], l[j]] = [l[j], l[i]]; return l; };
  const save = async () => {
    setBusy(true);
    const r = await act('site', v, t('ওয়েবসাইট সেভ হয়েছে', 'Website saved'));
    if (r) { setV(r); setDirty(false); }
    setBusy(false);
  };
  const upload = async (files: FileList | null) => {
    setBusy(true);
    for (const file of files ?? []) {
      try { await api('/api/admin/image', await shrink(file)); }
      catch (e) { tell((e as any).code ? (e as Error).message : t('ছবিটি পড়া যায়নি। অন্য ছবি দিন।', 'That photo could not be read. Try another.')); break; }
    }
    await loadImages(); setBusy(false);
  };
  const Move = ({ i, n, go }: { i: number; n: number; go: (j: number) => void }) => <>
    <button type="button" class="ic" aria-label={t('উপরে নিন', 'Move up')} disabled={!i} onClick={() => go(i - 1)}><Icon n="up" /></button>
    <button type="button" class="ic" aria-label={t('নিচে নিন', 'Move down')} disabled={i === n - 1} onClick={() => go(i + 1)}><Icon n="down" /></button>
  </>;
  const Remove = ({ what, go }: { what: string; go: () => void }) => <button type="button" class="ic red" aria-label={t('মুছুন', 'Remove') + ': ' + what} onClick={() => setDrop({ what, go })}><Icon n="bin" /></button>;
  const Add = ({ label, go }: { label: string; go: () => void }) => <button type="button" class="btn plain sm add" onClick={go}><Icon n="plus" />{label}</button>;

  // What each section opens to. Prices and steps write themselves from the settings.
  const inside = (id: string, i: number) => {
    if (id === 'price') return <p class="soft">{t('সেটিংসে দাম বদলালে এটিও বদলে যায়।', 'This follows the prices in Settings.')}</p>;
    if (id === 'how') return <p class="soft">{t('অ্যাডভান্স ও নিয়ম সেটিংস থেকে নিজেই বসে।', 'The advance and rules fill in from Settings.')}</p>;
    if (id === 'reviews') return <p class="soft">{t('যাচাই পাতায় অনুমোদন দেওয়া মতামত এখানে দেখায়।', 'Shows the reviews you approve on the Verify screen.')}</p>;
    if (id === 'location') return <>
      <Both label={t('ঠিকানা', 'Address')} v={v.address} set={(address) => put({ address })} />
      <Both label={t('আসার পথ', 'Directions')} rows={3} v={v.directions} set={(directions) => put({ directions })} hint={t('প্রতি লাইনে একটি ধাপ।', 'One step per line.')} />
      <Field label={t('গুগল ম্যাপ লিংক', 'Google Maps link')} type="url" placeholder="https://" value={v.mapUrl} onInput={(e) => put({ mapUrl: e.currentTarget.value })} />
    </>;
    if (id === 'facilities') return <>
      {!v.facilities.length && <p class="soft">{t('যেমন পার্কিং, চেঞ্জিং রুম, খাবার পানি। যা সত্যিই আছে শুধু তাই দিন।', 'For example parking, changing room, drinking water. List only what you really have.')}</p>}
      {v.facilities.map((x, n) => <div key={n} class="item"><Both label={t('সুবিধা', 'Facility') + ' ' + f.num(n + 1)} v={x} set={(y) => put({ facilities: at(v.facilities, n, y) })} /><Remove what={say(lang, x)} go={() => put({ facilities: without(v.facilities, n) })} /></div>)}
      <Add label={t('সুবিধা যোগ করুন', 'Add a facility')} go={() => put({ facilities: [...v.facilities, blank()] })} />
    </>;
    if (id === 'faq') return <>
      <p class="soft small">{t('{advance}, {hold}, {cancel}, {max} লিখলে সেটিংসের সংখ্যা বসে যায়।', '{advance}, {hold}, {cancel} and {max} are replaced by the numbers in Settings.')}</p>
      {v.faq.map((x, n) => <div key={n} class="item"><div class="stack"><Both label={t('প্রশ্ন', 'Question') + ' ' + f.num(n + 1)} v={x.q} set={(q) => put({ faq: at(v.faq, n, { ...x, q }) })} /><Both label={t('উত্তর', 'Answer')} rows={3} v={x.a} set={(a) => put({ faq: at(v.faq, n, { ...x, a }) })} /></div>
        <span class="tools"><Move i={n} n={v.faq.length} go={(j) => put({ faq: swap(v.faq, n, j) })} /><Remove what={say(lang, x.q)} go={() => put({ faq: without(v.faq, n) })} /></span></div>)}
      <Add label={t('প্রশ্ন যোগ করুন', 'Add a question')} go={() => put({ faq: [...v.faq, { q: blank(), a: blank() }] })} />
    </>;
    if (id === 'gallery') return <>
      <p class="soft small">{t('সর্বোচ্চ ১২টি। ছবি যোগ বা মুছলে সঙ্গে সঙ্গে সেভ হয়।', 'Up to 12. Photos save as soon as you add or remove them.')}</p>
      {images.length > 0 && <ul class="thumbs">{images.map((x, n) => <li key={x.id}><img src={`/img/${x.id}-s`} width={x.width} height={x.height} loading="lazy" alt={t('ছবি', 'Photo') + ' ' + f.num(n + 1)} />
        <Remove what={t('ছবি', 'Photo') + ' ' + f.num(n + 1)} go={async () => { await act('imageDelete', { id: x.id }, t('ছবি মুছে ফেলা হয়েছে', 'Photo removed')); loadImages(); }} /></li>)}</ul>}
      <label class="btn plain sm add"><Icon n="plus" />{busy ? t('আপলোড হচ্ছে…', 'Uploading…') : t('ছবি যোগ করুন', 'Add photos')}<input class="sr" type="file" accept="image/*" multiple disabled={busy} onChange={(e) => { const el = e.currentTarget; upload(el.files).then(() => { el.value = ''; }); }} /></label>
    </>;
    const x = v.sections[i], edit = (p: object) => put({ sections: at(v.sections, i, { ...x, ...p }) });
    return <><Both label={t('শিরোনাম', 'Heading')} v={x.title!} set={(title) => edit({ title })} /><Both label={t('লেখা', 'Text')} rows={4} v={x.body!} set={(body) => edit({ body })} /></>;
  };

  return (
    <section class="stack">
      <div class="row head2"><h2>{t('ওয়েবসাইট সাজান', 'Customise the website')}</h2><a class="btn plain sm" href={`${lang === 'en' ? '/en' : '/'}?v=${Date.now()}`} target="_blank" rel="noopener">{t('সাইট দেখুন', 'View site')}</a></div>
      <fieldset class="panel"><legend class="sr">{t('রং', 'Colours')}</legend><h3>{t('রং', 'Colours')}</h3>
        <div class="themes">{THEMES.map((x) => <label key={x.id}><input type="radio" name="theme" class="sr" checked={v.theme === x.id} onChange={() => put({ theme: x.id })} />
          <span class="sw" style={{ background: x.bg }}><i style={{ background: x.deep }} /><i style={{ background: x.pitch }} /><i style={{ background: x.plate }} /></span>{x.name[lang]}</label>)}</div>
      </fieldset>
      <div class="panel stack"><h3>{t('প্রথম লেখা', 'Welcome text')}</h3>
        <Both label={t('বড় শিরোনাম', 'Headline')} v={v.headline} set={(headline) => put({ headline })} />
        <Both label={t('নিচের লাইন', 'Line below')} rows={2} v={v.intro} set={(intro) => put({ intro })} />
        <Both label={t('উপরের নোটিশ', 'Notice bar')} v={v.notice} set={(notice) => put({ notice })} hint={t('সব পাতার উপরে দেখায়, যেমন ঈদের ছুটি। খালি রাখলে দেখায় না।', 'Shows at the top of every page, such as for Eid holidays. Leave empty to hide it.')} />
      </div>
      <div class="panel stack"><h3>{t('পাতার অংশ', 'Page sections')}</h3>
        <p class="soft small">{t('চালু বা বন্ধ করুন, উপরে-নিচে সরান, চাপ দিয়ে লেখা বদলান।', 'Turn sections on or off, move them, and tap a name to edit it.')}</p>
        <ul class="secs">{v.sections.map((x, i) => {
          const name = x.title ? say(lang, x.title) || t('নতুন অংশ', 'New section') : BUILT_IN[x.id][lang];
          return (
            <li key={x.id} class={x.on ? '' : 'off'}>
              <div class="secrow">
                <input type="checkbox" role="switch" class="switch" aria-label={t('সাইটে দেখান', 'Show on site') + ': ' + name} checked={x.on} onChange={(e) => put({ sections: at(v.sections, i, { ...x, on: e.currentTarget.checked }) })} />
                <button type="button" class="nm" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? '' : x.id)}>{name}</button>
                <Move i={i} n={v.sections.length} go={(j) => put({ sections: swap(v.sections, i, j) })} />
                {x.title && <Remove what={name} go={() => put({ sections: without(v.sections, i) })} />}
              </div>
              {open === x.id && <div class="stack inside">{inside(x.id, i)}</div>}
            </li>
          );
        })}</ul>
        <Add label={t('নতুন অংশ যোগ করুন', 'Add a section')} go={() => { const id = 'c' + Date.now().toString(36); put({ sections: [...v.sections, { id, on: true, title: blank(), body: blank() }] }); setOpen(id); }} />
      </div>
      {dirty && <div class="bar save"><span>{t('সেভ করা হয়নি', 'Not saved yet')}</span><span class="row"><button class="btn plain sm" onClick={() => { setV(site); setDirty(false); }}>{t('বাদ দিন', 'Discard')}</button><button class="btn sm" disabled={busy} onClick={save}>{t('সেভ করুন', 'Save')}</button></span></div>}
      {drop && <Sheet title={t('মুছে ফেলবেন?', 'Remove this?')} onClose={() => setDrop(null)}><p>{drop.what || t('খালি ঘর', 'Empty item')}</p><button class="btn bad" onClick={() => { drop.go(); setDrop(null); }}>{t('হ্যাঁ, মুছুন', 'Yes, remove')}</button></Sheet>}
    </section>
  );
}
