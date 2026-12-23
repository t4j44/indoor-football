import { startArena, type Command } from './arena';
let send: ((c: Command) => void) | null = null;
const early: Command[] = [];
onmessage = async ({ data }) => {
  if (!data.canvas) { if (send) send(data); else early.push(data); return; }
  send = await startArena(data.canvas, data.box, data.band, data.still);
  if (send) early.forEach(send);
  postMessage(!!send);
};
