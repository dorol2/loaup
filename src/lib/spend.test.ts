import { describe, expect, it } from 'vitest';
import { applyCandidate, candidates, isReady, keepPlan } from './recommend';
import { first, st } from './sample';
import { reach, spend } from './spend';

describe('쓸 골드에 맞춘 조합', () => {
  const rich = { ...st, mat: { ...st.mat, own: [50000, 50000, 500, 2000, 2000] } };
  it('예산을 넘지 않고, 골드가 많을수록 더 오르며, 예산을 많이 남기지 않는다', () => {
    for (const s of [st, rich]) {
      let cp = s.h.cp;
      for (const budget of [1000, 200000, 1000000, 5000000]) {
        const r = spend(s, budget);
        expect(r.cost).toBeLessThanOrEqual(budget + 1);
        expect(r.cp).toBeGreaterThan(cp);
        expect(r.rows.reduce((n, x) => n + x.cost, 0)).toBeCloseTo(r.cost, 3);
        expect(s.h.cp + r.rows.reduce((n, x) => n + x.points, 0)).toBeCloseTo(r.cp, 6);
        if (budget >= 200000) expect(r.cost).toBeGreaterThan(budget * 0.85);
        cp = r.cp;
      }
    }
  });
  it('매번 가장 싼 것을 고르는 순서보다 비싸지 않다', () => {
    const greedy = (target: number) => {
      let [now, cost] = [st, 0];
      while (now.h.cp < target) {
        const x = candidates(now).find((c) => c.apply && isReady(c))!;
        cost += x.cost;
        now = keepPlan(applyCandidate(now, x));
      }
      return cost;
    };
    for (const budget of [200000, 1000000, 5000000]) {
      const r = spend(st, budget);
      expect(r.cost).toBeLessThanOrEqual(greedy(r.cp) + 1);
    }
  });
  it('슬롯마다 한 번만 나온다', () => {
    const slots = spend(st, 10000000).rows.flatMap((x) => /^(.*?)(?:에 \d등급 주문서.*| \d+→\d+위상)$/.exec(x.name)?.[1] ?? []);
    expect(new Set(slots).size).toBe(slots.length);
    expect(slots.length).toBeGreaterThan(3);
  });
  it('목표 전투력에 닿고, 같은 전투력을 쓸 골드로 찾은 것과 비용이 거의 같다', () => {
    for (const s of [st, rich]) for (const budget of [200000, 5000000]) {
      const a = spend(s, budget);
      const b = reach(s, a.cp);
      expect(b.reached).toBe(true);
      expect(b.cp).toBeGreaterThanOrEqual(a.cp - 1e-6);
      expect(b.cost).toBeLessThan(a.cost * 1.03 + 1);
    }
    expect(reach(st, 60000)).toMatchObject({ reached: false });
    expect(reach(st, 3000).rows).toEqual([]);
  }, 30000);
  it('가진 마력핵만큼 비용이 줄고, 모자란 만큼만 산다', () => {
    const own = (a: number, b: number, plenty: number[] = []) => ({ ...st, mat: { ...st.mat, own: [0, 0, 0, 0, 0, a, b], plenty } });
    const cost = (s: typeof st) => first(s, 'm2').cost; // 목걸이 5→6위상, 평균 47번
    expect(cost(st) - cost(own(300, 0))).toBeCloseTo(300 * 259, 3);
    expect(cost(own(9999, 0))).toBe(47000);
    expect(cost(own(0, 0, [5]))).toBe(47000);
    expect(applyCandidate(own(500, 0), first(own(500, 0), 'm2')).mat.own[5]).toBe(30);
    const r = spend(own(300, 0), 1000000);
    const used = r.rows.flatMap((x) => /귀속 (\d+)개/.exec(x.detail ?? '')?.[1] ?? []).reduce((n, x) => n + +x, 0);
    expect(used).toBe(300);
    expect(r.saved).toBeCloseTo(300 * 259, 3);
    // 넉넉하면 같은 골드로 더 오른다
    expect(spend(own(0, 0, [5, 6]), 1000000).cp).toBeGreaterThan(r.cp);
  });
  it('골드가 많이 남으면 남는 골드와 다음으로 싼 것을 알려 준다', () => {
    // 보석 하나만 남은 캐릭터
    const last = { ...st, h: { ...st.h, nopol: true, bad: [0, 1, 2, 3, 4, 5, 6, 7], ref: st.h.ref.map(() => 25), eng: [], gem: [11], m: { gem: { 11: 1000000, 12: 5000000 }, book: {} } } };
    const r = spend(last, 500000);
    expect(r.rows).toEqual([]);
    expect(r.left).toEqual({ gold: 500000, next: { name: '보석 1개 11→12레벨', cost: 1000000 } });
    expect(spend(last, 5000000).left).toEqual({ gold: 4000000, next: undefined });
    expect(spend(st, 1000000).left).toBeUndefined();
  });
  it('골드가 없으면 빈 조합이다', () => expect(spend(st, 0)).toMatchObject({ rows: [], cost: 0, cp: 3000 }));
});
