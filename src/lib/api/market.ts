// 거래소 검색과, 중계 서버가 모아 둔 시세 기록
import { parseTooltip, type ItemText } from '../tooltip';
import * as store from '../store';
import { HttpError, PRICE_TTL, PROXY, cached, call } from './http';

export interface MarketItem { Name: string; Grade?: string; BundleCount?: number; CurrentMinPrice?: number; RecentPrice?: number }
export interface Category { Code: number; CodeName?: string; Subs?: Category[] }

export const searchMarket = async (key: string, category: number, name: string, page = 1, sort = 'CURRENT_MIN_PRICE', order = 'ASC') =>
  (
    await call<{ Items?: MarketItem[] } | null>(key, '/markets/items', {
      Sort: sort, CategoryCode: category, ItemName: name, PageNo: page, SortCondition: order,
    })
  )?.Items ?? [];

export const categories = async (key: string) => (await call<{ Categories?: Category[] }>(key, '/markets/options')).Categories ?? [];

// ---- 검색 ----
/** code는 이 물건을 찾은 분류. 즐겨찾기 시세를 한 번에 다시 찾을 때 쓴다 */
export interface MarketRow { id: string; code: number; name: string; grade: string; icon: string; bundle: number; left: number | null; min: number; recent: number; yesterday: number }
export interface MarketCategory { code: number; name: string; subs: { code: number; name: string }[] }
export const MARKET_SORTS = [['CURRENT_MIN_PRICE ASC', '최저가 낮은 순'], ['CURRENT_MIN_PRICE DESC', '최저가 높은 순'], ['YDAY_AVG_PRICE DESC', '전일 평균 높은 순'], ['GRADE DESC', '등급 높은 순']] as const;
export type MarketSort = (typeof MARKET_SORTS)[number][0];

/** 분류는 패치 때만 바뀐다 */
export const fetchCategories = async (key: string): Promise<MarketCategory[]> =>
  (await cached<MarketCategory[]>(store.KEY.categories, 24 * 60 * 60_000, false, async () =>
    (await categories(key)).map((x) => ({ code: x.Code, name: x.CodeName ?? '', subs: (x.Subs ?? []).map((s) => ({ code: s.Code, name: s.CodeName ?? '' })) })),
  )).data;

interface RawMarketRow extends MarketItem { Id?: number; Icon?: string; YDayAvgPrice?: number; TradeRemainCount?: number | null }

const marketRow = (x: RawMarketRow, code: number): MarketRow => ({
  code, id: `${x.Id ?? x.Name}-${x.Grade}-${x.TradeRemainCount}`, name: x.Name, grade: x.Grade ?? '', icon: /^https:\/\/cdn-lostark\.game\.onstove\.com\//.test(x.Icon ?? '') ? x.Icon! : '',
  bundle: x.BundleCount || 1, left: x.TradeRemainCount ?? null, min: x.CurrentMinPrice ?? 0, recent: x.RecentPrice ?? 0, yesterday: x.YDayAvgPrice ?? 0,
});

const API_ROWS = 10; // 공식 API가 한 번에 주는 개수
const API_PAGES = 100; // 중계 서버가 받는 마지막 쪽. 분류마다 1,000개까지 본다
export const SEARCH_ROWS = 100; // 화면 한 쪽에 보여 주는 개수
export interface SearchResult {
  rows: MarketRow[];
  total: number;
  pages: number; // 볼 수 있는 마지막 쪽
  missing: boolean; // 호출 한도 등으로 이 쪽의 일부를 못 불러왔는지
}

interface ApiPage { total: number; rows: MarketRow[] }
/** 불러온 쪽. 다음 쪽을 보거나 되돌아갈 때 다시 부르지 않는다 */
const apiPages = new Map<string, { at: number; page: Promise<ApiPage> }>();

function apiPage(key: string, code: number, name: string, sort: MarketSort, page: number): Promise<ApiPage> {
  const id = JSON.stringify([key, code, name, sort, page]);
  const hit = apiPages.get(id);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.page;
  if (apiPages.size > 500) apiPages.clear();
  const [Sort, SortCondition] = sort.split(' ');
  const load = call<{ TotalCount?: number; Items?: RawMarketRow[] } | null>(key, '/markets/items', { Sort, CategoryCode: code, ItemName: name, PageNo: page, SortCondition })
    .then((r) => ({ total: r?.TotalCount ?? r?.Items?.length ?? 0, rows: (r?.Items ?? []).map((x) => marketRow(x, code)) }));
  apiPages.set(id, { at: Date.now(), page: load });
  load.catch(() => apiPages.delete(id));
  return load;
}

/**
 * 거래소 검색. API는 분류 없이 찾을 수 없고 10개씩만 주므로 여러 번 불러 합친다.
 * 분류가 여럿이면(전체) 분류마다 정렬된 목록을 앞에서부터 견주며, 이 쪽을 채우는 데 필요한 만큼만 더 부른다
 */
export async function searchItems(key: string, codes: number[], name: string, sort: MarketSort, page: number, size = SEARCH_ROWS): Promise<SearchResult> {
  const first = await Promise.all(codes.map((code) => apiPage(key, code, name, sort, 1)));
  const lists = first.map((x, i) => ({ code: codes[i], rows: [...x.rows], next: 2, last: Math.min(API_PAGES, Math.ceil(x.total / API_ROWS)) }));
  const total = first.reduce((n, x) => n + x.total, 0);
  const seen = first.reduce((n, x) => n + Math.min(x.total, API_PAGES * API_ROWS), 0);
  const from = (page - 1) * size;
  let missing = false;
  let problem: unknown;
  const settle = async (pages: Promise<ApiPage>[]) => (await Promise.allSettled(pages)).flatMap((r) => {
    if (r.status === 'fulfilled') return r.value.rows;
    missing = true;
    problem = r.reason;
    return [];
  });
  const load = (code: number, a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => apiPage(key, code, name, sort, a + k));

  let rows: MarketRow[];
  if (lists.length === 1) {
    const a = from / API_ROWS + 1;
    rows = await settle(load(lists[0].code, a, Math.min(lists[0].last, a + size / API_ROWS - 1)));
  } else {
    if (seen <= from + size) await Promise.all(lists.map(async (x) => { x.rows.push(...(await settle(load(x.code, 2, x.last)))); x.next = x.last + 1; }));
    const at = lists.map(() => 0);
    const before = compareRows(sort);
    rows = [];
    while (rows.length < from + size && !missing) {
      const dry = lists.find((x, i) => at[i] >= x.rows.length && x.next <= x.last);
      if (dry) {
        const to = Math.min(dry.last, dry.next + 2);
        dry.rows.push(...(await settle(load(dry.code, dry.next, to))));
        dry.next = to + 1;
        continue;
      }
      let best = -1;
      lists.forEach((x, i) => { if (at[i] < x.rows.length && (best < 0 || before(x.rows[at[i]], lists[best].rows[at[best]]) < 0)) best = i; });
      if (best < 0) break;
      rows.push(lists[best].rows[at[best]++]);
    }
    if (missing) lists.forEach((x, i) => rows.push(...x.rows.slice(at[i]))); // 못 불러온 것이 있으면 가진 것이라도 보여 준다
    rows = rows.slice(from, from + size);
  }
  if (!rows.length && problem) throw problem;
  const ids = new Set<string>();
  rows = rows.filter((x) => !ids.has(x.id) && ids.add(x.id));
  return { rows: sortRows(rows, sort), total, pages: Math.max(1, Math.ceil(seen / size)), missing };
}

const GRADES = ['일반', '고급', '희귀', '영웅', '전설', '유물', '고대', '에스더'];
const rowValue = (x: MarketRow, sort: MarketSort) => (sort.startsWith('GRADE') ? GRADES.indexOf(x.grade) + 1 : sort.startsWith('YDAY') ? x.yesterday : x.min);
/** API가 준 순서 그대로 견준다 */
const compareRows = (sort: MarketSort) => (a: MarketRow, b: MarketRow) => (sort.endsWith('ASC') ? 1 : -1) * (rowValue(a, sort) - rowValue(b, sort));
/** 매물이 없는 것(0골드)은 어느 순서에서도 맨 뒤에 둔다 */
export const sortRows = (rows: MarketRow[], sort: MarketSort) =>
  rows.sort((a, b) => +!rowValue(a, sort) - +!rowValue(b, sort) || compareRows(sort)(a, b));

// ---- 저장한 시세 ----
/** slots는 10분 단위. 예전 서버에는 없다 */
export interface PriceHistory { slots?: { t: number; p: number }[]; hours: { t: number; p: number }[]; days: { d: string; p: number }[] }

export interface Tracked { id?: number; name: string; icon?: string }
/** 시세 기록이 있는 물건의 번호, 이름, 그림 주소. 서버가 없거나 아직 모으지 않으면 빈 목록이다 */
export async function fetchTracked(): Promise<Tracked[]> {
  if (!PROXY) return [];
  try {
    return (await cached<Tracked[]>(store.KEY.tracked, PRICE_TTL, false, async () => (await call<Tracked[]>('', '/prices')).map(({ id, name, icon }) => ({ id, name, icon })))).data;
  } catch {
    return [];
  }
}

/** 내 키를 쓰는 사람도 기록은 중계 서버에서 읽는다 */
export const fetchHistory = (name: string) => call<PriceHistory>('', '/prices/' + encodeURIComponent(name));

// ---- 물건 설명 ----
/** 거래소 물건의 번호. 번호 없이 온 물건은 설명을 찾을 수 없다 */
export const itemId = (row: MarketRow): number | undefined => +(/^(\d+)-/.exec(row.id)?.[1] ?? 0) || undefined;

const texts = new Map<number, Promise<ItemText>>();

/** 게임에서 보이는 물건 설명. 한 번 읽은 것은 페이지를 닫을 때까지 다시 쓴다 */
export function fetchItemText(id: number): Promise<ItemText> {
  const hit = texts.get(id);
  if (hit) return hit;
  const load = call<{ ToolTip?: string | null }[] | null>(store.get<string>(store.KEY.apiKey) ?? '', '/markets/items/' + id).catch((e: unknown) => {
    throw e instanceof HttpError ? new Error('이 물건의 설명을 불러오지 못했습니다.') : e;
  }).then((all) => {
    const text = parseTooltip(all?.find((x) => x.ToolTip)?.ToolTip);
    if (!text.blocks.length && !text.head.length) throw new Error('이 물건은 설명이 없습니다.');
    return text;
  });
  texts.set(id, load);
  load.catch(() => texts.delete(id));
  return load;
}
