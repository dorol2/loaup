import { REFINE_PARTS } from './data';
import type { Materials } from './types';

/** 재련 재료. Materials의 가격과 보유 수량도 이 순서를 따른다 */
export const MATERIALS = ['생명의 파괴석', '생명의 수호석', '루멘테르 융화 재료', '위대한 불씨', '위대한 바늘'] as const;
/** 2026-12-30 거래소 개당 가격. 불러오기 전에만 쓴다 */
export const MATERIAL_PRICE = [28, 4, 109, 525, 301];

type Row = [gold: number, stone: number, fusion: number, booster: number];
/** 시도 1회에 드는 골드, 돌, 융화 재료, 불씨(바늘). 로아업 재련 계산기의 평균 비용에서 역산한 값 */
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

/** 성공까지의 평균 시도, 불씨를 넣는 평균 시도(확정 시도에는 넣지 않는다), 최대 시도 */
export function refineTries(rate: number, artisan = 0) {
  let reach = 1, mean = 0, boosted = 0, worst = 0;
  for (let art = artisan / 100; ; art += rate / ARTISAN) {
    worst++;
    mean += reach;
    if (art >= 1 - 1e-9) return { mean, boosted, worst };
    boosted += reach;
    reach *= 1 - rate;
    if (reach < 1e-12) return { mean, boosted, worst };
  }
}

export interface RefineCost {
  cost: number;
  worst: number; // 장기백까지 갔을 때의 비용
  mean: number;
  boost: boolean;
  used: number[]; // 재료별 평균 사용량
}

/** level → level+1 평균 비용. 불씨(바늘)를 쓰는 쪽과 안 쓰는 쪽 중 싼 쪽을 고른다 */
export function refineCost(part: number, level: number, artisan: number, mat: Materials): RefineCost {
  const [gold, stone, fusion, booster] = (part === 0 ? WEAPON : part === 1 ? BRACER : ARMOR)[level];
  const rate = (part === 1 ? BRACER_RATE : RATE)[level];
  const stoneId = part < 2 ? 0 : 1;
  const boosterId = part < 2 ? 3 : 4;
  const options = [false, true].map((boost) => {
    const t = refineTries(Math.min(1, boost ? rate * 2 : rate), artisan);
    const amounts = (tries: number, boosted: number) => {
      const a = [0, 0, fusion * tries, 0, 0];
      a[stoneId] = stone * tries;
      if (boost) a[boosterId] = booster * boosted;
      return a;
    };
    const price = (tries: number, boosted: number) =>
      gold * tries + amounts(tries, boosted).reduce((s, n, i) => s + Math.max(0, n - (mat.own[i] ?? 0)) * mat.price[i], 0);
    return { cost: price(t.mean, t.boosted), worst: price(t.worst, t.worst - 1), mean: t.mean, boost, used: amounts(t.mean, t.boosted) };
  });
  return options[0].cost <= options[1].cost ? options[0] : options[1];
}

export const boosterName = (part: number) => (part < 2 ? '불씨' : '바늘');
export const partName = (part: number) => REFINE_PARTS[part];
