import type { PriceHistory } from './api/market';

export interface DayRow { day: string; avg: number | null; change: number | null; low: number | null; high: number | null }
export interface TimeRow { t: number; price: number; change: number | null }

const KST = 9 * 60 * 60_000;
/** 유닉스 초가 한국 시간으로 며칠인지. 보는 사람의 시간대와 상관없이 거래소 날짜에 맞춘다 */
export const kstDay = (sec: number) => new Date(sec * 1000 + KST).toISOString().slice(0, 10);
/** 한국 시간 09:30 */
export const kstTime = (sec: number) => new Date(sec * 1000 + KST).toISOString().slice(11, 16);
export const kstHour = (sec: number) => new Date(sec * 1000 + KST).getUTCHours();

const change = (now: number | null, before: number | null | undefined) => (now && before ? (now / before - 1) * 100 : null);

/** 날짜별 표. 최근 날짜가 먼저다. 평균은 다음 날 나오므로 오늘은 비어 있다 */
export function dayRows({ hours, days }: PriceHistory): DayRow[] {
  const avg = new Map(days.map((x) => [x.d, x.p]));
  const range = new Map<string, [number, number]>();
  for (const { t, p } of hours) {
    const [lo, hi] = range.get(kstDay(t)) ?? [p, p];
    range.set(kstDay(t), [Math.min(lo, p), Math.max(hi, p)]);
  }
  const before = (d: string) => new Date(Date.parse(d) - 24 * 60 * 60_000).toISOString().slice(0, 10);
  return [...new Set([...avg.keys(), ...range.keys()])].sort().reverse().map((day) => ({
    day, avg: avg.get(day) ?? null, change: change(avg.get(day) ?? null, avg.get(before(day))),
    low: range.get(day)?.[0] ?? null, high: range.get(day)?.[1] ?? null,
  }));
}

/** 10분별, 시간별 표. 빠진 때가 있으면 바로 앞 기록과 비교한다 */
export const timeRows = (points: Point[]): TimeRow[] =>
  points.map((x, i) => ({ t: x.t, price: x.p, change: change(x.p, points[i - 1]?.p) })).reverse();

/** 지금 최저가가 최근 7일 평균 거래가보다 몇 % 높은지. 기록이 3일보다 적으면 비교하지 않는다 */
export function versusWeek(now: number, { days }: PriceHistory): number | null {
  const from = kstDay(Date.now() / 1000 - 7 * 24 * 60 * 60);
  const last = days.filter((x) => x.d >= from);
  return now > 0 && last.length >= 3 ? change(now, last.reduce((s, x) => s + x.p, 0) / last.length) : null;
}

// ---- 그래프 ----
export interface Point { t: number; p: number }

/** 날짜는 그날 0시(한국 시간)에 찍는다 */
export const dayPoints = ({ days }: PriceHistory, last?: number): Point[] => {
  const from = last ? kstDay(Date.now() / 1000 - last * 86400) : '';
  return days.filter((x) => x.d >= from).map((x) => ({ t: Date.parse(x.d + 'T00:00:00+09:00') / 1000, p: x.p }));
};

/** 기록이 빈 구간은 선으로 잇지 않는다 */
export function segments(points: Point[], maxGap: number): Point[][] {
  const out: Point[][] = [];
  for (const x of points) {
    const seg = out[out.length - 1];
    if (seg && x.t - seg[seg.length - 1].t <= maxGap) seg.push(x);
    else out.push([x]);
  }
  return out;
}

/** 세로축 눈금. 조금 움직인 값이 크게 요동친 것처럼 보이지 않게 폭을 가격의 4% 이상으로 둔다 */
export function priceTicks(values: number[]): number[] {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = Math.max(0, (hi * 0.04 - (hi - lo)) / 2);
  lo -= pad;
  hi += pad;
  const raw = (hi - lo) / 3 || 1;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= raw)!;
  const first = Math.max(0, Math.floor(lo / step));
  const out: number[] = [];
  for (let i = first; out.length < 2 || out[out.length - 1] < hi; i++) out.push(+(i * step).toPrecision(12));
  return out;
}

/** 하루 남짓한 그래프의 가로축 눈금. 한국 시간으로 딱 떨어지는 시각에 둔다 */
export function hourTicks(from: number, to: number, max: number): number[] {
  const step = 3600 * ([1, 2, 3, 6, 12].find((h) => (to - from) / 3600 / h <= max) ?? 24);
  const out: number[] = [];
  for (let t = Math.ceil((from + 9 * 3600) / step) * step - 9 * 3600; t <= to; t += step) out.push(t);
  return out;
}

/** 가로축 눈금. 한국 시간 0시마다, 많으면 며칠씩 건너뛴다. 가장 최근 날짜는 꼭 넣는다 */
export function dayTicks(from: number, to: number, max: number): number[] {
  const day = 86400;
  const last = Math.floor((to + 9 * 3600) / day) * day - 9 * 3600;
  const step = Math.max(1, Math.ceil((last - from) / day / Math.max(1, max - 1)));
  const out: number[] = [];
  for (let t = last; t >= from; t -= step * day) out.unshift(t);
  return out;
}
