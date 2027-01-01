import { expect, it } from 'vitest';
import { toggleFavorite, visit } from './people';

it('즐겨찾기는 앞에 남고 최근 목록은 다섯 명까지다', () => {
  let list = toggleFavorite(visit([], '가'), '가');
  for (const n of '나다라마바사') list = visit(list, n);
  expect(list.map((x) => x.name).join('')).toBe('가사바마라다');
  expect(visit(list, '가')).toBe(list);
  expect(toggleFavorite(list, '가')[0]).toEqual({ name: '가', fav: false });
});
