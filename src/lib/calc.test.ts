import { describe, expect, it } from 'vitest';
import { goalTable, triesToNextPhase } from './infusion';
import { parseGems, parseInfusion } from './parse';
import { candidates } from './recommend';
import { characterOf, isEdited, loadState, resetCharacter, withCharacter } from './state';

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
