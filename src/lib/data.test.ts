import { expect, it } from 'vitest';
import { RAID_CUTS, nextGoal } from './data';

it('목표는 다음 레이드 컷으로 잡는다', () => {
  expect(RAID_CUTS.map(([x]) => x)).toEqual(RAID_CUTS.map(([x]) => x).sort((a, b) => a - b));
  expect([0, 999, 1000, 6899, 7910.23].map(nextGoal)).toEqual([1000, 1000, 1250, 6900, 8800]);
  expect(nextGoal(8800)).toBe(9500);
  expect(nextGoal(12004)).toBe(13000);
});
