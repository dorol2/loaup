import type { PriceHistory } from './api';

export interface DayRow { day: string; avg: number | null; change: number | null; low: number | null; high: number | null }
export interface HourRow { t: number; price: number; change: number | null }

const KST = 9 * 60 * 60_000;
/** 유닉스 초가 한국 시간으로 며칠인지. 보는 사람의 시간대와 상관없이 거래소 날짜에 맞춘다 */
export const kstDay = (sec: number) => new Date(sec * 1000 + KST).toISOString().slice(0, 10);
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

/** 시간별 표. 빠진 시간이 있으면 바로 앞 기록과 비교한다 */
export const hourRows = ({ hours }: PriceHistory): HourRow[] =>
  hours.map((x, i) => ({ t: x.t, price: x.p, change: change(x.p, hours[i - 1]?.p) })).reverse();

/** 지금 최저가가 최근 7일 평균 거래가보다 몇 % 높은지. 기록이 3일보다 적으면 비교하지 않는다 */
export function versusWeek(now: number, { days }: PriceHistory): number | null {
  const from = kstDay(Date.now() / 1000 - 7 * 24 * 60 * 60);
  const last = days.filter((x) => x.d >= from);
  return now > 0 && last.length >= 3 ? change(now, last.reduce((s, x) => s + x.p, 0) / last.length) : null;
}
