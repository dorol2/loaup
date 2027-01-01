import type { MarketRow } from './api/market';
import * as store from './store';

/** 즐겨찾기 한 번에 물건마다 한 번씩 찾으므로 중계 서버의 방문자 한도(1분 60회)를 넉넉히 남긴다 */
export const MAX_ITEMS = 20;

/** 즐겨찾는 물건. 마지막으로 본 시세까지 이 브라우저에만 저장한다 */
export const loadItems = (): MarketRow[] => {
  const saved = store.get<MarketRow[]>(store.KEY.marketItems);
  return Array.isArray(saved) ? saved : []; // 한때 다른 값이 덮어쓴 적이 있다
};
export const saveItems = (list: MarketRow[]) => void store.set(store.KEY.marketItems, list);

/** 새로 넣는 물건은 맨 뒤에 둔다. 가득 차면 그대로 둔다 */
export const toggleItem = (list: MarketRow[], row: MarketRow) =>
  list.some((x) => x.id === row.id) ? list.filter((x) => x.id !== row.id) : list.length < MAX_ITEMS ? [...list, row] : list;

/** 다시 찾은 결과로 시세를 바꾼다. 결과에 없는 물건은 거래소에 매물이 없는 것이다 */
export const refreshed = (old: MarketRow, found: MarketRow[]): MarketRow =>
  found.find((x) => x.id === old.id) ?? { ...old, min: 0, recent: 0, yesterday: 0 };

/** 즐겨찾기를 펼칠지. 고른 적이 없으면 undefined */
export const loadShown = (): boolean | undefined => store.get<boolean>(store.KEY.marketItemsShown) ?? undefined;
export const saveShown = (v: boolean) => void store.set(store.KEY.marketItemsShown, v);

/** 최근에 검색한 이름. 이 브라우저에만 저장한다 */
export const MAX_SEARCHES = 10;
export const loadSearches = (): string[] => store.get<string[]>(store.KEY.marketSearches) ?? [];
export const saveSearches = (list: string[]) => void store.set(store.KEY.marketSearches, list);
/** 방금 찾은 이름을 맨 앞에 둔다. 같은 이름은 하나만 남긴다 */
export const addSearch = (list: string[], name: string) => [name, ...list.filter((x) => x !== name)].slice(0, MAX_SEARCHES);
