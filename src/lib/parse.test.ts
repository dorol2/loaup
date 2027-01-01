import { describe, expect, it } from 'vitest';
import { OPTION_NAMES, SUPPORT_BASE } from './data';
import { parseGems, parseGrid, parseInfusion, parsePolish, parseRoster } from './parse';

const tip = (...lines: string[]) => JSON.stringify({ Element_000: { value: '힘 +12000' }, Element_001: { value: { a: '<FONT>마력 주입</FONT>', b: lines.join('<BR>') } } });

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

it('연마와 아크 그리드 효과를 읽는다', () => {
  const t = JSON.stringify({ a: { value: '장비 연마 5단계' }, b: { value: { x: '<FONT>연마 효과</FONT>', y: '[1] 무기 공격력 +0.30%<BR>기본 공격력 +1,200<BR>민첩 +3,900<BR>극대화 +15' } }, c: { value: { x: '마력 주입', y: '5위상<BR>스킬 위력 +0.80%' } } });
  expect(parsePolish(t).map((x) => [x.name, x.value, x.pct])).toEqual([['무기 공격력', 0.3, true], ['기본 공격력', 1200, false], ['힘·민첩·지능', 3900, false], ['극대화', 15, false]]);
  expect(parseGrid({ Effects: [{ Name: '보스 피해', Tooltip: '보스에게 주는 피해 <FONT>+4.87%</FONT>' }] })[0]).toMatchObject({ name: '보스 피해', value: 4.87 });
  expect([parsePolish('{}'), parseGrid(null)]).toEqual([[], []]);
});

describe('원정대', () => {
  it('아이템 레벨이 높은 순으로 읽는다', () => {
    const raw = [{ CharacterName: '부캐', ServerName: '루페온', CharacterClassName: '바드', ItemAvgLevel: '1,640.00' }, { CharacterName: '본캐', ServerName: '루페온', CharacterClassName: '소서리스', ItemAvgLevel: '1,800.83' }];
    expect(parseRoster(raw).map((x) => [x.name, x.itemLevel])).toEqual([['본캐', 1800.83], ['부캐', 1640]]);
    expect(parseRoster(null)).toEqual([]);
  });
});
