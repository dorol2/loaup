import { describe, expect, it } from 'vitest';
import { POLISH } from './data';
import { parsePolish } from './parse';
import { amount, GEAR, gearGain, gearLines, gearRatio, itemLevel, parseBonus, parseItemLevel, polishEffects, readGear } from './polish';
import { expectedPower } from './recommend';
import { characterOf, isEdited, loadState, withCharacter } from './state';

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
