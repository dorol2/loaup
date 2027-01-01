import { FRAME, ICONS } from './captureData';
import * as store from './store';

// 게임의 나침반 보상 화면 캡처에서 보상 칸을 찾고 아이콘을 견준다. 모두 브라우저 안에서 한다.
// 길이는 1920×1080 화면을 기준으로 적고, 실제 캡처와의 비율을 scale로 둔다

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Slot {
  x: number; // 캡처에서 칸 가운데
  y: number;
  kind: string | null;
  sure: boolean;
  special: boolean;
  look: string; // 아이콘의 특징. 고친 것을 기억할 때 쓴다
}
export interface Found { scale: number; slots: Slot[] }

/** 칸을 찾을 때는 5분의 1로 줄여 본다 */
const SHRINK = 5;
export const FRAME_SIZE = 24;
/** 아이콘은 4픽셀을 한 점으로 본 18×18 */
const LOOK_SIZE = 18;
const LOOK_CELL = 4;
const inDiamond = Array.from({ length: LOOK_SIZE ** 2 }, (_, i) => Math.abs((i % LOOK_SIZE) - 8.5) + Math.abs(Math.floor(i / LOOK_SIZE) - 8.5) <= 9);

const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const encode = (v: ArrayLike<number>) => btoa(String.fromCharCode(...Array.from(v, (x) => Math.max(0, Math.min(255, Math.round(x))))));

/** (x, y)에서 시작하는 cell 크기 칸들의 평균색 */
function sample(img: Pixels, x: number, y: number, cell: number, cols: number, rows: number, gray: boolean): Float32Array {
  const out = new Float32Array(cols * rows * (gray ? 1 : 3));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.max(0, Math.round(x + c * cell)), x1 = Math.min(img.width, Math.max(x0 + 1, Math.round(x + (c + 1) * cell)));
    const y0 = Math.max(0, Math.round(y + r * cell)), y1 = Math.min(img.height, Math.max(y0 + 1, Math.round(y + (r + 1) * cell)));
    let R = 0, G = 0, B = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const p = (j * img.width + i) * 4;
      R += img.data[p]; G += img.data[p + 1]; B += img.data[p + 2]; n++;
    }
    if (!n) continue;
    const k = r * cols + c;
    if (gray) out[k] = (R * 0.3 + G * 0.59 + B * 0.11) / n;
    else { out[k * 3] = R / n; out[k * 3 + 1] = G / n; out[k * 3 + 2] = B / n; }
  }
  return out;
}

const frame = (() => {
  const v = decode(FRAME); // 0은 칸마다 달라서 보지 않는 점
  const at = [...v.keys()].filter((i) => v[i]);
  const mean = at.reduce((s, i) => s + v[i], 0) / at.length;
  const t = at.map((i) => v[i] - mean);
  return { at, t, norm: Math.sqrt(t.reduce((s, x) => s + x * x, 0)) };
})();

const FRAME_OK = 0.78;
interface Peak { x: number; y: number; score: number }

/** 이 비율로 보았을 때의 보상 칸들. 한 줄(위아래로 엇갈린 두 높이)에 놓인 것만 남긴다 */
function frames(img: Pixels, scale: number): Peak[] {
  const cell = SHRINK * scale;
  const w = Math.floor(img.width / cell), h = Math.floor(img.height / cell);
  if (w < FRAME_SIZE || h < FRAME_SIZE || w * h > 400_000) return [];
  const g = sample(img, 0, 0, cell, w, h, true);
  const offsets = frame.at.map((i) => Math.floor(i / FRAME_SIZE) * w + (i % FRAME_SIZE));
  const n = offsets.length;
  const peaks: Peak[] = [];
  for (let y = 0; y + FRAME_SIZE <= h; y++) for (let x = 0; x + FRAME_SIZE <= w; x++) {
    const o = y * w + x;
    let s = 0, ss = 0, st = 0;
    for (let k = 0; k < n; k++) {
      const v = g[o + offsets[k]];
      s += v; ss += v * v; st += v * frame.t[k];
    }
    const score = st / (frame.norm * Math.sqrt(Math.max(1, ss - (s * s) / n)));
    if (score > FRAME_OK) peaks.push({ x: x + FRAME_SIZE / 2, y: y + FRAME_SIZE / 2, score });
  }
  const kept: Peak[] = [];
  for (const p of peaks.sort((a, b) => b.score - a.score)) if (kept.every((q) => Math.abs(p.x - q.x) > 20 || Math.abs(p.y - q.y) > 25)) kept.push(p);
  let best: Peak[] = [];
  for (const p of kept) {
    const row = kept.filter((q) => q.y >= p.y - 1 && q.y <= p.y + 21);
    if (total(row) > total(best)) best = row;
  }
  return best.map((p) => ({ ...p, x: p.x * cell, y: p.y * cell })).sort((a, b) => a.x - b.x);
}
const total = (list: Peak[]) => list.reduce((s, p) => s + p.score, 0);

/** 캡처 전체면 높이로 비율을 바로 알고, 잘라 낸 캡처면 여러 비율로 찾아본다 */
function locate(img: Pixels): { scale: number; peaks: Peak[] } {
  const look = (scale: number) => ({ scale, peaks: frames(img, scale) });
  const better = (a: ReturnType<typeof look>, b: ReturnType<typeof look>) => (total(b.peaks) > total(a.peaks) ? b : a);
  let best = look(img.height / 1080);
  if (best.peaks.length < 3 || total(best.peaks) / best.peaks.length < 0.85) for (let s = 0.5; s < 2.6; s *= 1.04) best = better(best, look(s));
  const near = best.scale;
  for (const k of [0.98, 0.99, 1.01, 1.02]) best = better(best, look(near * k));
  return best;
}

const lookAt = (img: Pixels, x: number, y: number, scale: number) => {
  const half = (LOOK_SIZE * LOOK_CELL * scale) / 2;
  return sample(img, x - half, y - half, LOOK_CELL * scale, LOOK_SIZE, LOOK_SIZE, false);
};

/** 색까지 본 닮은 정도. 1이면 같다 */
function alike(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  inDiamond.forEach((on, i) => {
    if (on) for (let c = 0; c < 3; c++) {
      const p = a[i * 3 + c], q = b[i * 3 + c];
      n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
    }
  });
  return (sab - (sa * sb) / n) / Math.sqrt(Math.max(1, saa - (sa * sa) / n) * Math.max(1, sbb - (sb * sb) / n));
}

/** 개수 글자가 금색이면 스페셜, 흰색이면 노말 */
function isSpecial(img: Pixels, x: number, y: number, scale: number): boolean {
  const c = sample(img, x - 32 * scale, y + 62 * scale, scale, 64, 28, false);
  let r = 0, b = 0;
  for (let i = 0; i < c.length; i += 3) if (c[i] > 150) { r += c[i]; b += c[i + 2]; }
  return r > 0 && b / r < 0.75;
}

interface Icon { kind: string; look: string; sure?: boolean }
const MAX_LEARNED = 80;
const SURE = 0.9;
const MAYBE = 0.8;
export const learned = (): Icon[] => store.get<Icon[]>(store.KEY.compassIcons) ?? [];

/** 직접 고른 보상의 아이콘을 기억해 다음부터 알아본다 */
export function learn(look: string, kind: string) {
  const v = decode(look);
  store.set(store.KEY.compassIcons, [{ look, kind }, ...learned().filter((x) => alike(decode(x.look), v) < 0.97)].slice(0, MAX_LEARNED));
}

export function readCapture(img: Pixels, mine: Icon[] = learned()): Found {
  const { scale, peaks } = locate(img);
  const icons = [...mine.map((x) => ({ ...x, sure: true })), ...ICONS].map((x) => ({ ...x, v: decode(x.look) }));
  const slots = peaks.map(({ x, y }): Slot => {
    let best = { score: 0, kind: '', sure: false };
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const v = lookAt(img, x + dx * scale, y + dy * scale, scale);
      for (const t of icons) {
        const score = alike(v, t.v);
        if (score > best.score) best = { score, kind: t.kind, sure: t.sure !== false };
      }
    }
    return { x, y, kind: best.score >= MAYBE ? best.kind : null, sure: best.sure && best.score >= SURE, special: isSpecial(img, x, y, scale), look: encode(lookAt(img, x, y, scale)) };
  });
  return { scale, slots };
}

/** 아이콘 견본을 만들 때 쓴다 */
export const describe = (img: Pixels, x: number, y: number, scale = 1) => encode(lookAt(img, x, y, scale));
export const frameSample = (img: Pixels, x: number, y: number) => sample(img, x - 60, y - 60, SHRINK, FRAME_SIZE, FRAME_SIZE, true);
