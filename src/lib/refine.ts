import type { Materials } from './types';

/** 재련 재료. Materials의 가격과 보유 수량도 이 순서를 따른다 */
export const MATERIALS = ['생명의 파괴석', '생명의 수호석', '루멘테르 융화 재료', '위대한 불씨', '위대한 바늘'] as const;
/** 2026-12-30 거래소 개당 가격. 불러오기 전에만 쓴다 */
export const MATERIAL_PRICE = [28, 4, 109, 525, 301];
/** 가진 수량을 넣을 수 있는 재료 전체. 재련 재료 뒤에 마력핵이 온다 */
export const OWN_NAMES = [...MATERIALS, '장신구 마력핵', '보구 마력핵'] as const;
export const CORE = { a: 5, b: 6 } as const;

export const isPlenty = (mat: Materials, k: number) => !!mat.plenty?.includes(k);
/** 가진 수량을 직접 넣으면 넉넉하다는 표시는 푼다 */
export const setOwn = (mat: Materials, k: number, n: number): Materials =>
  ({ ...mat, own: mat.own.map((x, i) => (i === k ? n : x)), plenty: mat.plenty?.filter((x) => x !== k) });
export const togglePlenty = (mat: Materials, k: number): Materials =>
  ({ ...mat, plenty: isPlenty(mat, k) ? mat.plenty!.filter((x) => x !== k) : [...(mat.plenty ?? []), k] });
/** 평균 사용량만큼 가진 수량에서 뺀다 */
export const useUp = (mat: Materials, use: number[]): Materials => ({ ...mat, own: mat.own.map((n, k) => Math.max(0, Math.round(n - (use[k] ?? 0)))) });

type Row = [gold: number, stone: number, fusion: number, booster: number];
/** 시도 1회에 드는 골드, 돌, 융화 재료, 불씨(바늘). 커뮤니티에 알려진 평균 비용에서 역산한 값 */
const WEAPON: Row[] = [
  [2888, 273, 10, 20], [3040, 288, 11, 20], [3201, 304, 12, 20], [3370, 320, 13, 20], [3548, 337, 14, 20],
  [3735, 355, 15, 20], [3932, 374, 16, 20], [4139, 394, 17, 20], [4357, 415, 18, 20], [4587, 437, 19, 20],
  [4829, 461, 20, 25], [5084, 486, 22, 25], [5649, 542, 26, 25], [6006, 574, 27, 25], [6552, 626, 30, 25],
  [7099, 678, 32, 25], [7466, 710, 33, 30], [8049, 766, 37, 30], [8632, 816, 39, 30], [8653, 822, 40, 30],
  [9252, 874, 42, 30], [9595, 902, 44, 40], [10178, 958, 46, 40], [10462, 982, 48, 50], [11028, 1036, 51, 50],
];
const BRACER: Row[] = [
  [7885, 502, 33, 30], [8189, 516, 34, 30], [8507, 532, 36, 30], [8841, 546, 37, 30], [8981, 562, 38, 30],
  [8981, 528, 38, 40], [9337, 548, 39, 40], [9604, 566, 40, 40], [9604, 584, 40, 40], [9604, 614, 40, 40],
  [9604, 534, 40, 40], [9981, 552, 41, 40], [10370, 574, 42, 40], [10785, 596, 45, 40], [10826, 620, 46, 40],
  [10826, 580, 46, 50], [11257, 602, 48, 50], [11701, 624, 51, 50], [12167, 648, 53, 50], [12267, 672, 54, 50],
  [12267, 630, 54, 50], [12757, 652, 57, 50], [13258, 676, 60, 50], [13780, 700, 64, 50], [14325, 726, 67, 50],
];
const ARMOR: Row[] = [
  [1747, 254, 2, 20], [1839, 268, 3, 20], [1936, 283, 4, 20], [2038, 298, 5, 20], [2146, 314, 6, 20],
  [2259, 331, 7, 20], [2378, 349, 8, 20], [2504, 368, 9, 20], [2636, 388, 10, 20], [2775, 409, 11, 20],
  [2922, 431, 12, 25], [3076, 454, 13, 25], [3389, 502, 15, 25], [3579, 520, 15, 25], [3943, 574, 18, 25],
  [4247, 616, 19, 25], [4433, 636, 19, 30], [4783, 684, 22, 30], [5170, 718, 23, 30], [5170, 746, 23, 30],
  [5551, 774, 25, 30], [5778, 794, 26, 40], [6096, 842, 27, 40], [6287, 854, 28, 50], [6597, 900, 30, 50],
];

const steps = (list: [rate: number, count: number][]) => list.flatMap(([r, n]) => Array<number>(n).fill(r));
/** 목표 단계별 기본 성공률 */
const RATE = steps([[0.3, 5], [0.2, 6], [0.1, 2], [0.08, 3], [0.06, 3], [0.03, 2], [0.02, 2], [0.01, 2]]);
const BRACER_RATE = steps([[0.3, 5], [0.2, 5], [0.1, 5], [0.06, 5], [0.03, 5]]);

/** 실패 1회에 쌓이는 장인의 기운 = 성공률 ÷ 2.15. 100%가 되면 다음 시도는 반드시 성공한다 */
const ARTISAN = 2.15;

/** 선택 재료(불씨, 바늘)를 넣는 방법 */
export type BoostMode = 'best' | 'none' | 'always';

export interface Attempt {
  artisan: number; // 이번 시도 전 장인의 기운(%)
  rate: number;
  boost: boolean;
  done: number; // 이번 시도까지 성공할 확률
  total: number; // 이번 시도에서 끝났을 때 쓴 골드
}

export interface RefinePlan {
  attempts: Attempt[];
  mean: number; // 평균 시도
  cost: number; // 평균 비용
  unlucky: number; // 운 나쁜 10%가 넘기는 비용
  worst: number; // 장기백까지 갔을 때의 비용
  used: number[]; // 재료별 평균 사용량
}

const typeOf = (part: number) => Math.min(part, 2);
const tableOf = (part: number) => [WEAPON, BRACER, ARMOR][typeOf(part)];
export const baseRate = (part: number, level: number) => (part === 1 ? BRACER_RATE : RATE)[level];
export const boosterName = (part: number) => (part < 2 ? '불씨' : '바늘');

const memo = new Map<string, RefinePlan>();

/**
 * level→level+1 재련. 'best'는 시도마다 선택 재료를 넣을지 말지를 뒤에서부터 계산해 평균 비용이 가장 싼 쪽을 고른다.
 * 실패하면 다음 상태가 하나로 정해지므로 넣지 않은 실패 i번, 넣은 실패 j번이면 장인의 기운과 쓴 재료를 모두 알 수 있다
 */
export function refinePlan(part: number, level: number, artisan: number, mat: Materials, mode: BoostMode = 'best'): RefinePlan {
  const stoneId = part < 2 ? 0 : 1;
  const boosterId = part < 2 ? 3 : 4;
  const ids = [stoneId, 2, boosterId];
  // 넉넉한 재료는 값이 0인 것과 같다
  const own = ids.map((k) => (isPlenty(mat, k) ? 0 : mat.own[k] ?? 0));
  const price = ids.map((k) => (isPlenty(mat, k) ? 0 : mat.price[k]));
  const key = [typeOf(part), level, artisan, own, price, mode].join();
  const hit = memo.get(key);
  if (hit) return hit;

  const [gold, stone, fusion, booster] = tableOf(part)[level];
  const p = baseRate(part, level);
  const p2 = Math.min(1, p * 2);
  const start = artisan / 100;
  const step = p / ARTISAN;
  const sure = (u: number) => start + u * step >= 1 - 1e-9;
  let units = 0; // 확정까지 남은 기운. 안 넣은 실패가 1, 넣은 실패가 2
  while (!sure(units)) units++;

  // 지금까지 tries번 시도했고 그중 boosted번 넣었을 때 쓴 골드. 가진 재료를 먼저 쓴다
  const spent = (tries: number, boosted: number) =>
    gold * tries + Math.max(0, stone * tries - own[0]) * price[0] + Math.max(0, fusion * tries - own[1]) * price[1] + Math.max(0, booster * boosted - own[2]) * price[2];

  let choose: (i: number, j: number) => boolean = () => mode === 'always';
  if (mode === 'best') {
    // 가진 재료가 없으면 남은 기운만으로 답이 정해진다
    const free = own.every((n) => n === 0);
    const width = units + 2;
    const value = new Map<number, number>();
    const pick = new Set<number>();
    const id = (i: number, j: number) => (free ? i + 2 * j : i * width + j);
    const solve = (i: number, j: number): number => value.get(id(i, j))!;
    for (let u = units + 1; u >= 0; u--)
      for (let j = free ? 0 : Math.floor(u / 2); j >= 0; j--) {
        const i = u - 2 * j;
        const n = i + j;
        if (sure(u)) {
          value.set(id(i, j), spent(n + 1, j) - spent(n, j));
          continue;
        }
        const plain = spent(n + 1, j) - spent(n, j) + (1 - p) * solve(i + 1, j);
        const boost = spent(n + 1, j + 1) - spent(n, j) + (1 - p2) * (free ? value.get(u + 2)! : solve(i, j + 1));
        if (boost < plain - 1e-6) pick.add(id(i, j));
        value.set(id(i, j), Math.min(plain, boost));
      }
    choose = (i, j) => pick.has(id(i, j));
  }

  const attempts: Attempt[] = [];
  const used = mat.price.map(() => 0);
  let reach = 1, mean = 0, cost = 0, unlucky = 0, i = 0, j = 0;
  for (;;) {
    const u = i + 2 * j;
    const last = sure(u);
    const boost = !last && choose(i, j);
    const rate = last ? 1 : boost ? p2 : p;
    const total = spent(i + j + 1, j + +boost);
    const done = last ? 1 : 1 - reach * (1 - rate);
    attempts.push({ artisan: Math.min(100, (start + u * step) * 100), rate, boost, done, total });
    mean += reach;
    used[stoneId] += stone * reach;
    used[2] += fusion * reach;
    if (boost) used[boosterId] += booster * reach;
    cost += reach * rate * total;
    if (!unlucky && done >= 0.9 - 1e-9) unlucky = total;
    if (rate >= 1) break;
    reach *= 1 - rate;
    if (boost) j++;
    else i++;
  }
  const plan = { attempts, mean, cost, unlucky, worst: attempts.at(-1)!.total, used };
  if (memo.size > 3000) memo.clear();
  memo.set(key, plan);
  return plan;
}

/** 선택 재료를 언제 넣는지 한 줄로 */
export function boostLabel(part: number, plan: RefinePlan): string {
  const name = boosterName(part);
  const tries = plan.attempts.filter((x) => x.rate < 1);
  const n = tries.filter((x) => x.boost).length;
  if (!n) return `${name} 없이`;
  if (n === tries.length) return `${name} 매번`;
  const run = tries.findIndex((x) => !x.boost);
  if (run === n) return `${name} ${n}번째 시도까지`;
  return `${name} ${n}번 (시도별 표 참고)`;
}

/** 여러 단계를 이어서 올릴 때. 장인의 기운은 첫 단계에만 있고, 가진 재료는 앞 단계부터 쓴다 */
export function refineRange(part: number, from: number, to: number, artisan: number, mat: Materials, mode: BoostMode = 'best') {
  let own = mat.own;
  const rows: { level: number; plan: RefinePlan }[] = [];
  for (let level = from; level < to; level++) {
    const plan = refinePlan(part, level, level === from ? artisan : 0, { ...mat, own }, mode);
    own = own.map((n, k) => Math.max(0, n - (plan.used[k] ?? 0)));
    rows.push({ level, plan });
  }
  const sum = (f: (x: RefinePlan) => number) => rows.reduce((s, x) => s + f(x.plan), 0);
  return { rows, cost: sum((x) => x.cost), worst: sum((x) => x.worst), mean: sum((x) => x.mean), used: MATERIALS.map((_, k) => sum((x) => x.used[k])) };
}
