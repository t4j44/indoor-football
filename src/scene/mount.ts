import type { Band } from '../lib/time';
import type { Command, Size } from './arena';

/** Puts the scene on the canvas and wires touch, resize and visibility to it. */
export async function mountArena(canvas: HTMLCanvasElement, band: Band, still: boolean) {
  const box = (): Size => ({ w: canvas.clientWidth, h: canvas.clientHeight, dpr: devicePixelRatio || 1 });
  let send: ((c: Command) => void) | null;
  if ('transferControlToOffscreen' in canvas) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const off = canvas.transferControlToOffscreen();
    const ok = new Promise<boolean>((done) => { w.onmessage = (e) => done(e.data); w.onerror = () => done(false); });
    w.postMessage({ canvas: off, box: box(), band, still }, [off]);
    send = (await ok) ? (c) => w.postMessage(c) : null;
    if (!send) w.terminate();
  } else {
    const { startArena } = await import('./arena');
    send = await startArena(canvas, box(), band, still);
  }
  if (!send) return null;
  const tell = send;
  let seen = true;
  const show = () => tell({ visible: seen && !document.hidden });
  new ResizeObserver(() => tell({ size: box() })).observe(canvas);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; show(); }).observe(canvas);
  document.addEventListener('visibilitychange', show);
  // Drag turns the ball, a tap shoots it.
  let from: number[] | null = null;
  canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY, e.clientX, e.clientY]; });
  addEventListener('pointermove', (e) => {
    if (!from || still) return;
    tell({ spin: [(e.clientX - from[2]) * 0.35, (e.clientY - from[3]) * 0.35] }); from[2] = e.clientX; from[3] = e.clientY;
  });
  addEventListener('pointerup', (e) => {
    if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 8) tell({ kick: true });
    from = null;
  });
  addEventListener('pointercancel', () => { from = null; });
  return (b: Band) => tell({ light: b });
}
