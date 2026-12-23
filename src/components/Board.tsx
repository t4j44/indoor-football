import { fmt, tr, type Lang } from '../lib/time';

type Day = { day: string; state: string };
const WORDS: Record<string, [string, string]> = { f: ['ফাঁকা', 'Open'], s: ['আপনার বাছাই', 'Your pick'], b: ['বুকড', 'Booked'], h: ['কেউ পেমেন্ট করছেন', 'Someone is paying'], r: ['যাচাই বাকি', 'To verify'], k: ['মাঠ বন্ধ', 'Closed'], p: ['সময় শেষ', 'Past'], x: ['বন্ধ', 'Closed'] };
export const word = (l: Lang, c: string) => tr(l)(...WORDS[c]);

export const Legend = ({ lang, show }: { lang: Lang; show: string }) => (
  <ul class="legend">{[...show].map((c) => <li key={c}><i class={'c-' + c} />{word(lang, c)}</li>)}</ul>
);
/** Days across, hours down, one coloured box each. `any` lets staff open boxes that are not free. */
export function Board({ lang, days, day, picked = [], any, onPick }: { lang: Lang; days: Day[]; day?: string; picked?: number[]; any?: boolean; onPick: (day: string, hour: number) => void }) {
  const f = fmt(lang);
  const hours = Array.from({ length: 24 }, (_, i) => i + 6).filter((h) => days.some((d) => !(any ? 'x' : 'xp').includes(d.state[h - 6])));
  return (
    <div class="board" tabIndex={0} role="region" aria-label={tr(lang)('সব দিনের স্লট', 'Slots for all days')}>
      <table class="num">
        <thead><tr><td />{days.map((d) => <th key={d.day} scope="col">{f.relDay(d.day)}<b>{f.dayNum(d.day)}</b></th>)}</tr></thead>
        <tbody>{hours.map((h) => (
          <tr key={h}><th scope="row">{f.hourShort(h)}</th>{days.map((d) => {
            const c = d.state[h - 6];
            return <td key={d.day}>{c !== 'x' && <button type="button" class={'c-' + c} disabled={!any && c !== 'f'} aria-pressed={c === 'f' && !any ? d.day === day && picked.includes(h) : undefined}
              data-cell={`${d.day}:${h}`} aria-label={`${f.dayLabel(d.day)}, ${f.hourRange(h)}, ${word(lang, c)}`} onClick={() => onPick(d.day, h)} />}</td>;
          })}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}
