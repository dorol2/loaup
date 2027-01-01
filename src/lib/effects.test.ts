import { describe, expect, it } from 'vitest';
import { effects } from './effects';
import { st } from './sample';
import { characterOf } from './state';

describe('효과 합계', () => {
  it('2부 캐릭터의 옵션 합계와 같다', () => {
    const acc = [5, 0, 4, 1, 5];
    const c = {
      ...characterOf(st), bad: [], gem: [...Array(9).fill(10), 9, 9],
      s: [[5, 0, 20, 20, 9], [8, 0, 4, 8, 6], acc, acc, acc, acc, acc, [5, 0, 20, 4, 2]],
    };
    const sum = Object.fromEntries(effects(c, []).rows.map((x) => [x.name + (x.pct ? '%' : ''), +x.total.toFixed(2)]));
    expect(sum).toEqual({ '기본 공격력%': 17.22, '스킬 위력%': 9.35, '스킬 피해%': 5.92 });
  });
});
