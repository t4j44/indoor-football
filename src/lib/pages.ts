import { db } from './db';
import { getSettings } from './engine';
import type { Settings } from './settings';

// Pages reuse these for a few seconds instead of asking the database every time.
// Bookings never use this: the engine always reads the live values.
const TTL = 5000;
/** The CDN answers instantly and refreshes itself behind the scenes; slots are re-checked live in the browser. */
export const CACHE = 'public, max-age=0, s-maxage=10, stale-while-revalidate=60';
interface Shell { s: Settings; images: { id: string; width: number; height: number }[]; reviews: { name: string; rating: number; body: string }[] }
let hit: { at: number; v: Promise<Shell> } | null = null;
export const forget = () => { hit = null; };
export const shell = () => {
  if (!hit || Date.now() - hit.at > TTL) {
    const v = Promise.all([
      getSettings(db()),
      db()<Shell['images']>`select id, width, height from images order by position`,
      db()<Shell['reviews']>`select name, rating, body from reviews where approved order by created_at desc limit 6`,
    ]).then(([s, images, reviews]) => ({ s, images, reviews }));
    v.catch(forget);
    hit = { at: Date.now(), v };
  }
  return hit.v;
};
