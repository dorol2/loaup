import { describe, expect, it } from 'vitest';
import { goalTable, triesToNextPhase } from './infusion';
import { effects } from './effects';
import { parseGems, parseGrid, parseInfusion, parsePolish, parseRoster } from './parse';
import { applyCandidate, calibrate, candidates, expectedPower, keepPlan, routeTo, undoLast } from './recommend';
import { refinePlan, refineRange } from './refine';
import { characterOf, isEdited, loadState, memoOf, resetCharacter, withCharacter, withMemo } from './state';

const st = loadState(); // 저장소가 없으면 예시 상태
const mean = (reforges: number) => goalTable(st.e, 'a', reforges).map((x) => Math.round(x.mean));
const tip = (...lines: string[]) => JSON.stringify({ Element_000: { value: '힘 +12000' }, Element_001: { value: { a: '<FONT>마력 주입</FONT>', b: lines.join('<BR>') } } });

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

describe('API 응답 해석', () => {
  it('위상과 옵션 3줄을 읽고 위상 기본 효과는 건너뛴다', () => {
    expect(parseInfusion(tip('11위상', '기본 공격력 +0.78%', '스킬 위력 +0.92%', '스킬 피해 [최상] +1.25%', '물리 방어력 +500'), 'a')).toEqual({ phase: 11, lines: [3, 9, 20] });
  });
  it('줄 수가 모자라면 못 읽음으로 처리한다', () => {
    expect(parseInfusion(tip('3위상', '알 수 없음 +3'), 'b')).toBeNull();
    expect(parseInfusion('', 'b')).toBeNull();
  });
  it('여러 모양의 보석 레벨을 읽는다', () => {
    expect(parseGems([{ DamageGem: { Level: 8 }, HasteGem: null }, { HasteGem: { Name: '<P>7레벨 광휘의 보석</P>' } }]).levels).toEqual([8, 7]);
    expect(parseGems([{ DamageGem: { Foo: 1 } }]).sample).toMatchObject({ gems: 1 });
    expect(parseGems(null).levels).toEqual([]);
  });
});

describe('추천과 직접 고치기', () => {
  it('1%당 골드가 싼 순서로 나온다', () => {
    const rate = candidates(st).filter((x) => x.gain > 0 && x.cost > 0).map((x) => x.cost / x.gain);
    expect(rate).toEqual([...rate].sort((a, b) => a - b));
  });
  it('고친 뒤 원래대로 되돌린다', () => {
    const edited = withCharacter(st, { ...characterOf(st), ref: [25, 25, 25, 25, 25, 25, 25, 25] });
    expect(isEdited(edited)).toBe(true);
    expect(isEdited(resetCharacter(edited))).toBe(false);
  });
});

describe('원정대', () => {
  it('아이템 레벨이 높은 순으로 읽는다', () => {
    const raw = [{ CharacterName: '부캐', ServerName: '루페온', CharacterClassName: '바드', ItemAvgLevel: '1,640.00' }, { CharacterName: '본캐', ServerName: '루페온', CharacterClassName: '소서리스', ItemAvgLevel: '1,800.83' }];
    expect(parseRoster(raw).map((x) => [x.name, x.itemLevel])).toEqual([['본캐', 1800.83], ['부캐', 1640]]);
    expect(parseRoster(null)).toEqual([]);
  });
  it('캐릭터를 오가도 직접 넣은 값이 섞이지 않는다', () => {
    const a = { ...st, e: { ...st.e, stat: 123 }, h: { ...st.h, my: [{ k: '연마', n: '무기', p: 1, c: 1 }] }, s: st.s.map((s) => [s[0], 777, ...s.slice(2)]) };
    const memo = memoOf(a);
    const b = withMemo(a, null);
    expect([b.h.my.length, b.e.stat]).toEqual([0, 1800000]);
    const back = withMemo({ ...b, s: st.s }, memo);
    expect([back.h.my.length, back.e.stat, back.s[0][1]]).toEqual([1, 123, 777]);
  });
});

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

describe('적용, 순서, 맞추기', () => {
  const first = (s: typeof st, k: string) => candidates(s).find((x) => x.id.startsWith(k) && x.cost > 0)!;
  it('적용하면 다음 단계로 바뀌고 되돌리면 처음과 같다', () => {
    const start = { ...st, h: { ...st.h, art: [30, 0, 0, 0, 0, 0, 0, 0] }, mat: { ...st.mat, own: [500, 0, 0, 0, 0] } };
    const one = applyCandidate(start, first(start, 'r0'));
    expect([one.h.ref[0], one.h.art[0], one.mat.own[0], one.h.plan.length]).toEqual([19, 0, 0, 1]);
    expect(one.h.cp).toBeCloseTo(3000 * 1.005, 5);
    const two = applyCandidate(one, first(one, 'm0'));
    expect(two.s[0][0]).toBe(6);
    expect(undoLast(undoLast(two))).toEqual(start);
    const reset = resetCharacter(two);
    expect([isEdited(reset), reset.h.art[0], reset.mat.own[0], reset.h.plan.length]).toEqual([false, 30, 500, 0]);
  });
  it('목표 전투력까지 누적 비용이 늘며 도달한다', () => {
    const r = routeTo(st, 3300);
    expect(r.reached).toBe(true);
    expect(r.rows.at(-1)!.total).toBeCloseTo(r.cost, 3);
    expect(r.rows.every((x, i) => !i || x.total > r.rows[i - 1].total)).toBe(true);
    const sure = routeTo({ ...st, h: { ...st.h, hide: ['천장', '확률'] } }, 3300);
    expect(sure.rows.every((x) => x.tag === '확정')).toBe(true);
  });
  it('게임에서 본 증가로 같은 종류를 맞춘다', () => {
    const next = calibrate(st, first(st, 'r2'), 9);
    expect((first(next, 'r2').gain / 100) * 3000).toBeCloseTo(9, 6);
    expect(first(next, 'r3').source).toBe('실측 반영');
    expect(first(next, 'r0').gain).toBe(0.5);
  });
});

describe('예상 전투력', () => {
  const now = characterOf(st);
  const up = { ...now, ref: now.ref.map((x, i) => (i === 0 ? x! + 1 : x)) };
  it('고치는 중에도 단계 하나만큼 오르고, 안 고치면 그대로다', () => {
    expect(expectedPower(st, now)).toEqual({ from: 3000, to: 3000 });
    expect(expectedPower(st, up).to).toBeCloseTo(3000 * 1.005, 5);
    expect(expectedPower(st, { ...up, cp: 4000 }).to).toBeCloseTo(4000 * 1.005, 5);
  });
  it('고친 뒤 추천을 적용하면 둘 다 더하고, 기준으로 삼으면 그 값이 남는다', () => {
    const edited = withCharacter(st, up);
    const x = candidates(edited).find((c) => c.id.startsWith('r2') && c.cost > 0)!;
    const both = applyCandidate(edited, x);
    const total = 3000 * 1.005 * (1 + x.gain / 100);
    expect(expectedPower(both).from).toBe(3000);
    expect(expectedPower(both).to).toBeCloseTo(total, 5);
    const kept = keepPlan(both);
    expect(kept.h.cp).toBeCloseTo(total, 5);
    expect(isEdited(kept)).toBe(false);
  });
});

describe('효과 합계', () => {
  it('로아와에 표시된 2부 캐릭터의 합계와 같다', () => {
    const acc = [5, 0, 4, 1, 5];
    const c = {
      ...characterOf(st), bad: [], gem: [...Array(9).fill(10), 9, 9],
      s: [[5, 0, 20, 20, 9], [8, 0, 4, 8, 6], acc, acc, acc, acc, acc, [5, 0, 20, 4, 2]],
    };
    const sum = Object.fromEntries(effects(c, []).rows.map((x) => [x.name + (x.pct ? '%' : ''), +x.total.toFixed(2)]));
    expect(sum).toEqual({ '기본 공격력%': 17.22, '스킬 위력%': 9.35, '스킬 피해%': 5.92 });
  });
  it('연마와 아크 그리드 효과를 읽는다', () => {
    const t = JSON.stringify({ a: { value: '장비 연마 5단계' }, b: { value: { x: '<FONT>연마 효과</FONT>', y: '[1] 무기 공격력 +0.30%<BR>기본 공격력 +1,200<BR>민첩 +3,900<BR>극대화 +15' } }, c: { value: { x: '마력 주입', y: '5위상<BR>스킬 위력 +0.80%' } } });
    expect(parsePolish(t).map((x) => [x.name, x.value, x.pct])).toEqual([['무기 공격력', 0.3, true], ['기본 공격력', 1200, false], ['힘·민첩·지능', 3900, false], ['극대화', 15, false]]);
    expect(parseGrid({ Effects: [{ Name: '보스 피해', Tooltip: '보스에게 주는 피해 <FONT>+4.87%</FONT>' }] })[0]).toMatchObject({ name: '보스 피해', value: 4.87 });
    expect([parsePolish('{}'), parseGrid(null)]).toEqual([[], []]);
  });
});
