import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchItems, sortRows, type MarketRow } from './market';

it('거래소 전체 검색은 매물이 없는 것을 맨 뒤에 둔다', () => {
  const row = (name: string, min: number, grade = '유물') => ({ name, min, grade, yesterday: min }) as MarketRow;
  const names = (s: Parameters<typeof sortRows>[1]) => sortRows([row('가', 0), row('나', 30, '고대'), row('다', 10)], s).map((x) => x.name).join('');
  expect([names('CURRENT_MIN_PRICE ASC'), names('CURRENT_MIN_PRICE DESC'), names('GRADE DESC')]).toEqual(['다나가', '나다가', '나가다']);
});

describe('거래소 검색 합치기', () => {
  // 분류 1은 250개(1, 3, 5…골드), 분류 2는 30개(2, 4, 6…골드)
  const goods: Record<number, number[]> = { 1: Array.from({ length: 250 }, (_, i) => i * 2 + 1), 2: Array.from({ length: 30 }, (_, i) => i * 2 + 2) };
  let calls = 0;
  let block = 0; // 이 횟수를 넘기면 429
  const mock = () => {
    calls = 0;
    vi.stubGlobal('fetch', async (_: string, o: { body: string }) => {
      if (block && ++calls > block) return { ok: false, status: 429 };
      if (!block) calls++;
      const q = JSON.parse(o.body);
      const all = goods[q.CategoryCode];
      return { ok: true, status: 200, json: async () => ({ TotalCount: all.length, Items: all.slice((q.PageNo - 1) * 10, q.PageNo * 10).map((p) => ({ Id: p, Name: 'x', CurrentMinPrice: p })) }) };
    });
  };
  const find = (codes: number[], name: string, page: number, size?: number) => searchItems('k', codes, name, 'CURRENT_MIN_PRICE ASC', page, size);
  const mins = (r: { rows: { min: number }[] }) => r.rows.map((x) => x.min);
  afterEach(() => { block = 0; vi.unstubAllGlobals(); });

  it('한 분류는 100개씩 나누고, 본 쪽은 다시 부르지 않는다', async () => {
    mock();
    const a = await find([1], 'a', 1);
    expect([a.rows.length, a.total, a.pages, calls]).toEqual([100, 250, 3, 10]);
    const c = await find([1], 'a', 3);
    expect([mins(c)[0], c.rows.length, calls]).toEqual([401, 50, 16 - 1]);
    await find([1], 'a', 1);
    expect(calls).toBe(15);
    expect((await find([1], 'one', 1, 10)).rows.length).toBe(10);
    expect(calls).toBe(16);
  });
  it('전체는 모든 분류를 합친 순서로 나눈다', async () => {
    mock();
    const all = [...goods[1], ...goods[2]].sort((a, b) => a - b);
    const pages = [await find([1, 2], 'b', 1), await find([1, 2], 'b', 2), await find([1, 2], 'b', 3)];
    expect(pages.flatMap(mins)).toEqual(all);
    expect(pages[0].pages).toBe(3);
    expect(calls).toBe(28); // 쪽마다 한 번씩만 불렀다
  });
  it('일부를 못 불러오면 가진 것만 보여 주고 알린다', async () => {
    block = 4;
    mock();
    const r = await find([1], 'c', 1);
    expect([r.rows.length, r.missing]).toEqual([40, true]);
    await expect(find([1], 'c', 2)).rejects.toThrow('한도');
  });
});
