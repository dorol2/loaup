import { expect, it } from 'vitest';
import { KEY, KEY_OF } from './store';

it('저장하는 이름이 서로 겹치지 않는다', () => {
  const names = [...Object.values(KEY), ...Object.values(KEY_OF).map((f) => f(''))];
  expect(new Set(names).size).toBe(names.length);
  // 이미 저장해 둔 사람이 있어 바꾸면 안 되는 이름
  expect([KEY.state, KEY.apiKey, KEY.lastCharacter, KEY.people, KEY.marketItems, KEY.marketItemsShown, KEY.marketSearches, KEY_OF.memo('가')])
    .toEqual(['state', 'key', 'last', 'people', 'items', 'itemsShown', 'searches', 'memo:가']);
});
