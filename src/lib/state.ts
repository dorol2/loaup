import { ENV_FIELDS, SCROLL_PRICE } from './data';
import { GEAR } from './polish';
import { guessStat, isGuessedStat } from './power';
import { MATERIAL_PRICE, OWN_NAMES } from './refine';
import * as store from './store';
import type { AppState, Character, CharacterMemo, Env } from './types';

const clone = <T,>(x: T): T => structuredClone(x);

const noneOwned = (): number[] => OWN_NAMES.map(() => 0);

const demoGear = (): AppState['h']['gear'] => GEAR.map((_, i) => ({ g: '전설', lv: i < 4 ? 1765 : 1760 }));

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
  art: Array(8).fill(0),
  cal: {},
  plan: [],
  hide: [],
  fx: [],
  grid: [],
  gear: demoGear(),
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
  sc: { price: { ...SCROLL_PRICE } },
  h: demoCharacter(),
  mat: { price: [...MATERIAL_PRICE], own: noneOwned() },
  coef: 3,
});

export const characterOf = (st: AppState): Character =>
  clone({ s: st.s, ref: st.h.ref, eng: st.h.eng, gem: st.h.gem, cp: st.h.cp, bad: st.h.bad, gear: st.h.gear, sup: st.h.sup });

export function withCharacter(st: AppState, c: Character): AppState {
  const { s, ...rest } = clone(c);
  return { ...st, s, h: { ...st.h, ...rest } };
}

export const slotKey = (c: Character, i: number) => JSON.stringify([c.s[i][0], c.s[i].slice(2), c.bad.includes(i)]);

/** 위상 경험치를 뺀 비교용 문자열 */
const fingerprint = (c: Character) => JSON.stringify([c.ref, c.gear, c.eng, [...c.gem].sort(), c.cp, c.s.map((_, i) => slotKey(c, i))]);

export const isEdited = (st: AppState) => !!st.base && fingerprint(characterOf(st)) !== fingerprint(st.base);

/** 원래 상태로 되돌린다. 위상이 같은 슬롯의 경험치는 남긴다 */
export function resetCharacter(st: AppState): AppState {
  if (!st.base) return st;
  const first = st.h.plan[0]?.before;
  if (first) st = { ...st, h: { ...st.h, art: first.art, ov: first.ov, my: first.my, plan: [] }, mat: { ...st.mat, own: first.own } };
  const c = clone(st.base!);
  c.s.forEach((s, i) => { if (st.s[i][0] === s[0]) s[1] = st.s[i][1]; });
  return withCharacter(st, c);
}

export const memoOf = (st: AppState): CharacterMemo =>
  clone({ xp: st.s.map((s): [number, number] => [s[0], s[1]]), stat: isGuessedStat(st.e) ? 0 : st.e.stat, ov: st.h.ov, my: st.h.my, art: st.h.art, cal: st.h.cal, own: st.mat.own, plenty: st.mat.plenty });

/** 다른 캐릭터로 바꿀 때 그 캐릭터에 직접 넣어 둔 값을 되살린다. 처음 보는 캐릭터면 비운다 */
export function withMemo(st: AppState, memo: CharacterMemo | null): AppState {
  // 0은 직접 넣지 않았다는 뜻이다. 예전에 저장한 기본값도 같게 본다
  const stat = memo?.stat && !isGuessedStat({ ...st.e, stat: memo.stat }) ? memo.stat : guessStat(st.e.atk);
  return {
    ...st,
    s: st.s.map((s, i) => (memo && memo.xp[i]?.[0] === s[0] ? [s[0], memo.xp[i][1], ...s.slice(2)] : s)),
    e: { ...st.e, stat },
    // 귀속 재료는 캐릭터마다 다르다. 수량을 따로 저장하기 전의 기록이면 지금 값을 그대로 둔다
    mat: { ...st.mat, own: memo ? memo.own ?? st.mat.own : noneOwned(), plenty: memo ? (memo.own ? memo.plenty : st.mat.plenty) : [] },
    h: { ...st.h, ov: memo?.ov ?? {}, my: memo?.my ?? [], art: memo?.art ?? Array(8).fill(0), cal: memo?.cal ?? {}, plan: [] },
  };
}

export function loadState(): AppState {
  const saved = store.get<AppState>(store.KEY.state);
  const st = saved?.v === 1 ? saved : sample();
  st.h = { ...demoCharacter(), ...st.h };
  st.mat ??= sample().mat;
  st.mat.own = noneOwned().map((_, k) => st.mat.own[k] ?? 0); // 예전 저장분에는 마력핵이 없다
  st.sc ??= sample().sc;
  if (st.h.demo && !st.h.gear.length) {
    st.h.gear = demoGear();
    if (st.base) st.base.gear = demoGear();
  }
  st.base ??= characterOf(st);
  st.base.gear ??= [...st.h.gear];
  for (const x of st.h.plan) x.before.c.gear ??= [...st.h.gear];
  // 예전 기본값으로 저장된 스킬 위력 가치와 힘·민첩·지능을 한 번만 지금 기준으로 바꾼다
  if (st.coef !== 3) {
    if (st.e.w0 === 1 || st.e.w0 === 1.21) st.e.w0 = 1.35;
    if (isGuessedStat(st.e)) st.e.stat = guessStat(st.e.atk);
    st.coef = 3;
  }
  return st;
}
