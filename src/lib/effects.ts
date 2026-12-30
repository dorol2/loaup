import { GEM_ATTACK, PHASE_STEP, SLOTS, shownBase } from './data';
import { phaseMultiplier } from './infusion';
import type { Character, EffectLine } from './types';

export const SOURCES = ['마력 주입', '보석', '연마', '아크 그리드'] as const;
type SourceName = (typeof SOURCES)[number];

export interface EffectRow { name: string; pct: boolean; total: number; by: Partial<Record<SourceName, number>> }

const NAMES: [string, boolean][] = [['스킬 위력', true], ['스킬 피해', true], ['기본 공격력', false], ['힘·민첩·지능', false]];
/** 전투력과 관계가 큰 효과를 위에 둔다 */
const ORDER = ['기본 공격력%', '기본 공격력', '무기 공격력%', '공격력%', '힘·민첩·지능', '스킬 위력%', '스킬 피해%', '스킬 위력 지원%', '스킬 피해 지원%', '추가 피해%', '보스 피해%', '극대화', '숙련도'];
/** 게임은 옵션마다 소수 둘째 자리 아래를 버리고 표시한다 */
const floor = (v: number, pct: boolean) => (pct ? Math.floor(v * 100 + 1e-6) / 100 : Math.floor(v + 1e-6));

/** 여러 곳에 흩어진 효과의 합계. skipped는 수치를 몰라 뺀 보석 수 */
export function effects(c: Character, lines: EffectLine[]): { rows: EffectRow[]; skipped: number } {
  const rows = new Map<string, EffectRow>();
  const add = (src: SourceName, name: string, pct: boolean, value: number) => {
    if (!(value > 0)) return;
    const key = name + (pct ? '%' : '');
    const row = rows.get(key) ?? { name, pct, total: 0, by: {} };
    row.total += value;
    row.by[src] = (row.by[src] ?? 0) + value;
    rows.set(key, row);
  };
  c.s.forEach(([phase, , ...ids], i) => {
    if (c.bad.includes(i)) return;
    const kind = SLOTS[i][1];
    add('마력 주입', '기본 공격력', true, floor(PHASE_STEP[kind] * (phase - 1), true));
    for (const id of ids) {
      if (id > 19) continue;
      const k = Math.floor(id / 5);
      const [name, pct] = NAMES[k];
      add('마력 주입', c.sup && k < 2 ? `${name} 지원` : name, pct, floor(shownBase(kind, k, c.sup)[id % 5] * phaseMultiplier(phase), pct));
    }
  });
  c.gem.forEach((lv) => add('보석', '기본 공격력', true, GEM_ATTACK[lv] ?? 0));
  lines.forEach((x) => add(x.src, x.name, x.pct, x.value));
  const rank = (key: string) => (ORDER.indexOf(key) + 1 || 99);
  return {
    rows: [...rows].sort(([a], [b]) => rank(a) - rank(b)).map(([, x]) => x),
    skipped: c.gem.filter((lv) => !GEM_ATTACK[lv]).length,
  };
}
