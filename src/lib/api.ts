import { REFINE_PARTS, SCROLL_PARTS, SLOTS, scrollKey } from './data';
import { parseCores, type RawGrid } from './grid';
import { parseBaseAttack, parseGems, parseGrid, parseInfusion, parsePolish, parseRoster } from './parse';
import { parseBonus, parseItemLevel, readGear } from './polish';
import { guessStat, isGuessedStat } from './power';
import { characterOf } from './state';
import { MATERIALS } from './refine';
import * as store from './store';
import type { AppState, EffectLine, Engraving, Market, RosterMember } from './types';

const API = 'https://developer-lostark.game.onstove.com';
/** 키 없이 조회할 때 쓰는 중계 서버(server/). 배포할 때 정하고, 없으면 각자 키를 써야 한다 */
export const PROXY = ((import.meta.env.VITE_API_PROXY as string | undefined) ?? '').trim().replace(/\/+$/, '');
const CHARACTER_TTL = 3 * 60_000;
const PRICE_TTL = 10 * 60_000;
const ROSTER_TTL = 30 * 60_000;

class HttpError extends Error {}

/** key가 비어 있으면 중계 서버로 보낸다 */
async function call<T>(key: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch((key ? API : PROXY) + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { accept: 'application/json', ...(key ? { authorization: 'bearer ' + key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('API에 연결하지 못했습니다. 네트워크나 광고 차단 확장 프로그램을 확인하세요.');
  }
  // 502는 항목 하나만 실패한 것일 수 있어 나머지는 보여준다
  if (!key && [401, 403, 502].includes(r.status)) throw new (r.status === 502 ? HttpError : Error)('조회 서버에 문제가 있습니다. 잠시 뒤 다시 시도하거나 내 API 키로 조회하세요.');
  if (!key && r.status === 429) throw new Error('지금 조회가 많습니다. 1분 뒤 다시 시도하거나 내 API 키로 조회하세요.');
  if (r.status === 401 || r.status === 403) throw new Error('API 키가 거부됐습니다. 키를 삭제하고 다시 등록하세요.');
  if (r.status === 429) throw new Error('분당 호출 한도를 넘었습니다. 1분 뒤 다시 시도하세요.');
  if (r.status === 503) throw new Error('로스트아크 API가 점검 중입니다.');
  if (!r.ok) throw new HttpError(`API 오류입니다. (HTTP ${r.status})`);
  return r.json();
}

interface Cached<T> { at: number; data: T }

async function cached<T>(name: string, ttl: number, force: boolean, load: () => Promise<T>): Promise<Cached<T>> {
  const hit = store.get<Cached<T>>(name);
  if (!force && hit && Date.now() - hit.at < ttl) return hit;
  const fresh = { at: Date.now(), data: await load() };
  store.set(name, fresh);
  return fresh;
}

// ---- 캐릭터 ----
interface RawEquipment { Type: string; Grade?: string; EnhanceLevel?: number; Tooltip?: string }
interface RawProfile { CombatPower?: string | number; Stats?: { Type: string; Tooltip?: string | string[] }[] }
interface RawEngravings { Effects?: { Name?: string; Level?: number; EnhanceLevel?: number }[] }

const KOREAN_TYPE: Record<string, string> = { 'holy relic': '성물', sigil: '인장', belt: '허리띠' };

export interface CharacterData {
  equipment: { type: string; level?: number; grade?: string; lv?: number; bonus?: number; polish?: EffectLine[]; tooltip: string }[];
  engravings: [string, number | undefined, number | undefined][];
  gems: ReturnType<typeof parseGems>;
  combatPower: number;
  baseAttack: number | null;
  effects: EffectLine[];
  grid: RawGrid | null;
}

/** 캐릭터 응답을 저장하는 이름. CharacterData의 모양이 바뀌면 숫자를 올린다 */
export const characterCache = (name: string) => 'char10:' + name;

export const fetchCharacter = (key: string, name: string, force: boolean) =>
  cached<CharacterData>(characterCache(name), CHARACTER_TTL, force, async () => {
    const base = '/armories/characters/' + encodeURIComponent(name);
    // 각인이나 스킬만 실패하면 나머지는 그대로 보여준다
    const optional = <T,>(p: string) =>
      call<T | null>(key, base + p).catch((e: unknown) => {
        if (e instanceof HttpError) return null;
        throw e;
      });
    const [eq, profile, eng, skills, grid] = await Promise.all([
      call<RawEquipment[] | null>(key, base + '/equipment'),
      call<RawProfile | null>(key, base + '/profiles'),
      optional<RawEngravings>('/engravings'),
      optional<unknown>('/combat-skills'),
      optional<RawGrid>('/arkgrid'),
    ]);
    if (!eq && !profile) throw new Error('캐릭터를 찾지 못했습니다. 이름을 확인하세요.');
    return {
      equipment: (eq ?? []).map((x) => {
        const type = KOREAN_TYPE[String(x.Type).toLowerCase()] ?? x.Type;
        return { type, level: x.EnhanceLevel, grade: x.Grade, lv: parseItemLevel(x.Tooltip), bonus: parseBonus(x.Tooltip), polish: parsePolish(x.Tooltip), tooltip: /성물|인장|목걸이|귀걸이|반지|팔찌/.test(type) ? (x.Tooltip ?? '') : '' };
      }),
      engravings: (eng?.Effects ?? []).map((x) => [String(x.Name ?? '').replace(/\s*Lv\..*$/, ''), x.Level, x.EnhanceLevel]),
      gems: parseGems(skills),
      effects: [...(eq ?? []).flatMap((x) => parsePolish(x.Tooltip)), ...parseGrid(grid)],
      grid,
      combatPower: toNumber(profile?.CombatPower),
      baseAttack: parseBaseAttack((profile?.Stats ?? []).filter((x) => /공격력|attack/i.test(x.Type))),
    };
  });

/** 원정대 목록. 같은 원정대의 다른 캐릭터로 바꿀 때는 받아 둔 목록을 다시 쓴다 */
export async function fetchRoster(key: string, name: string): Promise<RosterMember[]> {
  const hit = store.get<Cached<RosterMember[]>>('roster');
  if (hit && Date.now() - hit.at < ROSTER_TTL && hit.data.some((x) => x.name === name)) return hit.data;
  const data = parseRoster(await call(key, `/characters/${encodeURIComponent(name)}/siblings`));
  store.set('roster', { at: Date.now(), data });
  return data;
}

const toNumber = (v: unknown) => +String(v ?? '').replace(/,/g, '') || 0;

/**
 * 원정대 캐릭터의 전투력. 목록 API에는 없어서 캐릭터마다 한 번씩 부른다.
 * 하나 읽을 때마다 onRead로 알리고, 받아 둔 값은 다시 부르지 않는다
 */
export async function fetchPowers(key: string, names: string[], force: boolean, onRead: (all: Record<string, number>) => void) {
  const saved = store.get<Record<string, Cached<number>>>('powers') ?? {};
  const fresh = Object.fromEntries(names.flatMap((n) => (saved[n] ? [[n, saved[n]]] : [])));
  const report = () => onRead(Object.fromEntries(Object.entries(fresh).map(([n, x]) => [n, x.data])));
  const queue = names.filter((n) => force || !fresh[n] || Date.now() - fresh[n].at > ROSTER_TTL);
  report();
  const work = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      try {
        const p = await call<RawProfile | null>(key, `/armories/characters/${encodeURIComponent(name)}/profiles`);
        fresh[name] = { at: Date.now(), data: toNumber(p?.CombatPower) };
      } catch (e) {
        if (!(e instanceof HttpError)) {
          queue.length = 0; // 호출 한도나 키 문제면 나머지도 실패한다
          throw e;
        }
      }
      store.set('powers', fresh);
      report();
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}

/** 읽은 값을 상태에 넣는다. 같은 캐릭터면 못 읽은 항목에 예전 값을 남긴다 */
export function applyCharacter(st: AppState, d: CharacterData, sameCharacter: boolean) {
  const keep = sameCharacter && !st.h.demo;
  const missing: string[] = [];
  const unread: unknown[] = [];
  const h = { ...st.h, bad: [] as number[], demo: 0, plan: [], fx: d.effects };
  const valid = (v: number | undefined, max: number): v is number => Number.isInteger(v) && v! >= 0 && v! <= max;

  const seen: Record<string, number> = {};
  let sup = keep ? st.h.sup : undefined;
  const s = SLOTS.map(([label, kind], i) => {
    const type = label.split(' ')[0];
    const nth = (seen[type] = (seen[type] ?? 0) + 1);
    const item = d.equipment.filter((x) => x.type.includes(type))[nth - 1];
    const r = item && parseInfusion(item.tooltip, kind);
    if (!r) {
      missing.push(label);
      if (item) unread.push(item);
      h.bad.push(i);
      return keep ? st.s[i] : [1, 0, 20, 20, 20];
    }
    if (r.sup) sup = true;
    return [r.phase, keep && st.s[i][0] === r.phase ? st.s[i][1] : 0, ...r.lines];
  });

  h.sup = sup;

  h.gear = readGear(d.equipment);
  h.grid = parseCores(d.grid, sup);
  const slots = d.grid?.Slots ?? [];
  if (slots.length && !h.grid.some((x) => x.gems.some(Boolean))) {
    missing.push('아크 그리드 젬(추천 탭의 젬 비교에서 입력)');
    unread.push({ type: '아크 그리드', sample: slots[0] });
  }

  h.ref = REFINE_PARTS.map((name, i) => {
    const item = d.equipment.find((x) => x.type === name || (name === '견갑' && /어깨/.test(x.type)));
    if (item && valid(item.level, 25)) return item.level;
    missing.push(name + ' 재련');
    return keep ? st.h.ref[i] : null;
  });

  const blank = (): Engraving => ['', 0, 0];
  const eng = d.engravings.filter((x): x is Engraving => !!x[0] && valid(x[1], 4) && valid(x[2], 7)).slice(0, 5);
  if (eng.length) h.eng = [...eng, ...Array.from({ length: 5 - eng.length }, blank)];
  else {
    missing.push('각인');
    if (!keep) h.eng = Array.from({ length: 5 }, blank);
  }

  if (d.gems.levels.length) h.gem = d.gems.levels;
  else {
    missing.push('보석');
    unread.push({ type: '보석', sample: d.gems.sample });
    if (!keep) h.gem = [];
  }

  if (d.combatPower > 0) h.cp = d.combatPower;
  else missing.push('전투력');
  if (!d.baseAttack) missing.push('기본 공격력');

  const atk = d.baseAttack || st.e.atk;
  const state: AppState = { ...st, s, h, e: { ...st.e, atk, stat: isGuessedStat(st.e) ? guessStat(atk) : st.e.stat } };
  state.base = characterOf(state);
  return { state, missing, unread };
}

// ---- 시세 ----
interface MarketItem { Name: string; Grade?: string; BundleCount?: number; CurrentMinPrice?: number; RecentPrice?: number }
interface Category { Code: number; CodeName?: string; Subs?: Category[] }

const searchMarket = async (key: string, category: number, name: string, page = 1, sort = 'CURRENT_MIN_PRICE', order = 'ASC') =>
  (
    await call<{ Items?: MarketItem[] } | null>(key, '/markets/items', {
      Sort: sort, CategoryCode: category, ItemName: name, PageNo: page, SortCondition: order,
    })
  )?.Items ?? [];

const categories = async (key: string) => (await call<{ Categories?: Category[] }>(key, '/markets/options')).Categories ?? [];

// ---- 거래소 검색 ----
/** code는 이 물건을 찾은 분류. 즐겨찾기 시세를 한 번에 다시 찾을 때 쓴다 */
export interface MarketRow { id: string; code: number; name: string; grade: string; icon: string; bundle: number; left: number | null; min: number; recent: number; yesterday: number }
export interface MarketCategory { code: number; name: string; subs: { code: number; name: string }[] }
export const MARKET_SORTS = [['CURRENT_MIN_PRICE ASC', '최저가 낮은 순'], ['CURRENT_MIN_PRICE DESC', '최저가 높은 순'], ['YDAY_AVG_PRICE DESC', '전일 평균 높은 순'], ['GRADE DESC', '등급 높은 순']] as const;
export type MarketSort = (typeof MARKET_SORTS)[number][0];

/** 분류는 패치 때만 바뀐다 */
export const fetchCategories = async (key: string): Promise<MarketCategory[]> =>
  (await cached<MarketCategory[]>('cats', 24 * 60 * 60_000, false, async () =>
    (await categories(key)).map((x) => ({ code: x.Code, name: x.CodeName ?? '', subs: (x.Subs ?? []).map((s) => ({ code: s.Code, name: s.CodeName ?? '' })) })),
  )).data;

interface RawMarketRow extends MarketItem { Id?: number; Icon?: string; YDayAvgPrice?: number; TradeRemainCount?: number | null }

const marketRow = (x: RawMarketRow, code: number): MarketRow => ({
  code, id: `${x.Id ?? x.Name}-${x.Grade}-${x.TradeRemainCount}`, name: x.Name, grade: x.Grade ?? '', icon: /^https:\/\/cdn-lostark\.game\.onstove\.com\//.test(x.Icon ?? '') ? x.Icon! : '',
  bundle: x.BundleCount || 1, left: x.TradeRemainCount ?? null, min: x.CurrentMinPrice ?? 0, recent: x.RecentPrice ?? 0, yesterday: x.YDayAvgPrice ?? 0,
});

/**
 * 거래소 검색. 분류가 여럿이면(전체) 분류마다 첫 쪽만 찾아 합친다. API는 분류 없이 검색할 수 없다.
 * more는 다음 쪽이 있거나, 전체 검색에서 다 담지 못한 결과가 있다는 뜻이다
 */
export async function searchItems(key: string, codes: number[], name: string, sort: MarketSort, page: number): Promise<{ rows: MarketRow[]; total: number; more: boolean }> {
  const [Sort, SortCondition] = sort.split(' ');
  const found = await Promise.all(codes.map((CategoryCode) =>
    call<{ TotalCount?: number; Items?: RawMarketRow[] } | null>(key, '/markets/items', { Sort, CategoryCode, ItemName: name, PageNo: page, SortCondition })));
  const rows = found.flatMap((r, i) => (r?.Items ?? []).map((x) => marketRow(x, codes[i])));
  if (codes.length > 1) sortRows(rows, sort);
  const total = found.reduce((n, r) => n + (r?.TotalCount ?? r?.Items?.length ?? 0), 0);
  return { rows, total, more: codes.length > 1 ? total > rows.length : page * 10 < total && page < 10 };
}

// ---- 저장한 시세 (중계 서버) ----
/** slots는 10분 단위. 예전 서버에는 없다 */
export interface PriceHistory { slots?: { t: number; p: number }[]; hours: { t: number; p: number }[]; days: { d: string; p: number }[] }

export interface Tracked { name: string; icon?: string }
/** 시세 기록이 있는 물건의 이름과 그림 주소. 서버가 없거나 아직 모으지 않으면 빈 목록이다 */
export async function fetchTracked(): Promise<Tracked[]> {
  if (!PROXY) return [];
  try {
    return (await cached<Tracked[]>('icons', PRICE_TTL, false, async () => (await call<Tracked[]>('', '/prices')).map(({ name, icon }) => ({ name, icon })))).data;
  } catch {
    return [];
  }
}

/** 내 키를 쓰는 사람도 기록은 중계 서버에서 읽는다 */
export const fetchHistory = (name: string) => call<PriceHistory>('', '/prices/' + encodeURIComponent(name));

const GRADES = ['일반', '고급', '희귀', '영웅', '전설', '유물', '고대', '에스더'];
/** 매물이 없는 것(0골드)은 어느 순서에서도 맨 뒤에 둔다 */
export function sortRows(rows: MarketRow[], sort: MarketSort) {
  const value = (x: MarketRow) => (sort.startsWith('GRADE') ? GRADES.indexOf(x.grade) + 1 : sort.startsWith('YDAY') ? x.yesterday : x.min);
  const sign = sort.endsWith('ASC') ? 1 : -1;
  return rows.sort((a, b) => +!value(a) - +!value(b) || sign * (value(a) - value(b)));
}

interface CorePrice { price: number; bundle: number }

/** 마력핵 [장신구, 보구] 시세 */
export const fetchCorePrices = (key: string, force: boolean) =>
  cached<[CorePrice, CorePrice]>('price2', PRICE_TTL, force, async () => {
    const find = async (code: number): Promise<[CorePrice, CorePrice] | null> => {
      const items = await searchMarket(key, code, '마력핵');
      const pick = (n: string): CorePrice | null => {
        const x = items.find((i) => i.Name === n);
        return x ? { price: x.CurrentMinPrice || x.RecentPrice || 0, bundle: x.BundleCount || 1 } : null;
      };
      const a = pick('장신구 마력핵');
      const b = pick('보구 마력핵');
      return a && b ? [a, b] : null;
    };
    const known = store.get<number>('cat');
    if (known) {
      const r = await find(known);
      if (r) return r;
    }
    const likely = (c: Category) => +/재료|강화|성장/.test(c.CodeName ?? '');
    for (const c of (await categories(key)).sort((x, y) => likely(y) - likely(x)).slice(0, 15)) {
      const r = await find(c.Code);
      if (r) {
        store.set('cat', c.Code);
        return r;
      }
    }
    throw new Error('거래소에서 마력핵을 찾지 못했습니다. 가격은 직접 넣어 주세요.');
  });

export const applyCorePrices = (st: AppState, [a, b]: [CorePrice, CorePrice]): AppState => ({
  ...st,
  e:
    a.bundle === b.bundle && [1, 10, 100].includes(a.bundle)
      ? { ...st.e, pa: a.price, pb: b.price, bundle: a.bundle }
      : { ...st.e, pa: a.price / a.bundle, pb: b.price / b.bundle, bundle: 1 },
});

/** 재련 재료의 개당 시세. 못 찾은 재료는 0 */
export const fetchMaterials = (key: string, force: boolean) =>
  cached<number[]>('mat', PRICE_TTL, force, async () => {
    const all = await categories(key);
    const parent = all.filter((x) => /재료|강화|성장/.test(x.CodeName ?? ''));
    const saved = store.get<number>('cat');
    const codes = [...new Set([...parent.map((x) => x.Code), ...(saved ? [saved] : []), ...parent.flatMap((x) => x.Subs ?? []).map((x) => x.Code)])];
    let hit: number | undefined; // 한 번 찾은 분류부터 다시 본다
    const out: number[] = [];
    for (const name of MATERIALS) {
      let price = 0;
      for (const code of [...new Set([...(hit ? [hit] : []), ...codes])].slice(0, 8)) {
        const x = (await searchMarket(key, code, name)).find((i) => i.Name === name);
        if (!x) continue;
        price = (x.CurrentMinPrice || x.RecentPrice || 0) / (x.BundleCount || 1);
        hit = code;
        break;
      }
      out.push(price);
    }
    return out;
  });

export const applyMaterials = (st: AppState, price: number[]): AppState => ({
  ...st, mat: { ...st.mat, price: st.mat.price.map((old, i) => price[i] || old) },
});

const SCROLL_NAME = '마력 주입 주문서';

/** 마력 주입 주문서 18종의 시세(scrollKey별). 못 찾은 것은 빠진다 */
export const fetchScrolls = (key: string, force: boolean) =>
  cached<Record<string, number>>('scroll2', PRICE_TTL, force, async () => {
    const out: Record<string, number> = {};
    const read = async (code: number) => {
      // 남은 거래 횟수(0~2회)마다 따로 나와 최대 18종 × 3줄이다
      for (const page of [1, 2, 3, 4, 5, 6]) {
        const items = await searchMarket(key, code, SCROLL_NAME, page);
        for (const x of items) {
          const m = x.Name.match(/^(\d)등급 (\S+) 마력 주입 주문서$/);
          const price = (x.CurrentMinPrice || x.RecentPrice || 0) / (x.BundleCount || 1);
          if (m && price > 0 && (SCROLL_PARTS as readonly string[]).includes(m[2])) {
            const k = scrollKey(m[2], +m[1]);
            out[k] = Math.min(out[k] ?? Infinity, price);
          }
        }
        if (items.length < 10) break;
      }
      return Object.keys(out).length > 0;
    };
    const known = store.get<number>('scrollcat');
    if (known && (await read(known))) return out;
    const all = await categories(key);
    const score = (c: Category) => (/주문서|마력/.test(c.CodeName ?? '') ? 2 : /재료|강화|성장|장신구/.test(c.CodeName ?? '') ? 1 : 0);
    const codes = [...all.flatMap((c) => c.Subs ?? []).filter((c) => score(c) === 2), ...[...all].sort((a, b) => score(b) - score(a))].slice(0, 15);
    for (const c of codes)
      if (await read(c.Code)) {
        store.set('scrollcat', c.Code);
        return out;
      }
    throw new Error('거래소에서 주문서를 찾지 못했습니다. 주문서는 넣어 둔 가격으로 계산합니다.');
  });

export const applyScrolls = (st: AppState, price: Record<string, number>): AppState => ({
  ...st, sc: { ...st.sc, price: { ...st.sc.price, ...price } },
});

/** 보석과 유물 각인서 시세 */
export function fetchMarket(key: string, engravings: Engraving[], force: boolean) {
  const names = engravings.filter((x) => x[0] && x[1] < 4).map((x) => x[0]).sort();
  return cached<Market>('extra:' + names.join(), PRICE_TTL, force, async () => {
    const all = await categories(key);
    const code = (re: RegExp) => [...all, ...all.flatMap((x) => x.Subs ?? [])].find((x) => re.test(x.CodeName ?? ''))?.Code;
    const unit = (x: MarketItem) => (x.CurrentMinPrice || x.RecentPrice || 0) / (x.BundleCount || 1);
    const out: Market = { gem: {}, book: {} };
    const gemCode = code(/보석/);
    const bookCode = code(/각인/);
    if (gemCode)
      for (const name of ['광휘', '성휘'])
        for (const page of [1, 2]) {
          const items = await searchMarket(key, gemCode, name, page, 'GRADE', 'DESC');
          for (const x of items) {
            const lv = +(x.Name.match(/(\d+)\s*레벨/)?.[1] ?? 0);
            const price = unit(x);
            if (lv && price > 0) out.gem[lv] = Math.min(out.gem[lv] ?? Infinity, price);
          }
          if (items.length < 10) break;
        }
    if (bookCode)
      for (const name of names) {
        const items = (await searchMarket(key, bookCode, name, 1, 'GRADE', 'DESC')).filter((x) => x.Name.includes(name));
        const x = items.find((i) => /유물/.test((i.Grade ?? '') + i.Name)) ?? items[0];
        if (x && unit(x) > 0) out.book[name] = unit(x);
      }
    return out;
  });
}
