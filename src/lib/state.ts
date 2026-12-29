import { ENV_FIELDS } from './data';
import * as store from './store';
import type { AppState, Character, Env } from './types';

const clone = <T,>(x: T): T => structuredClone(x);

const demoCharacter = (): AppState['h'] => ({
  ref: [18, 12, 17, 17, 17, 17, 17, 10],
  eng: [['원한', 4, 3], ['돌격대장', 4, 3], ['예리한 둔기', 3, 2], ['아드레날린', 2, 2], ['저주받은 인형', 1, 1]],
  gem: [8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7],
  cp: 3000,
  bad: [],
  ov: {},
  my: [],
  m: { gem: {}, book: {} },
  est: 1,
  demo: 1,
});

const sample = (): AppState => ({
  v: 1,
  s: [
    [5, 0, 2, 20, 20], [4, 0, 7, 12, 20], [5, 0, 7, 20, 20], [3, 0, 1, 20, 20],
    [2, 0, 20, 20, 20], [4, 0, 8, 17, 20], [1, 0, 20, 20, 20], [4, 0, 3, 6, 20],
  ],
  e: Object.fromEntries(ENV_FIELDS.map((f) => [f.key, f.initial])) as unknown as Env,
  budget: 1000000,
  gtype: 'a',
  gmod: '0',
  c: { slot: 4, p: 8, l0: 8, l1: 7, l2: 20, price: 300000 },
  h: demoCharacter(),
  coef: 2,
});

export const characterOf = (st: AppState): Character =>
  clone({ s: st.s, ref: st.h.ref, eng: st.h.eng, gem: st.h.gem, cp: st.h.cp, bad: st.h.bad });

export function withCharacter(st: AppState, c: Character): AppState {
  const { s, ...rest } = clone(c);
  return { ...st, s, h: { ...st.h, ...rest } };
}

export const slotKey = (c: Character, i: number) => JSON.stringify([c.s[i][0], c.s[i].slice(2), c.bad.includes(i)]);

/** 위상 경험치를 뺀 비교용 문자열 */
const fingerprint = (c: Character) => JSON.stringify([c.ref, c.eng, [...c.gem].sort(), c.cp, c.s.map((_, i) => slotKey(c, i))]);

export const isEdited = (st: AppState) => !!st.base && fingerprint(characterOf(st)) !== fingerprint(st.base);

/** 원래 상태로 되돌린다. 위상이 같은 슬롯의 경험치는 남긴다 */
export function resetCharacter(st: AppState): AppState {
  if (!st.base) return st;
  const c = clone(st.base);
  c.s.forEach((s, i) => { if (st.s[i][0] === s[0]) s[1] = st.s[i][1]; });
  return withCharacter(st, c);
}

export function loadState(): AppState {
  const saved = store.get<AppState>('state');
  const st = saved?.v === 1 ? saved : sample();
  st.h = { ...demoCharacter(), ...st.h };
  st.base ??= characterOf(st);
  // 예전 기본값(1)으로 저장된 스킬 위력 가치를 한 번만 2부 분석값으로 올린다
  if (!st.coef) {
    if (st.e.w0 === 1) st.e.w0 = 1.21;
    st.coef = 2;
  }
  return st;
}
