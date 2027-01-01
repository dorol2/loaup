// localStorage 접근. 시크릿 모드 등에서 막혀도 화면은 동작해야 한다
const PREFIX = 'loa-infuse:';

/**
 * 저장하는 이름. 둘이 같은 이름을 쓰면 서로 덮어쓰므로 모두 여기에 적는다.
 * 값을 바꾸면 이미 저장한 것을 못 읽는다. 임시로 받아 둔 것은 모양이 바뀔 때 숫자를 올려 새로 받게 한다
 */
export const KEY = {
  // 직접 저장한 것
  state: 'state',
  apiKey: 'key',
  lastCharacter: 'last',
  people: 'people',
  marketItems: 'items',
  marketItemsShown: 'itemsShown',
  marketSearches: 'searches',
  compassPrices: 'compassPrices',
  compassIcons: 'compassIcons2', // 처음 것에는 성물을 인장으로 잘못 기억한 것이 있어 버린다
  compassRoster: 'compassRoster',
  // API에서 받아 둔 것
  roster: 'roster',
  powers: 'powers',
  categories: 'cats',
  tracked: 'tracked',
  corePrices: 'price2',
  materials: 'mat',
  scrolls: 'scroll2',
  coreCategory: 'cat',
  scrollCategory: 'scrollcat',
} as const;

/** 캐릭터나 각인마다 따로 저장하는 것. 이름 뒤에 캐릭터 이름 등을 붙인다 */
export const KEY_OF = {
  memo: (name: string) => `memo:${name}` as const,
  /** api/character.ts의 CharacterData 모양이 바뀌면 숫자를 올린다 */
  character: (name: string) => `char10:${name}` as const,
  compass: (name: string) => `compass:${name}` as const,
  market: (engravings: string) => `extra:${engravings}` as const,
};

/** 여기에 적은 이름만 쓸 수 있다 */
export type Key = (typeof KEY)[keyof typeof KEY] | ReturnType<(typeof KEY_OF)[keyof typeof KEY_OF]>;

export function get<T>(key: Key): T | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export function set(key: Key, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: Key) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
}

/** prefix로 시작하는 항목을 keep만 남기고 지운다 */
export function prune(prefix: string, keep: Key) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX + prefix) && k !== PREFIX + keep) localStorage.removeItem(k);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
}
