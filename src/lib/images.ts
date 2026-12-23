import type { Sql } from 'postgres';
import { randomBytes } from 'node:crypto';
import { AppError } from './engine';

const kind = (b: Buffer) =>
  b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
    : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;

/** The browser sends two ready-made sizes. The type is read from the bytes, never from what was claimed. */
export async function addImage(sql: Sql, i: any) {
  const large = Buffer.from(String(i.large ?? ''), 'base64'), small = Buffer.from(String(i.small ?? ''), 'base64');
  const mime = kind(large), width = Math.round(Number(i.width)), height = Math.round(Number(i.height));
  if (!mime || kind(small) !== mime || !(width > 0 && width <= 4000) || !(height > 0 && height <= 4000)) throw new AppError('bad_image', 'ছবিটি পড়া যায়নি। অন্য ছবি দিন।');
  const [{ n }] = await sql`select count(*)::int as n from images`;
  if (n >= 12) throw new AppError('too_many_images', 'সর্বোচ্চ ১২টি ছবি রাখা যায়। আগে একটি মুছুন।');
  const id = randomBytes(8).toString('hex');
  await sql`insert into images ${sql({ id, mime, width, height, large, small })}`;
  return id;
}
