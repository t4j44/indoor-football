import { db } from '../../lib/db';
import { availability } from '../../lib/engine';
import { shell } from '../../lib/pages';
import { handle } from '../../lib/http';
export const GET = handle(async () => ({ days: await availability(db(), (await shell()).s) }));
