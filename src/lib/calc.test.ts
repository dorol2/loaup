import { addSearch, MAX_SEARCHES, MAX_ITEMS, refreshed, toggleItem } from './market';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundEnv, goalTable, infuseCost, infuseUntil, lineValue, planBudget, rankSlots, triesToNextPhase } from './infusion';
import { ENGRAVING_BASE, GEM_GAIN, GRADE_PROB, KIND_PROB, OPTION_NAMES, PHASE_STEP, POLISH, SUPPORT_BASE, phaseNeed, phaseRates } from './data';
import { effects } from './effects';
import { guessStat, infusionRatio, marginal, refineGain, refineRatio } from './power';
import { CORE_NAMES, corePower, gemSwap, parseCores } from './grid';
import { GEAR, amount, gearGain, gearLines, gearRatio, itemLevel, polishEffects, parseBonus, parseItemLevel, readGear } from './polish';
import { toggleFavorite, visit } from './people';
import { dayRows, dayTicks, hourTicks, kstDay, kstTime, priceTicks, segments, timeRows, versusWeek } from './history';
import { searchItems, sortRows, type MarketRow } from './api';
import { parseGems, parseGrid, parseInfusion, parsePolish, parseRoster } from './parse';
import { SCROLL_SLOTS, applyCandidate, bestScroll, grouped, calibrate, candidates, expectedPower, keepPlan, routeTo, scrollOffers, undoLast } from './recommend';
import { reach, spend } from './spend';
import { refinePlan, refineRange } from './refine';
import { characterOf, isEdited, loadState, memoOf, resetCharacter, withCharacter, withMemo } from './state';

const st = loadState(); // 저장소가 없으면 예시 상태
const STEP = 1 + refineGain(st.h.ref, 0) / 100; // 예시 캐릭터의 무기 18→19단계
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
  // 2026-12-30 바드의 실제 장비에 표시된 수치와 등급
  it.each([
    ['a', 5, [0.27, 0.08], [0.04], [4, 1, 5]], ['a', 1, [], [0.12, 0.05, 0.04], [8, 7, 6]], ['a', 3, [0.15, 0.06], [0.03], [3, 1, 5]],
    ['b', 7, [0.95, 0.34, 0.2], [], [4, 2, 0]], ['a', 11, [0.1, 0.15], [0.3], [0, 2, 8]], ['a', 11, [0.42], [0.1, 0.12], [4, 6, 7]],
  ] as const)('서포터의 지원 옵션 등급을 읽는다 (%s, %i위상)', (kind, phase, power, damage, lines) => {
    const text = tip(`${phase}위상`, ...power.map((v) => `스킬 위력 지원 +${v.toFixed(2)}%`), ...damage.map((v) => `스킬 피해 지원 +${v.toFixed(2)}%`));
    expect(parseInfusion(text, kind)).toEqual({ phase, lines, sup: true });
  });
  it('서포터의 모든 위상과 등급이 서로 헷갈리지 않는다', () => {
    for (const kind of ['a', 'b'] as const) for (const k of [0, 1]) for (let p = 1; p < 12; p++) for (let g = 0; g < 5; g++) {
      const v = (Math.floor(SUPPORT_BASE[kind][k][g] * (1 + 0.15 * (p - 1)) * 100 + 1e-6) / 100).toFixed(2);
      expect(parseInfusion(tip(`${p}위상`, `${OPTION_NAMES[k]} 지원 +${v}%`, '물리 방어력 +290', '최대 마나 +12'), kind)?.lines[0]).toBe(k * 5 + g);
    }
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
    expect([b.h.my.length, b.e.stat]).toEqual([0, guessStat(a.e.atk)]);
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
    expect(one.h.cp).toBeCloseTo(3000 * STEP, 5);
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
    const sure = routeTo({ ...st, h: { ...st.h, hide: ['천장', '확률', '드롭'] } }, 3300);
    expect(sure.rows.every((x) => x.tag === '확정')).toBe(true);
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
  it('주문서로 덮어쓸 슬롯에는 그 전에 돈을 쓰지 않는다', () => {
    const slot = (name: string) => /^(.*?)(?:에 \d등급 주문서| \d+→\d+위상)$/.exec(name)?.[1];
    // 주입 재료가 싸면 주입이 먼저 뽑혀, 나중에 주문서로 덮는 경우가 생긴다
    for (const start of [st, ...[0.02, 0.1, 0.3].map((k) => ({ ...st, e: { ...st.e, pa: st.e.pa * k, pb: st.e.pb * k, pc: st.e.pc * k } }))]) for (const k of [1.1, 1.2, 1.4]) {
      const r = routeTo(start, st.h.cp * k);
      const scrolls = r.rows.filter((x) => x.name.endsWith('주문서'));
      for (const x of scrolls) expect(r.rows.slice(0, r.rows.indexOf(x)).some((y) => slot(y.name) === slot(x.name))).toBe(false);
      expect(r.rows.reduce((n, x) => n + x.cost, 0)).toBeCloseTo(r.cost, 3);
      expect(r.rows.at(-1)!.cp).toBeCloseTo(r.cp, 6);
    }
  }, 30000);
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

describe('효과 합계', () => {
  it('2부 캐릭터의 옵션 합계와 같다', () => {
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

/** 2026-12-30 시뮬레이터에서 옵션을 하나씩 바꿔 읽은 예상 전투력 */
describe('시뮬레이터와 비교', () => {
  const make = (cp: number, atk: number, slots: number[][]) => {
    const c = { ...characterOf(st), cp, bad: [], gem: [...Array(9).fill(10), 9, 9], s: slots };
    const e = { ...st.e, atk, stat: guessStat(atk) };
    return { c, e, predict: (s: number[][]) => cp * infusionRatio(e, { ...c, s }, c) };
  };
  const acc = [5, 0, 4, 1, 5];
  const high = make(12004.22, 957771, [[5, 0, 20, 20, 9], [8, 0, 4, 8, 6], acc, acc, acc, acc, acc, [5, 0, 20, 4, 2]]);
  const ring = [3, 0, 3, 1, 5];
  const ear = [1, 0, 8, 7, 6];
  const low = make(7604.2, 713266, [[1, 0, 5, 4, 15], [2, 0, 2, 1, 0], ring, ear, ear, ring, ring, [1, 0, 5, 20, 3]]);
  const necklace = (s: number[][], id: number) => s.map((x, i) => (i === 2 ? [...x.slice(0, 4), id] : x));
  const phase = (s: number[][], p: number) => s.map((x) => [p, ...x.slice(1)]);
  const top = (s: number[][]) => s.map((x) => [x[0], x[1], ...x.slice(2).map((id) => Math.floor(id / 5) * 5 + 4)]);

  it.each([[6, 12009.22], [7, 12014.22], [8, 12051.21], [9, 12072.2], [4, 12100.19], [14, 12034.29], [19, 12016.47], [20, 11992.22]])(
    '전투력 12,004의 목걸이 셋째 줄을 %i번 옵션으로', (id, expected) => expect(Math.abs(high.predict(necklace(high.c.s, id)) - expected)).toBeLessThan(1));
  it.each([[9, 7641.88], [4, 7656.95], [10, 7601.31], [14, 7622.52], [19, 7611.31]])(
    '전투력 7,604의 목걸이 셋째 줄을 %i번 옵션으로', (id, expected) => expect(Math.abs(low.predict(necklace(low.c.s, id)) - expected)).toBeLessThan(1));
  it('전체를 한꺼번에 바꿔도 0.2% 안에서 맞는다', () => {
    const s = high.c.s;
    const pairs = [
      [high.predict(phase(s, 1)), 10802.11], [high.predict(phase(s, 11)), 13329.62], [high.predict(top(phase(s, 11))), 15011.83],
      [low.predict(phase(necklace(low.c.s, 4), 11)), 9119.13],
    ];
    for (const [ours, expected] of pairs) expect(Math.abs(ours / expected - 1)).toBeLessThan(0.002);
  });
  it('추천에 쓰는 한 줄 값도 같은 식에서 나온다', () => {
    const now = { ...withCharacter(st, high.c), e: high.e };
    const gain = (lineValue(marginal(now), 'a', 4, 5) - lineValue(marginal(now), 'a', 5, 5)) / 100;
    expect(12004.22 * (1 + gain)).toBeCloseTo(12100, -1);
  });
  // 슬레이어(전투력 6,214.63)는 마력 주입 식과 재련 증가량을 만들 때 쓰지 않은 캐릭터다
  it('다른 직업도 전체 변경의 증가분이 2% 안에서 맞는다', () => {
    const x = make(6214.63, 564489, [[2, 0, 1, 20, 1], [10, 0, 4, 8, 2], ear, ear, ear, ear, ear, [1, 0, 18, 7, 2]]);
    const grade = (s: number[][], g: number) => s.map((l) => [l[0], l[1], ...l.slice(2).map((id) => (id === 20 ? 20 : Math.floor(id / 5) * 5 + g))]);
    for (const [s, expected] of [[phase(x.c.s, 11), 7024.09], [grade(x.c.s, 4), 6893.7], [grade(x.c.s, 0), 5726.06], [grade(phase(x.c.s, 11), 4), 8446.42]] as const)
      expect(Math.abs((x.predict(s) - 6214.63) / (expected - 6214.63) - 1)).toBeLessThan(0.02);
  });
  // 바드(전투력 6,007.57)의 목걸이를 11위상으로 올리고 셋째 줄을 바꾼 값. 식을 만들 때 쓰지 않은 캐릭터다
  it('서포터도 같은 식으로 맞는다', () => {
    const x = make(6007.57, 570116, [[1, 0, 20, 9, 7], [7, 0, 4, 2, 0], acc, ear, ear, ring, ring, [3, 0, 3, 10, 15]]);
    x.c.sup = true;
    for (const [id, expected] of [[5, 6075.97], [6, 6079.61], [7, 6083.77], [8, 6113.39], [9, 6130.54], [0, 6084.81], [2, 6096.76], [4, 6152.89], [14, 6111.31], [19, 6090.85], [20, 6065.57]])
      expect(Math.abs(x.predict(x.c.s.map((s, i) => (i === 2 ? [11, 0, 4, 1, id] : s))) - expected)).toBeLessThan(4);
    const shown = effects(x.c, []).rows;
    expect(shown.find((r) => r.name === '스킬 위력 지원')!.total).toBeCloseTo(2.41, 2);
    expect(shown.find((r) => r.name === '스킬 피해 지원')!.total).toBeCloseTo(1.16, 2);
  });
  const tea = { cp: 12004.22, ref: [25, 25, 21, 21, 21, 21, 21, 21] };
  const green = { cp: 7604.2, ref: [20, 23, 19, 19, 19, 19, 19, 9] };
  const taro = { cp: 6214.63, ref: [16, 20, 15, 15, 15, 15, 15, 5] };
  it.each([
    [tea, 0, 0, 10648.67], [tea, 0, 10, 11036.77], [tea, 0, 11, 11079.78], [tea, 1, 15, 11261.43], [tea, 0, 20, 11574.64], [tea, 0, 24, 11913.14],
    [tea, 2, 0, 11669.26], [tea, 7, 0, 11669.26], [tea, 2, 6, 11743.13], [tea, 2, 15, 11874.18], [tea, 2, 16, 11893.41], [tea, 2, 19, 11955.65], [tea, 2, 22, 12032.05], [tea, 4, 25, 12120.6],
    [green, 0, 21, 7660.39], [green, 2, 20, 7619.3],
    [taro, 0, 17, 6253.4], [taro, 0, 25, 6647.52], [taro, 0, 0, 5789.11], [taro, 7, 6, 6222.96], [taro, 7, 25, 6461.99],
  ])('재련 증가분이 5%% 안에서 맞는다 (%o, 부위 %i를 %i단계로)', ({ cp, ref }, part, to, expected) => {
    const ours = cp * refineRatio(ref.map((lv, i) => (i === part ? to : lv)), ref) - cp;
    expect(Math.abs(ours / (expected - cp) - 1)).toBeLessThan(0.05);
  });
  it('보석과 각인의 증가가 맞는다', () => {
    for (const [lv, from, to] of [[7, 5176.1, 5521.78], [8, 5521.78, 5893.16], [9, 5893.16, 6287.03], [10, 6287.03, 6708.3], [11, 6708.3, 6990.45], [9, 11394.22, 12141.57], [10, 12141.57, 12940.83], [11, 12940.83, 13474.67]])
      expect(Math.abs((1 + GEM_GAIN[lv] / 100) ** 11 / (to / from) - 1)).toBeLessThan(0.0015);
    // [지금 단계 합, 바뀐 단계, 지금 전투력, 바뀐 전투력]
    for (const [n, d, from, to] of [[11, -1, 6214.63, 6176.81], [11, -4, 6214.63, 6063.36], [11, -6, 6214.63, 5987.73], [4, 1, 6214.63, 6254.13], [4, 7, 6214.63, 6491.13], [4, -1, 12004.22, 11928.91]])
      expect(Math.abs(d / (ENGRAVING_BASE + n) / (to / from - 1) - 1)).toBeLessThan(0.02);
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

describe('젬 비교', () => {
  const base = { core: 0, grade: '유물', point: 17, will: 15, used: 15 };
  const fx = (o: Record<string, number>) => Object.entries(o).map(([name, value]) => ({ src: '아크 그리드' as const, name, value, pct: true }));
  const gem = (t: number, a: number, b: number, p = 5, w = 4) => ({ t, w, p, lv: [a, b] as [number, number] });

  it('시뮬레이터의 딜러 젬 효과와 맞는다', () => {
    const now = fx({ 공격력: 3.25, '추가 피해': 3.47, '보스 피해': 0.21 });
    expect(gemSwap({ ...base, from: gem(0, 0, 0), to: gem(0, 5, 0) }, now).gain).toBeCloseTo((6230.63 / 6214.63 - 1) * 100, 1);
    expect(gemSwap({ ...base, from: gem(0, 0, 0), to: gem(0, 0, 5) }, now).gain).toBeCloseTo((6255.31 / 6230.63 - 1) * 100, 1);
    expect(gemSwap({ ...base, from: gem(1, 0, 0), to: gem(1, 0, 5) }, now).gain).toBeCloseTo((6289.02 / 6255.31 - 1) * 100, 1);
  });
  it('시뮬레이터의 서포터 젬 효과와 맞는다', () => {
    const now = fx({ 낙인력: 9.33, '아군 피해 강화': 1.73 });
    const g = (from: ReturnType<typeof gem>, to: ReturnType<typeof gem>) => gemSwap({ ...base, from, to }, now, true).gain;
    expect(g(gem(0, 0, 0), gem(0, 5, 0))).toBeCloseTo((6030.04 / 6007.57 - 1) * 100, 2);
    expect(g(gem(0, 0, 0), gem(0, 0, 5))).toBeCloseTo((6045.68 / 6030.04 - 1) * 100, 2);
    expect(g(gem(1, 0, 0), gem(1, 0, 5))).toBeCloseTo((6077.59 / 6045.68 - 1) * 100, 2);
  });
  it('시뮬레이터의 코어 포인트별 전투력과 맞는다', () => {
    const check = (zero: number, core: number, rows: [string, number, number][], sup = false) =>
      rows.forEach(([grade, p, cp]) => expect(Math.abs(zero * (1 + corePower(core, grade, p, sup) / 100) - cp)).toBeLessThan(2));
    check(5850.25, 0, [['유물', 10, 5938.01], ['유물', 14, 6084.26], ['유물', 17, 6289.02], ['유물', 20, 6318.27], ['고대', 17, 6347.53]]);
    check(6008.43, 2, [['유물', 10, 6068.51], ['유물', 14, 6158.64], ['유물', 17, 6278.81], ['유물', 18, 6289.02]]);
    check(6113.74, 3, [['유물', 10, 6144.31], ['유물', 14, 6174.87], ['유물', 17, 6278.81], ['고대', 17, 6339.95]]);
    check(5654.38, 0, [['유물', 10, 5737.14], ['유물', 14, 5875.09], ['유물', 17, 6068.21], ['유물', 18, 6077.59]], true);
    check(5519.8, 3, [['유물', 17, 5654.38]], true);
    check(5064.87, 5, [['고대', 10, 5077.75], ['고대', 14, 5101.69], ['고대', 17, 5212.67], ['고대', 18, 5220.85], ['고대', 19, 5229.53]], true);
  });
  it('의지력이 넘치면 낄 수 없다고 하고 포인트 단계가 내려가면 손해로 본다', () => {
    const r = gemSwap({ ...base, from: gem(0, 1, 1, 5, 3), to: gem(0, 5, 5, 4, 5) }, []);
    expect(r).toMatchObject({ point: 16, used: 17, fits: false, crossed: true });
    expect(r.gain).toBeLessThan(-2);
  });
  // 2026-12-30 전투정보실에 나온 툴팁의 모양 그대로다
  it('실제 툴팁을 읽는다', () => {
    const part = (a: string, b: string) => ({ type: 'ItemPartBox', value: { Element_000: `<FONT COLOR='#A9D0F5'>${a}</FONT>`, Element_001: b } });
    const core = JSON.stringify({ Element_000: { value: "<P ALIGN='CENTER'>질서의 해 코어 : 예측불가</P>" }, Element_001: { value: { leftStr0: '<FONT>유물 아크 그리드 코어</FONT>' } }, Element_003: part('코어 타입', '질서 - 해'), Element_004: part('코어 공급 의지력', '<FONT>15</FONT> 포인트') });
    const gem = JSON.stringify({ Element_000: { value: '질서의 젬 : 안정' }, Element_004: part('젬 기본 정보', '젬 타입 : 질서<BR>젬 포인트 : 15'), Element_005: part('젬 효과', '필요 의지력 : <FONT>3</FONT> (기본 값 8 – 의지력 효율 5 )<BR>질서 포인트 : <FONT>2</FONT><BR>[낙인력] Lv.5<BR>낙인력 +0.83%<BR>[공격력] Lv.3<BR>공격력 +0.16%') });
    const raw = { Slots: [{ Name: '질서의 해 코어 : 예측불가', Point: 17, Tooltip: core, Gems: [{ Tooltip: gem }] }] };
    expect(parseCores(raw)[0]).toEqual({ k: 0, g: '유물', p: 17, w: 15, gems: [{ t: 0, w: 3, p: 2, lv: [3, 0] }] });
    expect(parseCores(raw, true)[0].gems[0]!.lv).toEqual([5, 0]);
    expect(parseCores({ Slots: [{ ...raw.Slots[0], Tooltip: core.replace('>15<', '>16<') }] })[0].w).toBe(16);
  });
  it('코어와 젬 툴팁을 읽고, 모르는 모양이면 젬을 비운다', () => {
    const tip = JSON.stringify({ a: { value: '<FONT>질서의 젬 : 안정</FONT>' }, b: { value: { x: '필요 의지력 : <FONT>4</FONT> (기본 8)<BR>질서 포인트 : <FONT>5</FONT>', y: '[<FONT>공격력</FONT>] Lv.3<BR>공격력 +0.16%<BR>[추가 피해] Lv.<FONT>2</FONT>' } } });
    const raw = { Slots: [{ Name: '질서의 해 코어 : 예측불가', Grade: '유물', Point: 17, Tooltip: '{}', Gems: [{ Tooltip: tip }, { Tooltip: '{}' }] }] };
    expect(parseCores(raw)).toEqual([{ k: CORE_NAMES.indexOf('질서의 해'), g: '유물', p: 17, w: 15, gems: [{ t: 0, w: 4, p: 5, lv: [3, 2] }, null] }]);
    expect(parseCores(null)).toEqual([]);
  });
});

describe('연마', () => {
  const gear = (o: Record<string, number>) => GEAR.map(([n]) => ({ g: '전설', lv: o[n] }));
  const at = (n: string) => GEAR.findIndex((x) => x[0] === n);
  const taro = gear({ 무기: 1760, 완갑: 1755, 성물: 1765, 인장: 1765, 투구: 1755, 견갑: 1750, 상의: 1760, 하의: 1750, 장갑: 1750, 허리띠: 1755, 목걸이: 1755, '귀걸이 1': 1775, '귀걸이 2': 1775, '반지 1': 1775, '반지 2': 1755, 팔찌: 1755 });
  const bard = gear({ 무기: 1755, 완갑: 1755, 성물: 1765, 인장: 1760, 투구: 1755, 견갑: 1750, 상의: 1755, 하의: 1750, 장갑: 1750, 허리띠: 1770, 목걸이: 1760, '귀걸이 1': 1760, '귀걸이 2': 1760, '반지 1': 1760, '반지 2': 1760, 팔찌: 1765 });
  it.each([
    [taro, 6214.63, '무기', 1765, 6236.73], [taro, 6214.63, '무기', 1800, 6407.31], [taro, 6214.63, '완갑', 1800, 6424.07], [taro, 6214.63, '투구', 1800, 6287.41],
    [taro, 6214.63, '견갑', 1755, 6222.17], [taro, 6214.63, '상의', 1775, 6233.08], [taro, 6214.63, '허리띠', 1775, 6240.98], [taro, 6214.63, '목걸이', 1800, 6297.5],
    [taro, 6214.63, '귀걸이 1', 1780, 6222.64], [taro, 6214.63, '반지 1', 1800, 6249.48], [taro, 6214.63, '팔찌', 1775, 6246.94], [taro, 6214.63, '인장', 1800, 6375.97], [taro, 6214.63, '성물', 1775, 6258.86],
    [bard, 6007.57, '무기', 1800, 6212.88], [bard, 6007.57, '인장', 1800, 6182.22], [bard, 6007.57, '목걸이', 1800, 6080.51], [bard, 6007.57, '귀걸이 1', 1775, 6029.75],
  ] as const)('시뮬레이터와 증가분이 5%% 안에서 맞는다 (%#: %s)', (g, cp, name, to, expected) => {
    const i = at(name);
    expect(Math.abs((cp * gearGain(g, i, g[i].lv, to)) / 100 / (expected - cp) - 1)).toBeLessThan(0.05);
  });
  it.each([
    ['무기', 1755, 6195.18], ['무기', 1765, 6238.86], ['무기', 1800, 6409.49], ['완갑', 1760, 6237.83], ['완갑', 1775, 6304.26], ['투구', 1775, 6246.97], ['견갑', 1775, 6256.58], ['상의', 1775, 6235.2],
    ['하의', 1755, 6222.9], ['하의', 1775, 6249.24], ['장갑', 1755, 6225.2], ['장갑', 1775, 6261.32], ['허리띠', 1775, 6243.11], ['성물', 1770, 6238.6], ['성물', 1800, 6381.42], ['인장', 1775, 6260.1],
    ['목걸이', 1775, 6251.17], ['귀걸이 1', 1800, 6259.05], ['반지 1', 1800, 6251.61], ['반지 2', 1775, 6241.35], ['팔찌', 1775, 6249.07],
  ] as const)('다른 자료의 증가분과 1%% 안에서 맞는다 (%s %i레벨)', (name, to, expected) => {
    const i = at(name);
    expect(Math.abs((6216.75 * gearGain(taro, i, taro[i].lv, to)) / 100 / (expected - 6216.75) - 1)).toBeLessThan(0.01);
  });
  // 바드 한 캐릭터가 2026-12-30에 장비만 바꾼 뒤 전투정보실의 전투력이 6,007.57에서 6,181.31이 됐다
  it('실제 게임에서 오른 전투력과 맞는다', () => {
    let now = bard.map((x, i) => (['귀걸이 2', '반지 2'].includes(GEAR[i][0]) ? { ...x, lv: 1750 } : x));
    let cp = 6007.57;
    for (const [name, lv] of [['성물', 1770], ['인장', 1775], ['목걸이', 1765], ['귀걸이 1', 1775], ['귀걸이 2', 1775], ['반지 1', 1765], ['팔찌', 1775]] as const) {
      const i = at(name);
      cp *= 1 + gearGain(now, i, now[i].lv, lv) / 100;
      now = now.map((x, j) => (j === i ? { ...x, lv } : x));
    }
    expect(Math.abs(cp - 6181.31)).toBeLessThan(0.5);
  });
  it.each([
    ['무기', 1760, 104363], ['무기', 1755, 101487], ['완갑', 1755, 99516], ['인장', 1765, 101070], ['인장', 1760, 98284], ['성물', 1765, 103154], ['투구', 1755, 141228], ['견갑', 1750, 146916],
    ['상의', 1760, 116522], ['상의', 1755, 113310], ['하의', 1750, 119768], ['장갑', 1750, 164482], ['허리띠', 1755, 123163], ['허리띠', 1770, 133937], ['목걸이', 1755, 160934], ['목걸이', 1760, 165496],
    ['귀걸이 1', 1775, 156098], ['귀걸이 1', 1760, 143542], ['반지 1', 1775, 128551], ['반지 1', 1755, 114953], ['팔찌', 1755, 151081], ['팔찌', 1765, 159767],
  ] as const)('전투정보실의 능력치와 같다 (%s %i레벨)', (name, lv, stat) => expect(Math.abs(amount(at(name), lv) / stat - 1)).toBeLessThan(0.0005));
  it('등급과 아이템 레벨을 읽고 단계로 맞지 않으면 비운다', () => {
    expect(parseItemLevel('{"leftStr2":"<FONT SIZE=\'14\'>아이템 레벨 1,760 (티어 4)</FONT>"}')).toBe(1760);
    const r = readGear([{ type: '무기', grade: '전설', lv: 1760 }, { type: '어깨', grade: '유물', lv: 1775 }, { type: '반지', grade: '전설', lv: 1755 }, { type: '반지', grade: '전설', lv: 1763 }]);
    expect([r[at('무기')], r[at('견갑')], r[at('반지 1')], r[at('반지 2')], r[at('투구')]]).toEqual([{ g: '전설', lv: 1760 }, { g: '유물', lv: 1775 }, { g: '전설', lv: 1755 }, null, null]);
    expect(itemLevel('전설', 5)).toBe(itemLevel('유물', 0));
  });
});

describe('연마 추천과 즐겨찾기', () => {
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
  it('즐겨찾기는 앞에 남고 최근 목록은 다섯 명까지다', () => {
    let list = toggleFavorite(visit([], '가'), '가');
    for (const n of '나다라마바사') list = visit(list, n);
    expect(list.map((x) => x.name).join('')).toBe('가사바마라다');
    expect(visit(list, '가')).toBe(list);
    expect(toggleFavorite(list, '가')[0]).toEqual({ name: '가', fav: false });
  });
});

it('거래소 전체 검색은 매물이 없는 것을 맨 뒤에 둔다', () => {
  const row = (name: string, min: number, grade = '유물') => ({ name, min, grade, yesterday: min }) as MarketRow;
  const names = (s: Parameters<typeof sortRows>[1]) => sortRows([row('가', 0), row('나', 30, '고대'), row('다', 10)], s).map((x) => x.name).join('');
  expect([names('CURRENT_MIN_PRICE ASC'), names('CURRENT_MIN_PRICE DESC'), names('GRADE DESC')]).toEqual(['다나가', '나다가', '나가다']);
});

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

it('연마 효과의 확률 합은 100%이고 수치는 커지는 순서다', () => {
  for (const rows of Object.values(POLISH)) {
    expect(rows.map((x) => x[0]).length).toBe(6);
    expect(rows.reduce((a, x) => a + x[1], 0)).toBe(100);
    for (const [, , v] of rows) expect([...v].sort((a, b) => a - b)).toEqual(v);
  }
});

describe('연마 직접 고치기', () => {
  const all = (lv: number, g = '전설') => GEAR.map(() => ({ g, lv }));
  const st = { ...sampleGeared() };
  function sampleGeared() { const x = loadState(); return { ...x, h: { ...x.h, gear: all(1760), cp: 6000 }, base: { ...characterOf(x), gear: all(1760), cp: 6000 } }; }
  const edit = (i: number, v: { g: string; lv: number; fx?: (number | null)[] }) => ({ ...characterOf(st), gear: st.h.gear.map((x, j) => (j === i ? v : x)) });

  it('한 부위만 고치면 연마 표의 점수와 같다', () => {
    for (const i of [0, 2, 7, 15]) {
      const { from, to } = expectedPower(st, edit(i, { g: '전설', lv: 1765 }));
      expect(to - from).toBeCloseTo((6000 * gearGain(st.h.gear, i, 1760, 1765)) / 100, 6);
    }
    expect(expectedPower(st, edit(0, { g: '전설', lv: 1755 })).to).toBeLessThan(6000);
    expect(isEdited(withCharacter(st, edit(0, { g: '전설', lv: 1765 })))).toBe(true);
  });

  it('못 읽은 부위를 채운 것은 오른 것으로 치지 않는다', () => {
    const base = all(1760).map((x, i) => (i === 0 ? null : x));
    expect(gearRatio(all(1760), base)).toBeCloseTo(1);
    expect(gearRatio(all(1800), base.map(() => null))).toBe(1);
  });

  it('고대 장비의 연마 효과를 읽고 고친다', () => {
    const line = (name: string, value: number, pct = false) => ({ src: '연마' as const, name, value, pct });
    const [weapon] = readGear([{ type: '무기', grade: '고대', lv: 1815, polish: [line('무기 공격력', 0.6, true), line('최대 생명력', 1000), line('극대화', 45)] }]);
    expect(weapon!.fx).toEqual([5, 33, 6]);
    expect(polishEffects([weapon]).map((x) => [x.name, x.value])).toEqual([['무기 공격력', 0.6], ['최대 생명력', 1000], ['극대화', 45]]);
    expect(readGear([{ type: '무기', grade: '고대', lv: 1805 }])[0]!.fx).toEqual([null]);
    expect(gearLines({ g: '고대', lv: 1810, fx: [5] })).toEqual([5, -1]);
    expect(gearLines({ g: '유물', lv: 1800 })).toEqual([]);

    const now = { g: '고대', lv: 1805, fx: [-1] };
    const s2 = { ...st, h: { ...st.h, gear: st.h.gear.map((x, i) => (i ? x : now)) }, base: { ...st.base, gear: st.h.gear.map((x, i) => (i ? x : now)) } };
    const to = (fx: (number | null)[]) => expectedPower(s2, { ...characterOf(s2), gear: s2.h.gear.map((x, i) => (i ? x : { ...now, fx })) }).to;
    expect(to([5])).toBeCloseTo(6000 * 1.003, 6); // 무기 공격력 0.6%의 절반
    for (const id of [-1, 27, 34, 41]) expect(to([id])).toBeCloseTo(6000, 6); // 마나, 생명력, 무력화는 번뜩임이어도 그대로
  });
});

// 2026-12-31 공식 전투정보실에서 본 고대·에스더 장비(김뚜띠, 홀리은가비)
describe('실제 고대 장비', () => {
  const at = (n: string) => GEAR.findIndex((x) => x[0] === n);
  it.each([
    ['무기', 1865, 187707], ['무기', 1825, 150094], ['완갑', 1815, 139177], ['완갑', 1825, 147180], ['성물', 1825, 144265], ['인장', 1815, 133665], ['투구', 1820, 203111], ['견갑', 1815, 211292], ['상의', 1825, 167581],
    ['하의', 1825, 182153], ['장갑', 1825, 250157], ['허리띠', 1820, 177132], ['목걸이', 1815, 225072], ['귀걸이 1', 1825, 206440], ['반지 1', 1820, 165323], ['팔찌', 1820, 217282],
  ] as const)('기본 효과의 능력치가 같다 (%s %i레벨)', (n, lv, stat) => expect(Math.abs(amount(at(n), lv) / stat - 1)).toBeLessThan(0.0003));

  const tip = (stage: number, lines: string, extra = '') =>
    JSON.stringify({ a: { value: { x: '<FONT>기본 효과</FONT>', y: '무기 공격력 +1' } }, b: { value: { x: '추가 효과', y: extra } }, c: { value: { x: `[연마] ${stage}단계`, y: lines } }, d: { value: { x: '에스더 효과', y: '엘라 부여 4 단계 (최종)<BR>※ 연마 단계 증가 시 효과가 증가합니다.' } }, e: { value: '[장비 연마]' } });
  const item = (type: string, grade: string, lv: number, stage: number, lines: string, extra?: string) => {
    const t = tip(stage, lines, extra);
    return { type, grade, lv, bonus: parseBonus(t), polish: parsePolish(t) };
  };
  it('연마 효과와 추가 효과를 모두 읽는다', () => {
    const r = readGear([
      item('무기', '에스더', 1865, 5, '기본 공격력 +600<BR>기본 공격력 +600<BR>무기 공격력 +1.20%<BR>기본 공격력 +600<BR>무기 공격력 +1.20%', '장비 기본 효과 +10.00%'),
      item('완갑', '고대', 1825, 5, '힘 / 민첩 / 지능 +7020<BR>무기 공격력 +0.90%<BR>가호 +45<BR>힘 / 민첩 / 지능 +11700<BR>무기 공격력 +0.64%', '장비 기본 효과 +3.00%'),
      item('성물', '고대', 1825, 5, '기본 공격력 +600<BR>기본 공격력 +600<BR>기본 공격력 +1800<BR>무력화 피해 +0.29%<BR>무기 공격력 +0.72%'),
      item('투구', '고대', 1820, 4, '기본 공격력 +200<BR>기본 공격력 +200<BR>기본 공격력 +360<BR>힘 / 민첩 / 지능 +2340'),
      item('견갑', '고대', 1820, 4, '기본 공격력 +200<BR>기본 공격력 +200<BR>무기 공격력 +0.26%<BR>힘 / 민첩 / 지능 +1820'),
      item('귀걸이', '고대', 1825, 5, '기본 공격력 +200<BR>기본 공격력 +200<BR>숙련도 +15<BR>최대 마나 +7<BR>숙련도 +6'),
    ]);
    expect(r[0]).toEqual({ g: '에스더', lv: 1865, b: 10, fx: [7, 7, 13, 7, 13] });
    expect(r[1]).toEqual({ g: '고대', lv: 1825, b: 3, fx: [18, 6, 6, 20, 10] });
    expect(r[2]!.fx).toEqual([7, 7, 20, 39, 11]);
    expect(r[at('투구')]).toEqual({ g: '고대', lv: 1820, fx: [7, 7, 18, 18] });
    expect(r[at('견갑')]!.fx).toEqual([7, 7, 12, 16]);
    expect(r[at('귀걸이 1')]!.fx).toEqual([7, 7, 6, 25, 1]);
  });
  it('추가 효과는 그 장비의 능력치만 올린다', () => {
    const gear = GEAR.map(() => ({ g: '고대', lv: 1820 }));
    const plus = gear.map((x, i) => (i ? x : { ...x, b: 10 }));
    expect(gearRatio(plus, gear)).toBeCloseTo(1 + gearGain(gear, 0, 1820, 1820, 10) / 100, 9);
    expect(gearGain(plus, 0, 1820, 1825)).toBeGreaterThan(gearGain(gear, 0, 1820, 1825));
    expect(gearGain(plus, 0, 1820, 1820, 0)).toBeLessThan(0);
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

describe('거래소 즐겨찾기', () => {
  const row = (id: string, min = 100): MarketRow => ({ id, code: 1, name: id, grade: '유물', icon: '', bundle: 1, left: null, min, recent: min, yesterday: min });
  it('누르면 뒤에 넣고, 다시 누르면 빼고, 가득 차면 그대로 둔다', () => {
    const two = toggleItem(toggleItem([], row('a')), row('b'));
    expect(two.map((x) => x.id)).toEqual(['a', 'b']);
    expect(toggleItem(two, row('a', 5)).map((x) => x.id)).toEqual(['b']);
    const full = Array.from({ length: MAX_ITEMS }, (_, i) => row('n' + i));
    expect(toggleItem(full, row('z'))).toBe(full);
    expect(toggleItem(full, row('n3'))).toHaveLength(MAX_ITEMS - 1);
  });
  it('이름이 비슷한 다른 물건이 아니라 같은 물건의 시세로 바꾸고, 없으면 매물 없음으로 둔다', () => {
    expect(refreshed(row('a'), [row('ab', 7), row('a', 9)]).min).toBe(9);
    expect(refreshed(row('a'), [row('ab', 7)])).toEqual({ ...row('a', 0) });
  });
});

describe('쓸 골드에 맞춘 조합', () => {
  const first = (s: typeof st, k: string) => candidates(s).find((x) => x.id.startsWith(k) && x.cost > 0)!;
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
    for (const budget of [200000, 1000000, 5000000]) {
      const r = spend(st, budget);
      expect(r.cost).toBeLessThanOrEqual(routeTo(st, r.cp).cost + 1);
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
  it('귀속 재료는 캐릭터마다 따로 남는다', () => {
    const a = { ...st, mat: { ...st.mat, own: [1, 2, 3, 4, 5, 6, 7], plenty: [6] } };
    const other = withMemo(a, null);
    expect([other.mat.own, other.mat.plenty]).toEqual([[0, 0, 0, 0, 0, 0, 0], []]);
    expect(withMemo(other, memoOf(a)).mat).toEqual(a.mat);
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

it('하루 그래프의 눈금은 한국 시간으로 딱 떨어지는 시각이다', () => {
  const at = (t: string) => Date.parse(t + ':00+09:00') / 1000;
  const ticks = hourTicks(at('2026-12-31T04:40'), at('2027-01-01T04:40'), 5);
  expect(ticks.map(kstTime)).toEqual(['06:00', '12:00', '18:00', '00:00']);
  expect(hourTicks(at('2027-01-01T03:10'), at('2027-01-01T04:40'), 5).map(kstTime)).toEqual(['04:00']);
});

it('최근 검색은 새 것이 앞에 오고, 같은 이름은 하나만, 10개까지 남는다', () => {
  let list: string[] = [];
  for (let i = 0; i < 12; i++) list = addSearch(list, 'n' + i);
  expect(list).toHaveLength(MAX_SEARCHES);
  expect([list[0], list.at(-1)]).toEqual(['n11', 'n2']);
  expect(addSearch(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
});

it('임시 저장과 직접 저장이 같은 이름을 쓰지 않는다', () => {
  const read = (glob: Record<string, unknown>) => Object.values(glob).join('\n');
  const code = read(import.meta.glob(['./*.ts', '../*.ts', '!./*.test.ts'], { eager: true, query: '?raw', import: 'default' }));
  const names = (re: RegExp) => [...code.matchAll(re)].map((m) => m[1]);
  const cache = names(/cached<.*?>\('([\w:]+)'/g);
  const saved = names(/store\.set\('([\w:]+)'/g);
  expect(cache.length).toBeGreaterThan(4);
  expect(cache.filter((x) => saved.includes(x))).toEqual([]);
});

describe('거래소 검색 합치기', () => {
  // 분류 1은 250개(1, 3, 5…골드), 분류 2는 30개(2, 4, 6…골드)
  const goods: Record<number, number[]> = { 1: Array.from({ length: 250 }, (_, i) => i * 2 + 1), 2: Array.from({ length: 30 }, (_, i) => i * 2 + 2) };
  let calls = 0;
  let block = 0; // 이 횟수를 넘기면 429
  const mock = () => {
    calls = 0;
    vi.stubGlobal('fetch', async (_: string, o: { body: string }) => {
      if (block && ++calls > block) return { ok: false, status: 429 };
      if (!block) calls++;
      const q = JSON.parse(o.body);
      const all = goods[q.CategoryCode];
      return { ok: true, status: 200, json: async () => ({ TotalCount: all.length, Items: all.slice((q.PageNo - 1) * 10, q.PageNo * 10).map((p) => ({ Id: p, Name: 'x', CurrentMinPrice: p })) }) };
    });
  };
  const find = (codes: number[], name: string, page: number, size?: number) => searchItems('k', codes, name, 'CURRENT_MIN_PRICE ASC', page, size);
  const mins = (r: { rows: { min: number }[] }) => r.rows.map((x) => x.min);
  afterEach(() => { block = 0; vi.unstubAllGlobals(); });

  it('한 분류는 100개씩 나누고, 본 쪽은 다시 부르지 않는다', async () => {
    mock();
    const a = await find([1], 'a', 1);
    expect([a.rows.length, a.total, a.pages, calls]).toEqual([100, 250, 3, 10]);
    const c = await find([1], 'a', 3);
    expect([mins(c)[0], c.rows.length, calls]).toEqual([401, 50, 16 - 1]);
    await find([1], 'a', 1);
    expect(calls).toBe(15);
    expect((await find([1], 'one', 1, 10)).rows.length).toBe(10);
    expect(calls).toBe(16);
  });
  it('전체는 모든 분류를 합친 순서로 나눈다', async () => {
    mock();
    const all = [...goods[1], ...goods[2]].sort((a, b) => a - b);
    const pages = [await find([1, 2], 'b', 1), await find([1, 2], 'b', 2), await find([1, 2], 'b', 3)];
    expect(pages.flatMap(mins)).toEqual(all);
    expect(pages[0].pages).toBe(3);
    expect(calls).toBe(28); // 쪽마다 한 번씩만 불렀다
  });
  it('일부를 못 불러오면 가진 것만 보여 주고 알린다', async () => {
    block = 4;
    mock();
    const r = await find([1], 'c', 1);
    expect([r.rows.length, r.missing]).toEqual([40, true]);
    await expect(find([1], 'c', 2)).rejects.toThrow('한도');
  });
});
