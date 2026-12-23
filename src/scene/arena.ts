import { FRAG, VERT } from './shader';
import type { Band } from '../lib/time';

type V3 = [number, number, number];
type Canvas = HTMLCanvasElement | OffscreenCanvas;
export interface Size { w: number; h: number; dpr: number }
export type Command = { light: Band } | { size: Size } | { visible: boolean } | { spin: [number, number] } | { kick: true };
interface Light { st: V3; sb: V3; am: V3; l: number }
export const LIGHTS: Record<Band, Light> = {
  morning: { st: [0.62, 0.95, 1.2], sb: [1.7, 1.15, 0.62], am: [1.25, 1.08, 0.86], l: 0.15 },
  afternoon: { st: [0.45, 0.98, 1.5], sb: [1.4, 1.65, 1.75], am: [1.35, 1.4, 1.32], l: 0.0 },
  evening: { st: [0.05, 0.08, 0.22], sb: [0.78, 0.24, 0.3], am: [0.13, 0.13, 0.18], l: 0.85 },
  late: { st: [0.004, 0.012, 0.04], sb: [0.02, 0.055, 0.12], am: [0.04, 0.07, 0.1], l: 0.8 },
};

/** The nameplate over the goal, lettered the way the words appear on the back of buses and rickshaws. */
function paintSign() {
  const c: Canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: 1024, height: 256 }) : new OffscreenCanvas(1024, 256);
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  x.fillStyle = '#ffb51c'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#c80f5c'; x.fillRect(10, 10, 1004, 236);
  x.fillStyle = '#075f78'; x.fillRect(24, 24, 976, 208);
  const petal = (px: number, py: number, s: number) => {
    for (let i = 0; i < 8; i++) {
      x.save(); x.translate(px, py); x.rotate((i * Math.PI) / 4);
      x.fillStyle = i % 2 ? '#ffb51c' : '#f7f4ea';
      x.beginPath(); x.ellipse(0, -s * 0.6, s * 0.24, s * 0.44, 0, 0, 7); x.fill(); x.restore();
    }
    x.fillStyle = '#c80f5c'; x.beginPath(); x.arc(px, py, s * 0.28, 0, 7); x.fill();
  };
  petal(100, 128, 62); petal(924, 128, 62);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '128px Sign, sans-serif';
  x.fillStyle = '#7d0637'; x.fillText('মায়ের দোয়া', 518, 142);
  x.fillStyle = '#ffc63d'; x.fillText('মায়ের দোয়া', 512, 134);
  return c;
}

/** Runs in a worker where the browser allows it, on the page otherwise, so it never touches the document. */
export async function startArena(canvas: Canvas, box: Size, first: Band, still: boolean) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
  if (!gl) return null;
  const compile = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  // Let the driver compile off the main thread where it can, so the page never stalls.
  const par = gl.getExtension('KHR_parallel_shader_compile');
  while (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 30));
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getShaderInfoLog(fs)); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
  const face = new FontFace('Sign', 'url(/fonts/sign.woff2)');
  const fonts = (globalThis as any).document?.fonts ?? (globalThis as any).fonts;
  await face.load().then((f) => fonts.add(f)).catch(() => {});
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintSign());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const u = Object.fromEntries(['R', 'O', 'B', 'ST', 'SB', 'AM', 'L', 'F', 'N', 'V', 'M'].map((n) => [n, gl.getUniformLocation(prog, n)]));

  const now: Light = structuredClone(LIGHTS[first]);
  let goal = LIGHTS[first];
  let rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let vx = 0.25, vy = 0.35, kick = -1, aim = 0, scale = 1, slow = 0, frames = 0;
  let visible = true, raf = 0, last = 0;

  const turn = (ax: number, ay: number) => {
    const [cx, sx, cy, sy] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
    const q = [cy, 0, sy, sx * sy, cx, -sx * cy, -cx * sy, sx, cx * cy]; // rows of Rx*Ry
    const m = rot, o: number[] = [];
    // The shader wants world -> ball, so the inverse turn is applied on the right.
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(m[i * 3] * q[j * 3] + m[i * 3 + 1] * q[j * 3 + 1] + m[i * 3 + 2] * q[j * 3 + 2]);
    rot = o;
  };
  const size = () => {
    // At most ~0.9 million pixels whatever the screen; the scene is soft enough not to show it.
    const dpr = Math.min(box.dpr, 2, Math.sqrt(900000 / (box.w * box.h))) * scale;
    const w = Math.max(1, Math.round(box.w * dpr)), h = Math.max(1, Math.round(box.h * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  };
  const draw = (dt: number) => {
    const wide = canvas.width > canvas.height * 1.15;
    const k = still ? 1 : 1 - Math.exp(-dt * 3.2);
    for (const key of ['st', 'sb', 'am'] as const) for (let i = 0; i < 3; i++) now[key][i] += (goal[key][i] - now[key][i]) * k;
    now.l += (goal.l - now.l) * k;
    let b: V3 = [0, 0.11, 0.85], net = 0, vis = 1;
    if (kick >= 0) {
      kick += dt;
      const f = Math.min(kick / 0.75, 1);
      if (kick < 1.9) {
        const drop = Math.max(0, kick - 0.75);
        b = [aim * f, Math.max(0.11, 0.11 + 1.25 * Math.sin(f * 2.2) - 4.9 * drop * drop), 0.85 + 9.4 * f];
        net = drop > 0 ? Math.exp(-drop * 5) * Math.cos(drop * 16) : 0;
        turn(dt * (drop ? 3 : 16), 0);
      } else {
        const g = Math.min((kick - 1.9) / 0.9, 1), e = 1 - (1 - g) ** 3;
        b = [-1.4 * (1 - e), 0.11, 0.85];
        turn(0, 0); vis = Math.min(1, g * 6); vy = 3.2 * (1 - e) + 0.35; vx = 0.25;
        if (g === 1) kick = -1;
      }
    }
    turn(vx * dt, vy * dt);
    vx += (0.25 - vx) * dt * 1.2; vy += (0.35 - vy) * dt * 1.2;
    gl.uniform2f(u.R, canvas.width, canvas.height);
    if (wide) gl.uniform2f(u.O, 0.36, -0.02); else gl.uniform2f(u.O, 0, -0.1);
    gl.uniform1f(u.F, wide ? 1.0 : 0.86);
    gl.uniform3fv(u.B, b); gl.uniform3fv(u.ST, now.st); gl.uniform3fv(u.SB, now.sb); gl.uniform3fv(u.AM, now.am);
    gl.uniform1f(u.L, now.l); gl.uniform1f(u.N, net); gl.uniform1f(u.V, vis);
    gl.uniformMatrix3fv(u.M, true, rot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (t: number) => {
    raf = 0;
    const dt = Math.min((t - last) / 1000, 0.05);
    // Weak phone: lower the resolution until it keeps up, instead of stuttering.
    if (last && ++frames > 10) {
      slow = slow * 0.9 + (t - last) * 0.1;
      if (slow > 26 && scale > 0.4) { scale *= 0.8; slow = 0; frames = 0; size(); }
    }
    last = t; draw(dt); next();
  };
  const next = () => { if (!raf && visible && !still) raf = requestAnimationFrame(loop); };
  const wake = () => { last = 0; frames = 0; next(); };

  size(); turn(0.5, 0.45); draw(0);
  next();
  return (c: Command) => {
    if ('light' in c) { goal = LIGHTS[c.light]; if (still) draw(0); }
    else if ('size' in c) { box = c.size; size(); draw(0); }
    else if ('visible' in c) { visible = c.visible; wake(); }
    else if ('spin' in c) [vy, vx] = c.spin;
    else if (kick < 0 && !still) { kick = 0; aim = (Math.random() - 0.5) * 2; }
  };
}
