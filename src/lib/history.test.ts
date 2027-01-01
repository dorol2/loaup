import { expect, it } from 'vitest';
import { dayRows, dayTicks, hourTicks, kstDay, kstTime, priceTicks, segments, timeRows, versusWeek } from './history';

it('시세 기록을 한국 날짜로 묶고 빠진 날은 전날과 비교하지 않는다', () => {
  const at = (s: string) => Date.parse(s + '+09:00') / 1000;
  const h = {
    hours: [{ t: at('2026-12-31T23:00'), p: 90 }, { t: at('2027-01-01T00:00'), p: 100 }, { t: at('2027-01-01T01:00'), p: 80 }],
    days: [{ d: '2026-12-28', p: 50 }, { d: '2026-12-30', p: 100 }, { d: '2026-12-31', p: 110 }],
  };
  const r = dayRows(h);
  expect(r.map((x) => x.day)).toEqual(['2027-01-01', '2026-12-31', '2026-12-30', '2026-12-28']);
  expect(r[0]).toEqual({ day: '2027-01-01', avg: null, change: null, low: 80, high: 100 });
  expect(r[1].change).toBeCloseTo(10);
  expect(r[2].change).toBeNull();
  expect(timeRows(h.hours).map((x) => x.change && Math.round(x.change))).toEqual([-20, 11, null]);
  const recent = [1, 2, 3].map((n) => ({ d: kstDay(Date.now() / 1000 - n * 86400), p: 100 }));
  expect(versusWeek(90, { hours: [], days: recent })).toBeCloseTo(-10);
  expect(versusWeek(90, { hours: [], days: recent.slice(1) })).toBeNull();
});

it('시세 그래프의 눈금과 끊긴 구간', () => {
  for (const v of [[2, 2], [30, 32.4], [95000, 107453], [1_470_000, 1_480_251], [8_099_000, 8_779_999]]) {
    const t = priceTicks(v);
    expect(t[0]).toBeLessThanOrEqual(Math.min(...v));
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(Math.max(...v));
    expect(t.length).toBeGreaterThan(1);
    expect(t.length).toBeLessThan(7);
    expect(t[0]).toBeGreaterThanOrEqual(0);
  }
  expect(segments([1, 2, 3, 9, 10].map((t) => ({ t, p: 1 })), 1).map((s) => s.length)).toEqual([3, 2]);
  const at = (s: string) => Date.parse(s + '+09:00') / 1000;
  expect(dayTicks(at('2026-12-25T10:00'), at('2027-01-01T13:00'), 4).map(kstDay)).toEqual(['2026-12-26', '2026-12-29', '2027-01-01']);
});

it('하루 그래프의 눈금은 한국 시간으로 딱 떨어지는 시각이다', () => {
  const at = (t: string) => Date.parse(t + ':00+09:00') / 1000;
  const ticks = hourTicks(at('2026-12-31T04:40'), at('2027-01-01T04:40'), 5);
  expect(ticks.map(kstTime)).toEqual(['06:00', '12:00', '18:00', '00:00']);
  expect(hourTicks(at('2027-01-01T03:10'), at('2027-01-01T04:40'), 5).map(kstTime)).toEqual(['04:00']);
});
