import { expect, it } from 'vitest';
import { RAID_CUTS, nextGoal, nextGoals } from './data';

it('목표는 다음 레이드 컷으로 잡는다', () => {
  expect(RAID_CUTS.map(([x]) => x)).toEqual(RAID_CUTS.map(([x]) => x).sort((a, b) => a - b));
  expect([0, 999, 1000, 6899, 7910.23].map(nextGoal)).toEqual([1000, 1000, 1250, 6900, 8800]);
  expect([8800, 12004, 16100].map(nextGoal)).toEqual([9600, 12700, 17000]);
});

it('다음 레이드 컷과 나침반 보상 단계를 하나씩 보여 준다', () => {
  const at = (x: number) => nextGoals(x).map((g) => `${g.name} ${g.power}`);
  expect(at(3000)).toEqual(['벨가르딘 하드 3400', '나침반 보상 4단계 4750']);
  expect(at(7910.23)).toEqual(['벨가르딘 나이트메어 8800', '나침반 보상 7단계 9600']);
  expect(at(5800)).toEqual(['나침반 보상 5단계 6100', '세르카 나이트메어 6900']);
  expect(at(10000)).toEqual(['나침반 보상 8단계 12700']);
  expect(at(16100)).toEqual([]);
});
