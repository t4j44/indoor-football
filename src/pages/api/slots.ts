import { db } from '../../lib/db';
import { availability, getSettings } from '../../lib/engine';
import { handle } from '../../lib/http';
export const GET = handle(async () => ({ days: await availability(db(), await getSettings(db())) }));
