import { describe, expect, it } from 'vitest';
import { boundEnv, goalTable, infuseCost, infuseUntil, planBudget, rankSlots, triesToNextPhase } from './infusion';
import { marginal } from './power';
import { st } from './sample';

const mean = (reforges: number) => goalTable(st.e, 'a', reforges).map((x) => Math.round(x.mean));

describe('마력 주입 계산', () => {
  it('공개된 목표별 평균 횟수와 같다', () => {
    expect(mean(0).slice(1, 4)).toEqual([18, 27, 997]);
    expect(mean(3).slice(1, 4)).toEqual([4, 7, 55]);
  });
  it('1→11위상은 평균 516번', () => {
    let n = 0;
    for (let p = 1; p < 11; p++) n += triesToNextPhase(p);
    expect(n).toBeCloseTo(516.1, 0);
  });
});

describe('귀속 재료로 하는 마력 주입', () => {
  const e = { ...marginal(st), pa: 200, pb: 700, pc: 500, bundle: 1 };
  it('재료 값은 빼고 주입 골드만 든다', () => {
    expect([infuseCost(e, 'a', 2), infuseCost(boundEnv(e), 'a', 2)]).toEqual([4000, 1000]);
    expect([infuseCost(e, 'b'), infuseCost(boundEnv(e), 'b')]).toEqual([10000, 3000]);
  });
  it('목표까지의 횟수는 같고 비용만 줄어든다', () => {
    for (const x of goalTable({ ...e, mod: 3 }, 'a', 3)) {
      expect(x.bound).toBeCloseTo(x.mean * 1000, 6);
      expect(x.cores).toBeCloseTo(x.mean * 10, 6);
      expect(x.cost).toBeCloseTo(x.mean * (3000 + 500 * x.used), 4);
    }
    const u = infuseUntil(e, 'a', [1, 0, 20, 20, 20], 5, [2, 7, 20]);
    expect(u.cost / u.bound).toBeCloseTo(3, 9);
  });
  it('순위와 예산 결과도 귀속 기준으로 낸다', () => {
    const [buy, bound] = [e, boundEnv(e)].map((x) => rankSlots(x, st.s, []));
    for (const x of bound) expect(x.rate).toBeGreaterThan(buy.find((y) => y.slot === x.slot)!.rate);
    expect(planBudget(boundEnv(e), st.s, [], 1e6).gain).toBeGreaterThan(planBudget(e, st.s, [], 1e6).gain);
  });
});
