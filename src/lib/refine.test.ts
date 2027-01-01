import { describe, expect, it } from 'vitest';
import { refinePlan, refineRange } from './refine';

describe('재련 비용', () => {
  const mat = (d: number, f: number, b: number) => ({ price: [d, 0, f, b, 1e9], own: [0, 0, 0, 0, 0] });
  const near = (a: number, b: number) => expect(Math.abs(a / b - 1)).toBeLessThan(1e-4);
  it('공개 계산기의 평균 비용과 같다', () => {
    near(refinePlan(0, 16, 0, mat(28, 0, 1e9)).cost, 409585);
    near(refinePlan(0, 24, 0, mat(28, 0, 1e9)).cost, 3546966);
    near(refinePlan(0, 17, 0, mat(28, 111, 524), 'always').cost, 373231);
    near(refinePlan(1, 24, 0, mat(1000, 1000, 1000), 'always').cost, 12835506);
    near(refinePlan(2, 24, 0, { price: [0, 1000, 0, 0, 1000], own: [0, 0, 0, 0, 0] }, 'always').cost, 42535602);
  });
  it('가장 싸게는 가능한 모든 넣는 순서보다 비싸지 않다', () => {
    // 재료 원가와 확률을 따로 계산해 0/1 조합을 전부 돌려 본다
    const brute = (m: ReturnType<typeof mat>, art: number) => {
      const [g, d, f, b] = [2888, 273, 10, 20];
      const go = (a: number, n: number, k: number): number => {
        const paid = (x: number, y: number) => g * x + Math.max(0, d * x - m.own[0]) * m.price[0] + Math.max(0, f * x - m.own[2]) * m.price[2] + Math.max(0, b * y - m.own[3]) * m.price[3];
        if (a >= 1 - 1e-9) return paid(n + 1, k) - paid(n, k);
        return Math.min(
          paid(n + 1, k) - paid(n, k) + 0.7 * go(a + 0.3 / 2.15, n + 1, k),
          paid(n + 1, k + 1) - paid(n, k) + 0.4 * go(a + 0.6 / 2.15, n + 1, k + 1),
        );
      };
      return go(art / 100, 0, 0);
    };
    for (const b of [50, 200, 400, 420, 500, 900])
      for (const own of [[0, 0, 0, 0, 0], [500, 0, 15, 30, 0]])
        for (const art of [0, 40]) {
          const m = { ...mat(28, 109, b), own };
          const cost = refinePlan(0, 0, art, m).cost;
          near(cost, brute(m, art));
          for (const mode of ['none', 'always'] as const) expect(cost).toBeLessThanOrEqual(refinePlan(0, 0, art, m, mode).cost + 1e-6);
        }
  });
  it('장인의 기운과 가진 재료가 비용을 줄인다', () => {
    expect(refinePlan(0, 0, 0, mat(28, 0, 1e9)).attempts.length).toBe(9);
    expect(refinePlan(0, 24, 100, mat(28, 0, 1e9)).mean).toBe(1);
    const m = mat(28, 111, 524);
    expect(refinePlan(0, 17, 50, m).cost).toBeLessThan(refinePlan(0, 17, 0, m).cost);
    expect(refinePlan(0, 17, 0, { ...m, own: [1e6, 0, 1e6, 1e6, 0] }).cost).toBeLessThan(65000);
    const r = refineRange(0, 17, 20, 0, m);
    expect(r.cost).toBeCloseTo(r.rows.reduce((s, x) => s + x.plan.cost, 0), 6);
  });
});
