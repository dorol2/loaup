import type { PolishGear } from './types';

/**
 * 연마와 장비 등급이 올리는 전투력.
 *
 *   전투력 ∝ √(무기·완갑·인장·성물의 무기 공격력 합 × 방어구·장신구의 힘·민첩·지능 합)
 *
 * 부위별 능력치는 공식 홈페이지 전투정보실의 기본 효과 값이다(2026-12-30). 아이템 레벨이 5 오를 때마다 STEP배가 된다.
 * 능력치가 전투력으로 바뀌는 식은 로펙 시뮬레이터에서 14부위를 0~5단계로 바꿔 확인했다. 로펙은 하의와 장갑의
 * 능력치가 서로 바뀌어 있어 두 부위는 로스트빌드와 비교했다. 재련은 따로 곱해져 이 비율을 바꾸지 않는다.
 */
const STEP = 1.02834;
/** 장비 밖에서 오는 [무기 공격력, 힘·민첩·지능]. 로스트빌드의 한 단계 증가분에서 거꾸로 구했다 */
const ELSEWHERE = [7000, 33700];
/** [부위, 묶음(0: 무기 공격력, 1: 힘·민첩·지능), 1750레벨의 능력치] */
export const GEAR: [name: string, group: 0 | 1, stat: number][] = [
  ['무기', 0, 98690], ['완갑', 0, 96773], ['성물', 0, 94858], ['인장', 0, 92942],
  ['투구', 1, 137336], ['견갑', 1, 146916], ['상의', 1, 110187], ['하의', 1, 119768], ['장갑', 1, 164482], ['허리띠', 1, 119768],
  ['목걸이', 1, 156500], ['귀걸이 1', 1, 135738], ['귀걸이 2', 1, 135738], ['반지 1', 1, 111784], ['반지 2', 1, 111784], ['팔찌', 1, 146917],
];

export const GEAR_GRADES = ['영웅', '전설', '유물', '고대'];
export const MAX_POLISH = 5;
/** 등급별 0단계의 아이템 레벨. 5단계는 윗등급 0단계와 같다 */
const BASE_LEVEL: Record<string, number> = { 영웅: 1725, 전설: 1750, 유물: 1775, 고대: 1800 };
/** 한 단계 연마에 드는 골드. [무기 공격력 부위, 나머지] */
const COST: Record<string, [number, number]> = { 전설: [2500, 750], 유물: [5000, 1500], 고대: [15000, 4500] };

export const itemLevel = (grade: string, stage: number) => BASE_LEVEL[grade] + stage * 5;
export const stageOf = (g: PolishGear) => (g.lv - BASE_LEVEL[g.g]) / 5;
export const polishCost = (part: number, grade: string) => COST[grade]?.[GEAR[part][1]] ?? 0;

/** 아이템 레벨 lv일 때 이 부위의 기본 능력치 */
export const amount = (part: number, lv: number) => GEAR[part][2] * STEP ** ((lv - 1750) / 5);

/** part의 아이템 레벨을 to로 바꿨을 때 전투력 %. 못 읽은 부위는 같은 묶음의 평균 레벨로 본다 */
export function gearGain(gear: (PolishGear | null)[], part: number, from: number, to: number): number {
  const group = GEAR.map((_, i) => i).filter((i) => GEAR[i][1] === GEAR[part][1]);
  const known = group.flatMap((i) => (i !== part && gear[i] ? [gear[i]!.lv] : []));
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : from;
  const total = group.reduce((s, i) => s + amount(i, i === part ? from : (gear[i]?.lv ?? mean)), ELSEWHERE[GEAR[part][1]]);
  return (Math.sqrt(1 + (amount(part, to) - amount(part, from)) / total) - 1) * 100;
}

/** 특수 효과(극대화·숙련도·가호·성흔) 1포인트의 전투력 % */
export const SPECIAL_GAIN = 0.02;

const KIND: Record<string, RegExp> = { 견갑: /견갑|어깨/ };

/** 장비 목록에서 부위별 등급과 아이템 레벨을 찾는다. 등급과 레벨이 연마 단계로 맞아떨어지지 않으면 비운다 */
export function readGear(items: { type: string; grade?: string; lv?: number }[]): (PolishGear | null)[] {
  return GEAR.map(([name]) => {
    const [type, nth] = name.split(' ');
    const x = items.filter((i) => (KIND[type] ?? new RegExp(type)).test(i.type))[nth ? +nth - 1 : 0];
    if (!x?.grade || !x.lv || !(x.grade in BASE_LEVEL)) return null;
    const g = { g: x.grade, lv: x.lv };
    const stage = stageOf(g);
    return Number.isInteger(stage) && stage >= 0 && stage <= MAX_POLISH ? g : null;
  });
}

export const parseItemLevel = (tooltip?: string) => {
  const m = String(tooltip ?? '').replace(/<[^>]*>/g, ' ').match(/아이템\s*레벨\s*([\d,]+)/);
  return m ? +m[1].replace(/,/g, '') : undefined;
};
