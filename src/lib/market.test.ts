import { describe, expect, it } from 'vitest';
import { type MarketRow } from './api/market';
import { addSearch, MAX_ITEMS, MAX_SEARCHES, refreshed, toggleItem } from './market';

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

it('최근 검색은 새 것이 앞에 오고, 같은 이름은 하나만, 10개까지 남는다', () => {
  let list: string[] = [];
  for (let i = 0; i < 12; i++) list = addSearch(list, 'n' + i);
  expect(list).toHaveLength(MAX_SEARCHES);
  expect([list[0], list.at(-1)]).toEqual(['n11', 'n2']);
  expect(addSearch(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
});
