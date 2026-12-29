import type { Env, SlotKind } from './types';

// ---- 마력 주입 ----
export const OPTION_NAMES = ['스킬 위력', '스킬 피해', '기본 공격력', '힘민지', '그 외'];
export const GRADE_NAMES = ['최하', '하', '중', '상', '최상'];

/** 공식 확률: 옵션 종류, 옵션 등급(최하급부터) */
export const KIND_PROB = [0.045, 0.07, 0.105, 0.18, 0.6];
export const GRADE_PROB = [0.32, 0.28, 0.24, 0.105, 0.055];

/** 1위상 옵션 수치. [종류][등급], 유저 가이드 값 */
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

/** 옵션 선택 목록 [값, 이름] */
export const OPTION_CHOICES: [number, string][] = [
  [20, '그 외 / 비어 있음'],
  ...[0, 1, 2, 3].flatMap((k) =>
    [4, 3, 2, 1, 0].map((g): [number, string] => [k * 5 + g, `${OPTION_NAMES[k]} ${GRADE_NAMES[g]}`]),
  ),
];

// ---- 재련 ----
export const REFINE_PARTS = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑', '허리띠'];
/** 재련 level→level+1의 전투력 %. 로펙 시뮬레이터에서 구간별로 잰 값에 맞춰 [단계, %] 사이를 직선으로 잇는다. 무기와 완갑은 같다 */
const REFINE_GAIN = {
  weapon: [[0, 0.35], [10, 0.37], [15, 0.455], [20, 0.7], [24, 0.765]],
  armor: [[0, 0.102], [6, 0.1085], [11, 0.127], [16, 0.15], [20, 0.214], [21, 0.23], [24, 0.25]],
};
export const refineGain = (part: number, level: number) => {
  const points = part < 2 ? REFINE_GAIN.weapon : REFINE_GAIN.armor;
  const i = Math.max(1, points.findIndex(([lv]) => lv >= level));
  const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
  return y0 + ((y1 - y0) * (level - x0)) / (x1 - x0);
};

// ---- 보석, 각인 ----
/** 보석 1개를 한 레벨 올릴 때 전투력 %. 10·11은 로펙 2부 값, 그 아래는 피해 +4%p와 기본 공격력으로 계산한 추정 */
export const GEM_GAIN: Record<number, number> = { 6: 0.53, 7: 0.53, 8: 0.53, 9: 0.53, 10: 0.57, 11: 0.37 };
/** 각인 1단계당 전투력 %. 2부 표본 분석값(로아 저울) */
export const ENGRAVING_GAIN = 0.64;

/** 보석 1개의 기본 공격력 %. 9·10레벨은 2부 캐릭터로 확인했고 6~8레벨은 1부 값, 11레벨부터는 확인하지 못했다 */
export const GEM_ATTACK: Record<number, number> = { 6: 0.45, 7: 0.6, 8: 0.8, 9: 1, 10: 1.2 };

// ---- 연마: [이름, 등장 확률 %, 일반 6단계와 번뜩임 수치]. 유저 가이드 값 ----
export type PolishKey = 'w12' | 'w35' | 'a12' | 'a35';
export const POLISH: Record<PolishKey, [string, number, number[]][]> = {
  w12: [
    ['무기 공격력 %', 5, [0.3, 0.36, 0.42, 0.48, 0.54, 0.6, 0.9]],
    ['기본 공격력', 8, [600, 720, 840, 960, 1080, 1200, 1800]],
    ['힘·민첩·지능', 12, [3900, 4680, 5460, 6240, 7020, 7800, 11700]],
  ],
  w35: [
    ['무기 공격력 %', 8, [0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 1.2]],
    ['기본 공격력', 12, [600, 720, 840, 960, 1080, 1200, 1800]],
  ],
  a12: [
    ['무기 공격력 %', 5, [0.1, 0.12, 0.14, 0.16, 0.18, 0.2, 0.3]],
    ['기본 공격력', 8, [200, 240, 280, 320, 360, 400, 600]],
    ['힘·민첩·지능', 12, [1300, 1560, 1820, 2080, 2340, 2600, 3900]],
  ],
  a35: [
    ['무기 공격력 %', 8, [0.13, 0.15, 0.18, 0.2, 0.23, 0.26, 0.4]],
    ['기본 공격력', 12, [200, 240, 280, 320, 360, 400, 600]],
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
/** 레이드 보상 단계가 바뀌는 전투력(로펙 표기). 2~9단계 */
export const REWARD_POWER = [1100, 2200, 4750, 6100, 7500, 9600, 12700, 16100];

// ---- 직업 문양: 공식 홈페이지 전투정보실의 파일 이름 ----
export const JOB_EMBLEM: Record<string, string> = {
  디스트로이어: 'destroyer', 워로드: 'warlord', 버서커: 'berserker', 홀리나이트: 'holyknight', 슬레이어: 'berserker_female', 발키리: 'holyknight_female',
  배틀마스터: 'battle_master', 인파이터: 'infighter', 기공사: 'force_master', 창술사: 'lance_master', 스트라이커: 'battle_master_male', 브레이커: 'infighter_male',
  데빌헌터: 'devil_hunter', 블래스터: 'blaster', 호크아이: 'hawk_eye', 스카우터: 'scouter', 건슬링어: 'devil_hunter_female',
  바드: 'bard', 서머너: 'summoner', 아르카나: 'arcana', 소서리스: 'elemental_master',
  블레이드: 'blade', 데모닉: 'demonic', 리퍼: 'reaper', 소울이터: 'soul_eater',
  도화가: 'yinyangshi', 기상술사: 'weather_artist', 환수사: 'alchemist', 차원술사: 'dimension_master', 가디언나이트: 'dragon_knight',
};
