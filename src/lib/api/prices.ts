// 계산에 쓰는 시세 불러오기
import { SCROLL_PARTS, scrollKey } from '../data';
import { MATERIALS } from '../refine';
import * as store from '../store';
import type { AppState, Engraving, Market } from '../types';
import { PRICE_TTL, cached } from './http';
import { categories, searchMarket, type Category, type MarketItem } from './market';

interface CorePrice { price: number; bundle: number }

/** 마력핵 [장신구, 보구] 시세 */
export const fetchCorePrices = (key: string, force: boolean) =>
  cached<[CorePrice, CorePrice]>(store.KEY.corePrices, PRICE_TTL, force, async () => {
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
    const known = store.get<number>(store.KEY.coreCategory);
    if (known) {
      const r = await find(known);
      if (r) return r;
    }
    const likely = (c: Category) => +/재료|강화|성장/.test(c.CodeName ?? '');
    for (const c of (await categories(key)).sort((x, y) => likely(y) - likely(x)).slice(0, 15)) {
      const r = await find(c.Code);
      if (r) {
        store.set(store.KEY.coreCategory, c.Code);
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
  cached<number[]>(store.KEY.materials, PRICE_TTL, force, async () => {
    const all = await categories(key);
    const parent = all.filter((x) => /재료|강화|성장/.test(x.CodeName ?? ''));
    const saved = store.get<number>(store.KEY.coreCategory);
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
  cached<Record<string, number>>(store.KEY.scrolls, PRICE_TTL, force, async () => {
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
    const known = store.get<number>(store.KEY.scrollCategory);
    if (known && (await read(known))) return out;
    const all = await categories(key);
    const score = (c: Category) => (/주문서|마력/.test(c.CodeName ?? '') ? 2 : /재료|강화|성장|장신구/.test(c.CodeName ?? '') ? 1 : 0);
    const codes = [...all.flatMap((c) => c.Subs ?? []).filter((c) => score(c) === 2), ...[...all].sort((a, b) => score(b) - score(a))].slice(0, 15);
    for (const c of codes)
      if (await read(c.Code)) {
        store.set(store.KEY.scrollCategory, c.Code);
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
  return cached<Market>(store.KEY_OF.market(names.join()), PRICE_TTL, force, async () => {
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
