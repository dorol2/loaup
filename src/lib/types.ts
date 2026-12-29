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
}

/** 직접 고칠 수 있는 캐릭터 상태 */
export interface Character {
  s: InfusionSlot[];
  ref: (number | null)[];
  eng: Engraving[];
  gem: number[];
  cp: number;
  bad: number[]; // 읽지 못한 마력 주입 슬롯 번호
}

export interface Market {
  gem: Record<number, number>;
  book: Record<string, number>;
}

export interface CustomCandidate {
  k: string;
  n: string;
  p: number;
  c: number;
}

export interface Scroll {
  slot: number;
  p: number;
  l0: number;
  l1: number;
  l2: number;
  price: number;
}

/** localStorage에 저장되는 전체 상태. React 이전 버전과 모양이 같다 */
export interface AppState {
  v: 1;
  s: InfusionSlot[];
  e: Env;
  budget: number;
  gtype: SlotKind;
  gmod: string;
  c: Scroll;
  h: Omit<Character, 's'> & {
    ov: Record<string, { g?: number; c?: number }>;
    my: CustomCandidate[];
    m: Market;
    est: number;
    demo: number;
  };
  base?: Character;
  coef?: number;
}
