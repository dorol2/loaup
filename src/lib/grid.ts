import type { EffectLine, GridCore, GridGem } from './types';

export const CORE_NAMES = ['질서의 해', '질서의 달', '질서의 별', '혼돈의 해', '혼돈의 달', '혼돈의 별'];
export const CORE_GRADES = ['영웅', '전설', '유물', '고대'] as const;
/** 등급별 코어 의지력. 툴팁에서 읽히면 읽은 값을 쓴다. 영웅은 확인하지 못했다 */
export const CORE_WILL: Record<string, number> = { 전설: 11, 유물: 15, 고대: 17 };
export const GEMS_PER_CORE = 4;

/** 젬 종류. 앞의 셋은 질서, 뒤의 셋은 혼돈 코어에 들어간다 */
export const GEM_TYPES = ['안정', '견고', '불변', '침식', '왜곡', '붕괴'];
export const gemTypesOf = (core: number) => (core < 3 ? [0, 1, 2] : [3, 4, 5]);

const DEALER = [['공격력', '추가 피해'], ['공격력', '보스 피해'], ['추가 피해', '보스 피해']];
const SUPPORT = [['낙인력', '아군 피해 강화'], ['아군 피해 강화', '아군 공격 강화'], ['낙인력', '아군 공격 강화']];
/** 젬 종류에 붙는 두 효과. 딜러 효과와 서포터 효과가 다르다 */
export const gemEffects = (type: number, sup?: boolean) => (sup ? SUPPORT : DEALER)[type % 3];

/**
 * 젬 효과의 전투력 비중. 로펙 시뮬레이터에서 합계 레벨을 5씩 올려 잰 값이다.
 * pct는 1레벨에 표시되는 수치(%), cp는 1레벨이 전투력 계수에 더하는 값(%), base는 레벨이 0일 때의 계수
 */
const EFFECT: Record<string, { pct: number; cp: number; base: number }> = {
  공격력: { pct: 0.0542, cp: 0.0542, base: 1.019 },
  '추가 피해': { pct: 0.0808, cp: 0.0808, base: 1 },
  '보스 피해': { pct: 0.108, cp: 0.108, base: 1 },
  낙인력: { pct: 0.1667, cp: 0.0781, base: 1 },
  '아군 피해 강화': { pct: 0.0524, cp: 0.0528, base: 1 },
  '아군 공격 강화': { pct: 0.13, cp: 0.1056, base: 1 },
};

/** 유물 코어가 10, 14, 17P에서 주는 전투력(%). 별은 해, 달과 다르다 */
const ORDER = [[1.5, 4, 7.5], [1.5, 4, 7.5], [1, 2.5, 4.5]];
const CHAOS = [[0.5, 1, 2.7], [0.5, 1, 2.7], [0.45, 0.9, 1.4]];
const CHAOS_SUPPORT = [[0.5, 1, 2.5], [0.5, 1, 2.5], [0.26, 0.75, 2]];
const SUPPORT_SCALE = 0.9757;
const MAX_POINT = 20;

/** 코어가 주는 전투력(%). 17P를 넘으면 1P에 1/6%, 고대는 17P부터 1%가 더 붙는다 */
export function corePower(core: number, grade: string, point: number, sup?: boolean): number {
  const steps = core < 3 ? ORDER[core] : (sup ? CHAOS_SUPPORT : CHAOS)[core - 3];
  const high = grade === '유물' || grade === '고대';
  const v =
    point >= 17 && high ? steps[2] + (Math.min(point, MAX_POINT) - 17) / 6 + (grade === '고대' ? 1 : 0)
    : point >= 14 && grade !== '영웅' ? steps[1]
    : point >= 10 ? steps[0]
    : 0;
  return v * (sup ? SUPPORT_SCALE : 1);
}

const stage = (p: number) => (p >= 17 ? 3 : p >= 14 ? 2 : p >= 10 ? 1 : 0);

export interface GemSwap {
  core: number;
  grade: string;
  point: number; // 지금 코어 포인트
  will: number; // 코어 의지력
  used: number; // 지금 젬들이 쓰는 의지력
  from: GridGem;
  to: GridGem;
}

export interface GemSwapResult {
  gain: number; // 전투력 %
  effects: { name: string; diff: number }[];
  point: number; // 바꾼 뒤 코어 포인트
  used: number; // 바꾼 뒤 쓰는 의지력
  fits: boolean;
  crossed: boolean; // 10, 14, 17P 단계가 바뀌는지
}

export function gemSwap(x: GemSwap, fx: EffectLine[], sup?: boolean): GemSwapResult {
  const diff = new Map<string, number>();
  const count = (g: GridGem, sign: number) =>
    gemEffects(g.t, sup).forEach((name, i) => diff.set(name, (diff.get(name) ?? 0) + sign * g.lv[i]));
  count(x.from, -1);
  count(x.to, 1);
  let ratio = 1;
  diff.forEach((d, name) => {
    const e = EFFECT[name];
    const shown = fx.find((l) => l.src === '아크 그리드' && l.name === name)?.value ?? 0;
    const now = e.base + ((shown / e.pct) * e.cp) / 100;
    ratio *= 1 + (d * e.cp) / 100 / now;
  });
  const point = Math.max(0, x.point - x.from.p + x.to.p);
  const used = Math.max(0, x.used - x.from.w + x.to.w);
  ratio *= (1 + corePower(x.core, x.grade, point, sup) / 100) / (1 + corePower(x.core, x.grade, x.point, sup) / 100);
  return {
    gain: (ratio - 1) * 100,
    effects: [...diff].filter(([, d]) => d !== 0).map(([name, d]) => ({ name, diff: d })),
    point, used, fits: used <= x.will, crossed: stage(point) !== stage(x.point),
  };
}

// ---- 읽기 ----

export interface RawGrid {
  Slots?: { Index?: number; Name?: string; Point?: number; Grade?: string; Tooltip?: string; Gems?: { Index?: number; Grade?: string; Tooltip?: string }[] | null }[] | null;
  Effects?: { Name?: string; Tooltip?: string }[] | null;
}

const text = (s?: string) => String(s ?? '').replace(/<[^>]*>|\\[nrt]|"Element_\d+"/g, ' ').replace(/\s+/g, ' ');
const first = (s: string, re: RegExp) => { const m = s.match(re); return m ? +m[1] : null; };

/** 젬 하나. 종류, 의지력, 포인트, 두 효과가 모두 읽혀야 값을 준다 */
export function parseGem(tooltip: string | undefined, sup?: boolean): GridGem | null {
  const s = text(tooltip);
  // 이름이 설명글보다 앞에 나오므로 가장 먼저 나온 종류로 본다
  const kind = s.match(new RegExp(GEM_TYPES.join('|')))?.[0];
  const t = kind ? GEM_TYPES.indexOf(kind) : -1;
  const w = first(s, /필요 ?의지력[^\d가-힣]{0,6}(\d+)/);
  const p = first(s, /(?:질서|혼돈) ?포인트[^\d가-힣]{0,6}(\d+)/);
  if (t < 0 || w == null || p == null) return null;
  const read = (name: string) => first(s, new RegExp(`${name}[^\\d가-힣]{0,4}Lv\\.? ?(\\d+)`));
  // 다른 역할의 효과가 붙은 젬은 전투력에 들어가지 않아 0으로 둔다
  const own = gemEffects(t, sup).map(read);
  if (own.every((v) => v == null) && gemEffects(t, !sup).every((n) => read(n) == null)) return null;
  return { t, w, p, lv: [own[0] ?? 0, own[1] ?? 0] };
}

export function parseCores(raw: RawGrid | null, sup?: boolean): GridCore[] {
  return (raw?.Slots ?? []).flatMap((slot): GridCore[] => {
    const s = text(slot.Name) + ' ' + text(slot.Tooltip);
    const m = s.match(/(질서|혼돈)의 ?(해|달|별)/);
    if (!m) return [];
    const grade = CORE_GRADES.find((g) => slot.Grade === g) ?? CORE_GRADES.find((g) => s.includes(g + ' ')) ?? '유물';
    const gems = (slot.Gems ?? []).map((g) => parseGem(g.Tooltip, sup));
    const sum = gems.reduce((n, g) => n + (g?.p ?? 0), 0);
    return [{
      k: CORE_NAMES.indexOf(`${m[1]}의 ${m[2]}`), g: grade, p: slot.Point ?? sum,
      w: first(s, /공급 ?의지력[^\d가-힣]{0,20}(\d+)/) ?? CORE_WILL[grade] ?? 0, gems,
    }];
  });
}
