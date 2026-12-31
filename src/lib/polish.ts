import { POLISH, type PolishKey } from './data';
import type { EffectLine, Env, PolishGear } from './types';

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

export const GEAR_GRADES = ['영웅', '전설', '유물', '고대', '에스더'];
/** 이 부위에 있는 등급. 에스더는 무기뿐이다 */
export const gradesOf = (part: number) => (part ? GEAR_GRADES.slice(0, 4) : GEAR_GRADES);
/** 일부 장비에만 붙는 추가 효과 "장비 기본 효과 +n%" */
export const BONUS = [0, 3, 6, 10];
export const MAX_POLISH = 5;
/** 등급별 0단계의 아이템 레벨. 고대까지는 5단계가 윗등급 0단계와 같다. 에스더는 5단계(1865레벨)만 보고 거꾸로 셌다 */
const BASE_LEVEL: Record<string, number> = { 영웅: 1725, 전설: 1750, 유물: 1775, 고대: 1800, 에스더: 1840 };
/** 한 단계 연마에 드는 골드. [무기 공격력 부위, 나머지] */
const COST: Record<string, [number, number]> = { 전설: [2500, 750], 유물: [5000, 1500], 고대: [15000, 4500] };

export const itemLevel = (grade: string, stage: number) => BASE_LEVEL[grade] + stage * 5;
export const stageOf = (g: PolishGear) => (g.lv - BASE_LEVEL[g.g]) / 5;
export const polishCost = (part: number, grade: string) => COST[grade]?.[GEAR[part][1]] ?? 0;

/** 아이템 레벨 lv일 때 이 부위의 기본 능력치. bonus는 장비 기본 효과 추가 % */
export const amount = (part: number, lv: number, bonus = 0) => GEAR[part][2] * STEP ** ((lv - 1750) / 5) * (1 + bonus / 100);

/** part의 아이템 레벨을 to로(다른 장비면 추가 효과도 bonus로) 바꿨을 때 전투력 %. 못 읽은 부위는 같은 묶음의 평균 레벨로 본다 */
export function gearGain(gear: (PolishGear | null)[], part: number, from: number, to: number, bonus = gear[part]?.b): number {
  const group = GEAR.map((_, i) => i).filter((i) => GEAR[i][1] === GEAR[part][1]);
  const known = group.flatMap((i) => (i !== part && gear[i] ? [gear[i]!.lv] : []));
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : from;
  const total = group.reduce((s, i) => s + amount(i, i === part ? from : (gear[i]?.lv ?? mean), gear[i]?.b), ELSEWHERE[GEAR[part][1]]);
  return (Math.sqrt(1 + (amount(part, to, bonus) - amount(part, from, gear[part]?.b)) / total) - 1) * 100;
}

/** 여러 부위를 한꺼번에 바꿨을 때의 전투력 비율. 원래 못 읽은 부위를 채운 것은 상승으로 치지 않는다 */
export function gearRatio(now: (PolishGear | null)[], base: (PolishGear | null)[]): number {
  let ratio = 1;
  for (const group of [0, 1]) {
    const parts = GEAR.map((_, i) => i).filter((i) => GEAR[i][1] === group);
    const known = parts.flatMap((i) => base[i]?.lv ?? []);
    if (!known.length) continue;
    const mean = known.reduce((a, b) => a + b, 0) / known.length;
    const total = (gear: (PolishGear | null)[]) => parts.reduce((s, i) => {
      const g = (base[i] && gear[i]) || base[i];
      return s + amount(i, g?.lv ?? mean, g?.b);
    }, ELSEWHERE[group]);
    ratio *= Math.sqrt(total(now) / total(base));
  }
  return ratio;
}

/** 특수 효과(극대화·숙련도·가호·성흔) 1포인트의 전투력 % */
export const SPECIAL_GAIN = 0.02;

// ---- 고대·에스더 장비의 연마 효과 ----
const hasLines = (g?: string) => g === '고대' || g === '에스더';
/** 효과마다 있는 수치의 개수. 마지막은 번뜩임 */
export const LINE_STEPS = 7;
/** part의 k번째 줄(0부터)에 나올 수 있는 효과 */
export const lineOptions = (part: number, k: number) => POLISH[`${GEAR[part][1] === 0 ? 'w' : 'a'}${k === 2 || k === 4 ? '35' : '12'}` as PolishKey];
/** 특수 효과의 실제 이름은 부위와 역할에 따라 다르다 */
export const lineName = (part: number, name: string, sup?: boolean) =>
  !name.startsWith('특수') ? name.replace(' %', '') : part < 2 || (part > 3 && part < 10) ? (sup ? '가호' : '극대화') : sup ? '성흔' : '숙련도';
/** 전투력을 올리는 효과인지. 마나, 생명력, 무력화는 오른다는 근거를 찾지 못해 0으로 본다 */
export const raisesPower = (name: string) => !/마나|생명력|무력화/.test(name);
/** 연마 효과 한 줄의 전투력 % */
export const polishLineGain = (env: Env, name: string, v: number) =>
  !raisesPower(name) ? 0 : name.startsWith('특수') ? v * SPECIAL_GAIN : name.startsWith('무기') ? v / 2 : name.startsWith('기본') ? (v / env.atk) * 100 : (v / env.stat) * 50;

/** 고대·에스더 장비에 붙은 줄. 단계 수만큼 있고, 새로 생긴 줄은 아직 고르지 않은 -1이다 */
export const gearLines = (g: PolishGear | null | undefined): (number | null)[] =>
  g && hasLines(g.g) ? Array.from({ length: Math.min(MAX_POLISH, Math.max(0, stageOf(g))) }, (_, k) => (g.fx && k in g.fx ? g.fx[k] : -1)) : [];

/** 연마 효과가 원래보다 더해 준 전투력 %. 원래 못 읽은 줄은 비교하지 않는다 */
export function lineChange(env: Env, part: number, now: PolishGear | null | undefined, base: PolishGear | null | undefined): number {
  if (!now || !base) return 0;
  const before = gearLines(base);
  const value = (k: number, id: number | null | undefined) => {
    if (id == null || id < 0) return 0;
    const [name, , v] = lineOptions(part, k)[Math.floor(id / LINE_STEPS)];
    return polishLineGain(env, name, v[id % LINE_STEPS]);
  };
  const after = gearLines(now);
  let sum = 0;
  for (let k = 0; k < MAX_POLISH; k++) if (before[k] !== null) sum += value(k, after[k]) - value(k, before[k]);
  return sum;
}

/** 읽은 연마 효과를 줄 번호로 바꾼다 */
export const readLines = (part: number, lines: EffectLine[]): (number | null)[] =>
  lines.map((x, k) => {
    const options = lineOptions(part, k);
    const i = options.findIndex(([name]) => (name.startsWith('특수') ? /극대화|숙련도|가호|성흔/.test(x.name) : name.replace(' %', '') === x.name && name.endsWith('%') === x.pct));
    const j = i < 0 ? -1 : options[i][2].findIndex((v) => Math.abs(v - x.value) < v * 0.02);
    return j < 0 ? null : i * LINE_STEPS + j;
  });

/** 효과 합계에 쓸 연마 효과 */
export const polishEffects = (gear: (PolishGear | null)[], sup?: boolean): EffectLine[] =>
  gear.flatMap((g, part) => gearLines(g).flatMap((id, k) => {
    if (id == null || id < 0) return [];
    const [name, , v] = lineOptions(part, k)[Math.floor(id / LINE_STEPS)];
    return [{ src: '연마' as const, name: lineName(part, name, sup), value: v[id % LINE_STEPS], pct: name.endsWith('%') }];
  }));

const KIND: Record<string, RegExp> = { 견갑: /견갑|어깨/ };

/** 장비 목록에서 부위별 등급과 아이템 레벨을 찾는다. 등급과 레벨이 연마 단계로 맞아떨어지지 않으면 비운다 */
export function readGear(items: { type: string; grade?: string; lv?: number; bonus?: number; polish?: EffectLine[] }[]): (PolishGear | null)[] {
  return GEAR.map(([name], part) => {
    const [type, nth] = name.split(' ');
    const x = items.filter((i) => (KIND[type] ?? new RegExp(type)).test(i.type))[nth ? +nth - 1 : 0];
    if (!x?.grade || !x.lv || !(x.grade in BASE_LEVEL)) return null;
    const g: PolishGear = { g: x.grade, lv: x.lv };
    const stage = stageOf(g);
    if (!(Number.isInteger(stage) && stage >= 0 && stage <= MAX_POLISH)) return null;
    if (x.bonus) g.b = x.bonus;
    if (hasLines(g.g) && stage > 0) {
      const lines = readLines(part, x.polish ?? []);
      g.fx = Array.from({ length: stage }, (_, k) => lines[k] ?? null);
    }
    return g;
  });
}

/** 추가 효과 "장비 기본 효과 +6.00%"의 6. 없으면 undefined */
export const parseBonus = (tooltip?: string) => {
  const m = String(tooltip ?? '').replace(/<[^>]*>/g, ' ').match(/장비\s*기본\s*효과\s*\+?\s*([\d.]+)\s*%/);
  return m ? +m[1] : undefined;
};

export const parseItemLevel = (tooltip?: string) => {
  const m = String(tooltip ?? '').replace(/<[^>]*>/g, ' ').match(/아이템\s*레벨\s*([\d,]+)/);
  return m ? +m[1].replace(/,/g, '') : undefined;
};
