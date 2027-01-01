import type { Env, SlotKind } from './types';

// ---- 마력 주입 ----
export const OPTION_NAMES = ['스킬 위력', '스킬 피해', '기본 공격력', '힘민지', '그 외'];
export const GRADE_NAMES = ['최하', '하', '중', '상', '최상'];

/** 공식 확률: 옵션 종류, 옵션 등급(최하급부터) */
export const KIND_PROB = [0.045, 0.07, 0.105, 0.18, 0.6];
export const GRADE_PROB = [0.32, 0.28, 0.24, 0.105, 0.055];

/** 1위상 옵션 수치. [종류][등급], 유저들이 정리한 값 */
export const OPTION_BASE: Record<SlotKind, number[][]> = {
  b: [
    [0.33, 0.45, 0.56, 1.11, 1.5],
    [0.24, 0.32, 0.4, 1.11, 1.5],
    [520, 690, 860, 1730, 3250],
    [2550, 3400, 4250, 8500, 17000],
  ],
  a: [
    [0.11, 0.15, 0.18, 0.37, 0.5],
    [0.08, 0.11, 0.14, 0.37, 0.5],
    [170, 230, 280, 570, 1080],
    [850, 1130, 1410, 2830, 5670],
  ],
};

/**
 * 서포터의 스킬 위력 지원·스킬 피해 지원에 표시되는 1위상 수치. 표시만 딜러의 1/3이고 전투력에는 같은 등급의 딜러 옵션만큼
 * 들어간다. 2026-12-30 시뮬레이터에서 바드로 확인했고, 보구의 하급과 상급은 장신구와의 비율로 채웠다
 */
export const SUPPORT_BASE: Record<SlotKind, number[][]> = {
  b: [[0.11, 0.15, 0.18, 0.37, 0.5], [0.08, 0.11, 0.14, 0.37, 0.5]],
  a: [[0.04, 0.05, 0.06, 0.12, 0.17], [0.03, 0.04, 0.05, 0.12, 0.17]],
};
/** 화면에 적는 1위상 수치 */
export const shownBase = (kind: SlotKind, option: number, support?: boolean) =>
  (support && SUPPORT_BASE[kind][option]) || OPTION_BASE[kind][option];
export const optionName = (option: number, support?: boolean) => OPTION_NAMES[option] + (support && option < 2 ? ' 지원' : '');

/** 위상 1단계당 기본 공격력 증가(%) */
export const PHASE_STEP: Record<SlotKind, number> = { b: 0.233, a: 0.078 };
export const INFUSE_GOLD: Record<SlotKind, number> = { b: 3000, a: 1000 };
export const CORES_PER_INFUSE = 10;
export const MAX_PHASE = 11;

/** 위상 구간별 [주입 즉시 상승 확률, 주입 경험치, 변성 즉시 상승 확률, 변성 경험치] */
export const phaseRates = (phase: number): [number, number, number, number] =>
  phase < 5 ? [0.027, 180, 0.0065, 45] : phase < 8 ? [0.018, 140, 0.0045, 35] : [0.01, 100, 0.0025, 25];
export const phaseNeed = (phase: number) => 9000 + 1000 * phase;

export const SLOTS: [string, SlotKind][] = [
  ['성물', 'b'],
  ['인장', 'b'],
  ['목걸이', 'a'],
  ['귀걸이 1', 'a'],
  ['귀걸이 2', 'a'],
  ['반지 1', 'a'],
  ['반지 2', 'a'],
  ['팔찌', 'a'],
];

export const PHASES = Array.from({ length: MAX_PHASE }, (_, i) => i + 1);

// ---- 마력 주입 주문서 ----
/** 거래소에서 사는 주문서의 [위상, 옵션 3줄]. 1등급부터, 목걸이·귀걸이·반지가 모두 같다 */
export const SCROLLS: [phase: number, lines: number[]][] = [
  [9, [4, 8, 8]], [8, [4, 4, 20]], [7, [3, 8, 8]], [5, [4, 1, 5]], [3, [3, 1, 5]], [1, [8, 7, 6]],
];
export const SCROLL_PARTS = ['목걸이', '귀걸이', '반지'] as const;
/** 주문서 시세를 담는 이름. 예: 반지4 */
export const scrollKey = (part: string, grade: number) => part + grade;
/** 2026-12-30 거래소 최저가. 불러오기 전에만 쓴다 */
const SCROLL_START: Record<(typeof SCROLL_PARTS)[number], number[]> = {
  목걸이: [7799999, 4000000, 1370000, 248000, 49998, 151],
  귀걸이: [10000000, 5120000, 1999999, 377777, 78900, 54],
  반지: [8699999, 3800000, 1133222, 227000, 33998, 42],
};
export const SCROLL_PRICE: Record<string, number> = Object.fromEntries(
  SCROLL_PARTS.flatMap((part) => SCROLL_START[part].map((price, i) => [scrollKey(part, i + 1), price])),
);

// ---- 재련 ----
export const REFINE_PARTS = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑', '허리띠'];
/**
 * 재련 level→level+1에서 무기 공격력(무기·완갑)과 힘·민첩·지능(방어구)이 늘어나는 양. 시뮬레이터의 홍차향
 * (무기·완갑 25, 방어구 21단계)이 가진 합계를 100,000으로 본다. 방어구 11단계부터와 무기의 여러 단계는 잰 값이고
 * 사이는 방어구의 모양을 따라 채웠다
 */
export const REFINE_STEP = {
  weapon: [536, 544, 552, 561, 569, 577, 609, 620, 631, 642, 660, 668, 692, 716, 740, 921, 971, 997, 1024, 1049, 1307, 1359, 1412, 1440, 1512],
  armor: [193, 196, 199, 202, 205, 207, 219, 223, 227, 231, 235, 241, 249, 258, 267, 317, 334, 343, 352, 361, 446, 464, 482, 492, 510],
};

// ---- 보석, 각인 ----
/** 보석 1개를 한 레벨 올릴 때 전투력 %. 시뮬레이터에서 기상술사와 슬레이어로 잰 값의 가운데. 6→7레벨만 추정 */
export const GEM_GAIN: Record<number, number> = { 6: 0.58, 7: 0.58, 8: 0.58, 9: 0.58, 10: 0.58, 11: 0.37 };
/** 각인은 유물 단계와 슬롯 단계가 똑같이 1 ÷ (이 값 + 지금까지의 단계 합)만큼 올린다. 시뮬레이터에서 잰 값 */
export const ENGRAVING_BASE = 154;

/** 보석 1개의 기본 공격력 %. 9·10레벨은 2부 캐릭터로, 7·8·11·12레벨은 시뮬레이터의 위상 효율에서 거꾸로 구했다. 6레벨은 1부 값 */
export const GEM_ATTACK: Record<number, number> = { 6: 0.45, 7: 0.6, 8: 0.8, 9: 1, 10: 1.2, 11: 1.4, 12: 1.6 };

// ---- 연마: [이름, 등장 확률 %, 일반 6단계와 번뜩임 수치]. 이름과 확률, 최저~최고 수치는 공식 확률 공개와 같고 중간 수치는 유저들이 정리한 값 ----
export type PolishKey = 'w12' | 'w35' | 'a12' | 'a35';
export const POLISH: Record<PolishKey, [string, number, number[]][]> = {
  w12: [
    ['무기 공격력 %', 5, [0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.9]],
    ['기본 공격력', 8, [600, 720, 840, 960, 1080, 1200, 1800]],
    ['힘·민첩·지능', 12, [3900, 4680, 5460, 6240, 7020, 7800, 11700]],
    ['최대 마나', 25, [9, 12, 15, 18, 21, 24, 36]],
    ['최대 생명력', 25, [500, 600, 700, 800, 900, 1000, 1500]],
    ['무력화 피해 %', 25, [0.17, 0.2, 0.23, 0.26, 0.29, 0.33, 0.5]],
  ],
  w35: [
    ['특수 효과', 5, [15, 18, 21, 24, 27, 30, 45]],
    ['무기 공격력 %', 8, [0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 1.2]],
    ['기본 공격력', 12, [600, 720, 840, 960, 1080, 1200, 1800]],
    ['최대 마나', 25, [19, 24, 30, 36, 42, 48, 72]],
    ['최대 생명력', 25, [1000, 1200, 1400, 1600, 1800, 2000, 3000]],
    ['무력화 피해 %', 25, [0.33, 0.39, 0.46, 0.53, 0.6, 0.67, 1]],
  ],
  a12: [
    ['무기 공격력 %', 5, [0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.3]],
    ['기본 공격력', 8, [200, 240, 280, 320, 360, 400, 600]],
    ['힘·민첩·지능', 12, [1300, 1560, 1820, 2080, 2340, 2600, 3900]],
    ['최대 마나', 25, [3, 4, 5, 6, 7, 8, 12]],
    ['최대 생명력', 25, [160, 194, 228, 262, 296, 330, 500]],
    ['무력화 피해 %', 25, [0.05, 0.06, 0.07, 0.08, 0.09, 0.11, 0.17]],
  ],
  a35: [
    ['특수 효과', 5, [5, 6, 7, 8, 9, 10, 15]],
    ['무기 공격력 %', 8, [0.13, 0.15, 0.18, 0.2, 0.23, 0.26, 0.4]],
    ['기본 공격력', 12, [200, 240, 280, 320, 360, 400, 600]],
    ['최대 마나', 25, [6, 8, 10, 12, 14, 16, 24]],
    ['최대 생명력', 25, [330, 396, 462, 528, 594, 660, 1000]],
    ['무력화 피해 %', 25, [0.11, 0.13, 0.15, 0.17, 0.19, 0.22, 0.33]],
  ],
};

// ---- 시세와 캐릭터 입력란 ----
export const ENV_FIELDS: { key: Exclude<keyof Env, 'ps'>; label: string; initial: number; options?: [number, string][] }[] = [
  { key: 'pa', label: '장신구 마력핵 가격', initial: 259 },
  { key: 'pb', label: '보구 마력핵 가격', initial: 720 },
  { key: 'bundle', label: '가격의 묶음 수량', initial: 1, options: [[1, '1'], [10, '10'], [100, '100']] },
  { key: 'mod', label: '변성 사용', initial: 0, options: [[0, '안 씀'], [3, '3회까지']] },
  { key: 'pc', label: '마력 제어기 1개 가치', initial: 0 },
  { key: 'atk', label: '내 기본 공격력', initial: 700000 },
  { key: 'stat', label: '내 힘·민첩·지능', initial: 1800000 },
  { key: 'w0', label: '스킬 위력 1%의 가치 (스킬 피해 = 1)', initial: 1.35 },
  { key: 'w1', label: '스킬 피해 1%의 가치', initial: 1 },
];

// ---- 목표 전투력 ----
/** 레이드 입장에 필요한 최소 전투력. 2026-12-30부터 아이템 레벨 없이 이것만 본다 */
export const RAID_CUTS: [power: number, raid: string][] = [
  [1000, '지평의 성당 노말'], [1250, '세르카 노말'], [2000, '벨가르딘 노말'],
  [2350, '지평의 성당 하드'], [2650, '세르카 하드'], [3400, '벨가르딘 하드'],
  [3900, '지평의 성당 마스터'], [4400, '세르카 마스터'], [5700, '벨가르딘 마스터'],
  [6900, '세르카 나이트메어'], [8800, '벨가르딘 나이트메어'],
];
/** 황금 나침반 보상 단계가 바뀌는 전투력(추정). 2~9단계 */
export const REWARD_POWER = [1100, 2200, 4750, 6100, 7500, 9600, 12700, 16100];

/** 고를 만한 다음 목표. 다음 레이드 컷과 다음 나침반 보상 단계를 낮은 것부터 */
export function nextGoals(power: number): { power: number; name: string }[] {
  const raid = RAID_CUTS.find(([x]) => x > power);
  const stage = REWARD_POWER.findIndex((x) => x > power);
  return [
    ...(raid ? [{ power: raid[0], name: raid[1] }] : []),
    ...(stage >= 0 ? [{ power: REWARD_POWER[stage], name: `나침반 보상 ${stage + 2}단계` }] : []),
  ].sort((a, b) => a.power - b.power);
}
/** 처음에 넣어 둘 목표. 레이드 컷이 먼저고, 모두 넘었으면 500 단위로 올린다 */
export const nextGoal = (power: number) =>
  RAID_CUTS.find(([x]) => x > power)?.[0] ?? REWARD_POWER.find((x) => x > power) ?? Math.ceil(power / 500 + 1) * 500;

// ---- 직업 문양: 공식 홈페이지 전투정보실의 파일 이름 ----
export const JOB_EMBLEM: Record<string, string> = {
  디스트로이어: 'destroyer', 워로드: 'warlord', 버서커: 'berserker', 홀리나이트: 'holyknight', 슬레이어: 'berserker_female', 발키리: 'holyknight_female',
  배틀마스터: 'battle_master', 인파이터: 'infighter', 기공사: 'force_master', 창술사: 'lance_master', 스트라이커: 'battle_master_male', 브레이커: 'infighter_male',
  데빌헌터: 'devil_hunter', 블래스터: 'blaster', 호크아이: 'hawk_eye', 스카우터: 'scouter', 건슬링어: 'devil_hunter_female',
  바드: 'bard', 서머너: 'summoner', 아르카나: 'arcana', 소서리스: 'elemental_master',
  블레이드: 'blade', 데모닉: 'demonic', 리퍼: 'reaper', 소울이터: 'soul_eater',
  도화가: 'yinyangshi', 기상술사: 'weather_artist', 환수사: 'alchemist', 차원술사: 'dimension_master', 가디언나이트: 'dragon_knight',
};
