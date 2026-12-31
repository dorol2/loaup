import type { MarketRow } from './api';
import * as store from './store';

/** 즐겨찾기 한 번에 물건마다 한 번씩 찾으므로 중계 서버의 방문자 한도(1분 60회)를 넉넉히 남긴다 */
export const MAX_ITEMS = 20;

/** 즐겨찾는 물건. 마지막으로 본 시세까지 이 브라우저에만 저장한다 */
export const loadItems = (): MarketRow[] => store.get<MarketRow[]>('items') ?? [];
export const saveItems = (list: MarketRow[]) => void store.set('items', list);

/** 새로 넣는 물건은 맨 뒤에 둔다. 가득 차면 그대로 둔다 */
export const toggleItem = (list: MarketRow[], row: MarketRow) =>
  list.some((x) => x.id === row.id) ? list.filter((x) => x.id !== row.id) : list.length < MAX_ITEMS ? [...list, row] : list;

/** 다시 찾은 결과로 시세를 바꾼다. 결과에 없는 물건은 거래소에 매물이 없는 것이다 */
export const refreshed = (old: MarketRow, found: MarketRow[]): MarketRow =>
  found.find((x) => x.id === old.id) ?? { ...old, min: 0, recent: 0, yesterday: 0 };
