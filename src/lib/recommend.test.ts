import { describe, expect, it } from 'vitest';
import { GRADE_PROB, KIND_PROB, PHASE_STEP, phaseNeed, phaseRates } from './data';
import { infuseUntil, lineValue } from './infusion';
import { GEAR } from './polish';
import { marginal, refineGain } from './power';
import { applyCandidate, bestScroll, calibrate, candidates, expectedPower, grouped, keepPlan, SCROLL_SLOTS, scrollOffers, undoLast } from './recommend';
import { first, st, STEP } from './sample';
import { characterOf, isEdited, resetCharacter, withCharacter } from './state';

describe('추천 순서', () => {
  it('1%당 골드가 싼 순서로 나온다', () => {
    const rate = candidates(st).filter((x) => x.gain > 0 && x.cost > 0).map((x) => x.cost / x.gain);
    expect(rate).toEqual([...rate].sort((a, b) => a - b));
  });
});

describe('적용, 순서, 맞추기', () => {
  it('적용하면 다음 단계로 바뀌고 되돌리면 처음과 같다', () => {
    const start = { ...st, h: { ...st.h, art: [30, 0, 0, 0, 0, 0, 0, 0] }, mat: { ...st.mat, own: [500, 0, 0, 0, 0] } };
    const one = applyCandidate(start, first(start, 'r0'));
    expect([one.h.ref[0], one.h.art[0], one.mat.own[0], one.h.plan.length]).toEqual([19, 0, 0, 1]);
    expect(one.h.cp).toBeCloseTo(3000 * STEP, 5);
    const two = applyCandidate(one, first(one, 'm0'));
    expect(two.s[0][0]).toBe(6);
    expect(undoLast(undoLast(two))).toEqual(start);
    const reset = resetCharacter(two);
    expect([isEdited(reset), reset.h.art[0], reset.mat.own[0], reset.h.plan.length]).toEqual([false, 30, 500, 0]);
  });
  it('위상이 내려가는 주문서는 당장 올라도 추천하지 않는다', () => {
    const low = SCROLL_SLOTS.flatMap((i) => scrollOffers(st, i)).filter((x) => x.drop && x.gain > 0 && x.cost);
    expect(low.length).toBeGreaterThan(0);
    expect(SCROLL_SLOTS.every((i) => !bestScroll(scrollOffers(st, i))?.drop)).toBe(true);
  });
  it('같은 슬롯의 주입과 주문서를 한 묶음으로 모은다', () => {
    const groups = grouped(st);
    expect(groups.flat().map((x) => x.id).sort()).toEqual(candidates(st).map((x) => x.id).sort());
    const pairs = groups.filter((g) => g.length > 1);
    expect(pairs.length).toBeGreaterThan(0);
    for (const g of pairs) expect(new Set(g.map((x) => x.kind))).toEqual(new Set(['마력 주입', '주문서']));
  });
  it('게임에서 본 증가로 같은 종류를 맞춘다', () => {
    const next = calibrate(st, first(st, 'r2'), 9);
    expect((first(next, 'r2').gain / 100) * 3000).toBeCloseTo(9, 6);
    expect(first(next, 'r3').source).toBe('실측 반영');
    expect(first(next, 'r0').gain).toBe(refineGain(st.h.ref, 0));
  });
});

describe('예상 전투력', () => {
  const now = characterOf(st);
  const up = { ...now, ref: now.ref.map((x, i) => (i === 0 ? x! + 1 : x)) };
  it('고치는 중에도 단계 하나만큼 오르고, 안 고치면 그대로다', () => {
    expect(expectedPower(st, now)).toEqual({ from: 3000, to: 3000 });
    expect(expectedPower(st, up).to).toBeCloseTo(3000 * STEP, 5);
    expect(expectedPower(st, { ...up, cp: 4000 }).to).toBeCloseTo(4000 * STEP, 5);
  });
  it('고친 뒤 추천을 적용하면 둘 다 더하고, 기준으로 삼으면 그 값이 남는다', () => {
    const edited = withCharacter(st, up);
    const x = candidates(edited).find((c) => c.id.startsWith('r2') && c.cost > 0)!;
    const both = applyCandidate(edited, x);
    const total = 3000 * STEP * (1 + x.gain / 100);
    expect(expectedPower(both).from).toBe(3000);
    expect(expectedPower(both).to).toBeCloseTo(total, 5);
    const kept = keepPlan(both);
    expect(kept.h.cp).toBeCloseTo(total, 5);
    expect(isEdited(kept)).toBe(false);
  });
});

describe('주문서', () => {
  const slot = [5, 0, 4, 1, 5]; // 4등급 주문서와 같다
  const at = (s: number[]) => ({ ...st, s: st.s.map((x, i) => (i === 2 ? s : x)) });
  it('이미 가진 것과 같은 주문서는 0, 윗등급은 오르고 아랫등급은 내려간다', () => {
    const gain = scrollOffers(at(slot), 2).map((x) => x.gain);
    expect(gain[3]).toBeCloseTo(0, 9);
    expect([gain[0] > gain[1], gain[1] > gain[2], gain[2] > 0, gain[4] < 0, gain[5] < gain[4]]).toEqual([true, true, true, true, true]);
  });
  it('거래소 가격으로 계산하고, 적용하면 그 슬롯이 주문서 값으로 바뀐다', () => {
    const slotted = at([1, 5000, 20, 20, 20]);
    const now = { ...slotted, base: characterOf(slotted), sc: { price: { 목걸이4: 200000 } } };
    expect(scrollOffers(now, 2).map((x) => x.cost)).toEqual([0, 0, 0, 200000, 0, 0]);
    const x = candidates(now).find((c) => c.id.startsWith('s2-'))!;
    expect([x.name, x.cost]).toEqual(['목걸이에 4등급 주문서', 200000]);
    expect(applyCandidate(now, x).s[2]).toEqual(slot);
    expect(expectedPower(applyCandidate(now, x)).to).toBeCloseTo(3000 * (1 + x.gain / 100), 5);
  });
  it('직접 주입 평균은 규칙대로 굴린 모의실험과 같다', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = (a: number[]) => { let r = rnd(), i = 0; while (i < a.length - 1 && (r -= a[i]) >= 0) i++; return i; };
    const e = { ...marginal(st), mod: 0 };
    const line = () => pick(KIND_PROB) * 5 + pick(GRADE_PROB);
    const v = Array.from({ length: 12 }, (_, p) => Array.from({ length: 25 }, (_, id) => lineValue(e, 'a', id, p)));
    const power = (p: number, l: readonly number[]) => l.reduce((s, id) => s + v[p][id], 0) + PHASE_STEP.a * e.ps! * p;
    for (const [phase, target] of [[3, [3, 1, 5]], [5, [4, 1, 5]]] as const) {
      const goal = power(phase, target) - 1e-9;
      let total = 0;
      const N = 10000;
      for (let k = 0; k < N; k++) {
        let p = 1, xp = 4000, own: readonly number[] = [20, 20, 20];
        while (power(p, own) < goal) {
          total++;
          const roll = [line(), line(), line()];
          if (power(p, roll) > power(p, own)) own = roll;
          if (p === 11) continue;
          const [rate, gain] = phaseRates(p);
          xp += gain;
          if (rnd() < rate || xp >= phaseNeed(p)) { p++; xp = 0; }
        }
      }
      expect(Math.abs(infuseUntil(e, 'a', [1, 4000, 20, 20, 20], phase, [...target]).tries / (total / N) - 1)).toBeLessThan(0.03);
    }
  });
});

describe('연마 추천', () => {
  const geared = { ...st, h: { ...st.h, gear: GEAR.map(() => ({ g: '전설', lv: 1770 })) } };
  it('연마가 추천에 들어가고, 적용과 되돌리기가 되고, 끄면 빠진다', () => {
    const rows = candidates(geared).filter((x) => x.kind === '연마' && x.apply && x.id !== 'polish');
    expect(rows).toHaveLength(16);
    const weapon = rows.find((x) => x.name === '무기 연마 4→5단계')!;
    expect([weapon.cost, weapon.tag]).toEqual([2500, '드롭']);
    const next = applyCandidate(geared, weapon);
    expect(next.h.gear[0]!.lv).toBe(1775);
    expect(candidates(next).some((x) => x.name.startsWith('무기 연마'))).toBe(false);
    expect(undoLast(next).h.gear[0]!.lv).toBe(1770);
    expect(candidates({ ...geared, h: { ...geared.h, nopol: true } }).some((x) => x.kind === '연마')).toBe(false);
  });
});
