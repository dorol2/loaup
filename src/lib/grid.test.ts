import { describe, expect, it } from 'vitest';
import { CORE_NAMES, corePower, gemSwap, parseCores } from './grid';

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
