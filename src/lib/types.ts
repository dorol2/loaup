/** b: 보구(성물·인장), a: 장신구 */
export type SlotKind = 'b' | 'a';

/** [위상, 위상 경험치, 옵션1, 옵션2, 옵션3]. 옵션 = 종류 * 5 + 등급, 20 이상은 전투력과 무관한 옵션 */
export type InfusionSlot = number[];

/** [각인 이름, 각인서 단계 0~4, 슬롯 단계 0~7] */
export type Engraving = [string, number, number];

export interface Env {
  pa: number; // 장신구 마력핵 가격
  pb: number; // 보구 마력핵 가격
  bundle: number;
  mod: number; // 변성 횟수
  pc: number; // 제어기 가치
  atk: number;
  stat: number;
  w0: number; // 스킬 위력 1%의 가치
  w1: number; // 스킬 피해 1%의 가치
  ps?: number; // 기본 공격력 1%의 전투력 %. 환산한 값(marginal)에만 있다
}

/** 직접 고칠 수 있는 캐릭터 상태 */
export interface Character {
  s: InfusionSlot[];
  ref: (number | null)[];
  eng: Engraving[];
  gem: number[];
  cp: number;
  bad: number[]; // 읽지 못한 마력 주입 슬롯 번호
  gear: (PolishGear | null)[]; // 부위별 등급과 아이템 레벨. 순서는 polish.ts의 GEAR
  sup?: boolean; // 서포터. 스킬 위력·피해가 "지원" 옵션으로 나온다
}

/** 원정대 캐릭터 */
export interface RosterMember {
  name: string;
  server: string;
  job: string;
  itemLevel: number;
}

/** API가 주지 않아 직접 넣은 값. 캐릭터마다 따로 기억한다 */
export interface CharacterMemo {
  xp: [number, number][]; // 슬롯별 [위상, 위상 경험치]
  stat: number;
  ov: AppState['h']['ov'];
  my: CustomCandidate[];
  art?: number[];
  cal?: AppState['h']['cal'];
  own?: number[]; // 예전 저장분에는 없다
  plenty?: number[];
}

/** 재련 재료의 개당 가격과 이미 가진 수량(귀속 포함) */
export interface Materials {
  price: number[]; // 재련 재료의 개당 가격
  own: number[]; // 가진 수량. 재련 재료 5개 뒤에 장신구 마력핵, 보구 마력핵
  plenty?: number[]; // 세지 않고 넉넉하다고 표시한 재료의 번호
}

export type Tag = '확정' | '천장' | '확률' | '드롭';

/** 실제 전투력 변화로 맞춘 배율을 두는 단위 */
export type GainKind = 'weapon' | 'bracer' | 'armor' | 'gem' | 'engraving' | 'infusion';

/** 적용한 스펙업 한 건. before는 되돌릴 때 쓰는 직전 값 */
export interface PlanStep {
  name: string;
  tag: Tag;
  cost: number;
  points: number;
  before: { c: Character; art: number[]; own: number[]; ov: AppState['h']['ov']; my: CustomCandidate[] };
}

/** 장비 연마와 아크 그리드에서 읽은 효과 한 줄 */
export interface EffectLine {
  src: '연마' | '아크 그리드';
  name: string;
  value: number;
  pct: boolean;
}

/**
 * 장비 한 부위의 등급과 아이템 레벨. b는 추가 효과 "장비 기본 효과 +n%"의 n.
 * fx는 고대·에스더 장비의 연마 효과. 줄마다 polish.ts의 lineOptions에서 고른 것 * 7 + 수치 단계, 아직 고르지 않았으면 -1, 못 읽었으면 null
 */
export interface PolishGear { g: string; lv: number; b?: number; fx?: (number | null)[] }

/** 아크 그리드 젬. t: 종류 번호, w: 필요 의지력, p: 포인트, lv: 두 효과의 레벨 */
export interface GridGem { t: number; w: number; p: number; lv: [number, number] }

/** 아크 그리드 코어. k: 코어 번호, g: 등급, p: 포인트, w: 코어 의지력. 못 읽은 젬은 null */
export interface GridCore { k: number; g: string; p: number; w: number; gems: (GridGem | null)[] }

export interface Market {
  gem: Record<number, number>;
  book: Record<string, number>;
}

export interface CustomCandidate {
  k: string;
  n: string;
  p: number;
  c: number;
  t?: Tag;
}

/** 마력 주입 주문서 시세(scrollKey별) */
export interface ScrollMarket {
  price: Record<string, number>;
}

/** localStorage에 저장되는 전체 상태. React 이전 버전과 모양이 같다 */
export interface AppState {
  v: 1;
  s: InfusionSlot[];
  e: Env;
  budget: number;
  gtype: SlotKind;
  gmod: string;
  sc: ScrollMarket;
  h: Omit<Character, 's'> & {
    ov: Record<string, { g?: number; c?: number }>;
    my: CustomCandidate[];
    m: Market;
    est: number;
    demo: number;
    art: number[]; // 부위별 장인의 기운(%)
    cal: Partial<Record<GainKind, number>>;
    plan: PlanStep[];
    fx: EffectLine[]; // API에서 읽은 연마, 아크 그리드 효과
    grid: GridCore[]; // API에서 읽은 코어와 젬
    nopol?: boolean; // 추천에서 연마를 뺀다
    hide: Tag[]; // 후보에서 숨긴 방식
  };
  mat: Materials;
  target?: number;
  seek?: 'gold' | 'power'; // 추천을 쓸 골드로 찾을지, 목표 전투력으로 찾을지
  base?: Character;
  coef?: number;
}
