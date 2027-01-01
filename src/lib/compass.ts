import { REWARD_POWER } from './data';
import { gold, nf } from './format';
import { GEAR, MAX_POLISH, gearGain, itemLevel, polishCost, stageOf } from './polish';
import { candidates, isReady } from './recommend';
import { CORE } from './refine';
import * as store from './store';
import type { AppState, PolishGear } from './types';

// 황금 나침반: 이번 주에 나온 보상 가운데 무엇을 고를지. 수량은 공식 확률 공개 페이지의 값이다(2026-12-31)

export type Side = 'character' | 'roster';
const ARMOR = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑', '허리띠'];
const ACCESSORY = ['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌'];
export const KINDS: Record<Side, string[]> = {
  character: ['귀속 골드', '장신구 마력핵', '보구 마력핵', '아크 그리드 젬', ...ARMOR, ...ACCESSORY],
  roster: ['광휘의 보석', '유물 각인서 주머니', '카드 팩', '각인 비법서', '실링', '루멘테르 융화 재료'],
};
/** 축복이 없을 때 가장 많이 나오는 칸 수. 축복이 있으면 2칸과 선택 1개가 늘어난다 */
export const SLOT_COUNT: Record<Side, number> = { character: 6, roster: 4 };
export const isGear = (kind: string) => ARMOR.includes(kind) || ACCESSORY.includes(kind);

/** 단계별 노말 수량. 스페셜은 두 배다 */
const DOUBLED: Record<string, number[]> = {
  '귀속 골드': [15000, 16500, 19500, 24000, 31500, 36000, 40500, 45000, 52500],
  '보구 마력핵': [6, 7, 8, 10, 13, 14, 16, 18, 21],
  '장신구 마력핵': [18, 21, 24, 30, 39, 42, 48, 54, 63],
  '광휘의 보석': [35, 39, 42, 46, 49, 53, 56, 60, 63],
  '유물 각인서 주머니': Array(9).fill(1),
  '각인 비법서': [6, 7, 7, 8, 8, 9, 10, 10, 11],
  '루멘테르 융화 재료': [40, 44, 52, 64, 84, 96, 108, 120, 140],
};
/** 스페셜이 두 배가 아니거나 종류가 달라지는 것. [노말, 스페셜] */
type Amount = [count: number, type: string];
const pairs = (normal: Amount[], special: Amount[]) => [normal, special];
const many = (type: string, ...n: number[]) => n.map((x): Amount => [x, type]);
const MIXED: Record<string, Amount[][]> = {
  '아크 그리드 젬': pairs(
    [...many('영웅 랜덤', 2, 2, 3, 3, 4, 4), ...many('영웅 선택', 1, 2, 3)],
    [...many('영웅 랜덤', 4, 5, 6), ...many('영웅 선택', 3, 4, 5, 6, 7), ...many('옵션 고정 영웅', 2)],
  ),
  '카드 팩': pairs(
    [...many('희귀~전설', 10, 10), ...many('영웅~전설', 5, 6, 7, 8), ...many('전설', 2, 2, 2)],
    [...many('영웅~전설', 5, 6, 7), ...many('전설', 2, 2, 3, 3, 4, 4)],
  ),
  실링: pairs(many('', 1.6e6, 1.7e6, 1.9e6, 2e6, 2.2e6, 2.4e6, 2.5e6, 2.7e6, 2.8e6), many('', 3.2e6, 3.5e6, 3.8e6, 4.1e6, 4.4e6, 4.8e6, 5.1e6, 5.4e6, 5.7e6)),
};

/** 보상 단계(1~9)에서 받는 개수와 세부 종류 */
export function amountOf(kind: string, stage: number, special: boolean): { count: number; type: string } {
  const mixed = MIXED[kind]?.[+special][stage - 1];
  if (mixed) return { count: mixed[0], type: mixed[1] };
  return { count: (DOUBLED[kind]?.[stage - 1] ?? 1) * (special ? 2 : 1), type: '' };
}

export const stageFor = (power: number) => REWARD_POWER.filter((x) => power >= x).length + 1;

/** 나오는 장비의 등급. 장비와 장신구를 따로, 각각 8부위 평균 레벨로 정해진다 */
export const DROP_GRADES = ['희귀', '영웅', '전설', '유물', '고대'];
export function gradeFor(gear: (PolishGear | null)[], accessory: boolean): string {
  const names = accessory ? ACCESSORY : ARMOR;
  const levels = gear.flatMap((g, i) => (g && names.includes(GEAR[i][0].split(' ')[0]) ? [g.lv] : []));
  const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
  return [...DROP_GRADES].reverse().find((g) => g !== '희귀' && mean >= itemLevel(g, 0)) ?? '희귀';
}

export interface Reward { kind: string; special: boolean }
export interface Setting {
  stage: number;
  grade: { armor: string; accessory: string };
  prices: Record<string, number>; // 시세를 모르는 것에 직접 넣은 1개 값
}
export interface Worth {
  title: string;
  detail: string;
  gold: number | null; // 모르면 null
  points: number; // 전투력
  price?: { key: string; count: number }; // 값을 직접 넣을 수 있는 것
}

/**
 * 전투력 1%를 골드로 올릴 때 드는 돈. 추천 탭의 쓸 골드만큼 싼 스펙업부터 산 다음, 그때 1%를 더 올리는 비용이다.
 * 거의 공짜인 주문서처럼 어차피 살 것을 기준으로 삼으면 장비의 값이 0에 가까워진다.
 * 같은 장비를 구해야 하는 연마는 골드만으로 할 수 없어 뺀다
 */
export function goldPerPercent(st: AppState): number | null {
  const seen = new Set<string>();
  let cost = 0;
  let gain = 0;
  for (const x of candidates({ ...st, h: { ...st.h, nopol: true, hide: [] } })) {
    const slot = /^[ms](\d+)-/.exec(x.id)?.[1] ?? x.id; // 주입과 주문서는 한 슬롯에 하나만
    if (!isReady(x) || x.tag === '드롭' || seen.has(slot)) continue;
    seen.add(slot);
    cost += x.cost;
    gain += x.gain;
    if (cost >= st.budget) return x.cost / x.gain;
  }
  return gain ? cost / gain : null; // 쓸 골드가 남으면 모두 산 평균으로 본다
}

/** 같은 부위 장비 count개를 연마 재료로 쓰거나 바꿔 낄 때 가장 많이 오르는 방법 */
function useGear(st: AppState, kind: string, count: number, grade: string) {
  const gear = [...st.h.gear];
  const parts = GEAR.flatMap(([name], i) => (name.split(' ')[0] === kind ? [i] : []));
  const done: string[] = [];
  let ratio = 1;
  let cost = 0;
  for (let n = 0; n < count; n++) {
    let best: { part: number; gain: number; next: PolishGear; cost: number; text: string } | undefined;
    for (const part of parts) {
      const now = gear[part];
      if (!now || grade === '희귀') continue;
      const name = GEAR[part][0];
      const stage = stageOf(now);
      const options = [];
      if (now.g === grade && stage < MAX_POLISH)
        options.push({ part, gain: gearGain(gear, part, now.lv, now.lv + 5), next: { ...now, lv: now.lv + 5 }, cost: polishCost(part, grade), text: `${name} 연마 ${stage}→${stage + 1}단계` });
      const level = itemLevel(grade, 0);
      // 전설 5단계와 유물 0단계처럼 레벨이 같으면 당장은 그대로지만, 남은 장비로 연마를 이어 갈 수 있다
      if (now.g !== grade && level >= now.lv) options.push({ part, gain: gearGain(gear, part, now.lv, level, 0), next: { g: grade, lv: level }, cost: 0, text: `${name} 교체 (${now.g} → ${grade})` });
      for (const x of options) if (x.gain > (best?.gain ?? -1e-9)) best = x;
    }
    if (!best) break;
    gear[best.part] = best.next;
    ratio *= 1 + best.gain / 100;
    cost += best.cost;
    done.push(best.text);
  }
  return { gear, gain: (ratio - 1) * 100, cost, done, unread: parts.every((i) => !gear[i]) };
}

/** 1레벨 보석 값. 시세를 아는 가장 낮은 레벨을 3개씩 합성해 만든다고 보고 거꾸로 나눈다 */
function jewelPrice(st: AppState): number | null {
  const lv = Object.keys(st.h.m.gem).map(Number).filter((x) => st.h.m.gem[x] > 0).sort((a, b) => a - b)[0];
  return lv && lv <= 11 ? st.h.m.gem[lv] / 3 ** (lv - 1) : null;
}

export function worthOf(st: AppState, set: Setting, { kind, special }: Reward): Worth {
  const { count, type } = amountOf(kind, set.stage, special);
  const title = kind === '귀속 골드' || kind === '실링' ? `${kind} ${nf.format(count)}` : `${kind} ${nf.format(count)}개`;
  if (isGear(kind)) {
    const grade = ARMOR.includes(kind) ? set.grade.armor : set.grade.accessory;
    const r = useGear(st, kind, count, grade);
    const name = `${grade} ${title}`;
    if (r.unread) return { title: name, detail: '지금 낀 장비를 읽지 못했습니다', gold: null, points: 0 };
    if (!r.done.length) return { title: name, detail: '지금 낀 장비에 쓸 수 없습니다', gold: 0, points: 0 };
    const each = goldPerPercent(st);
    const same = each === null ? null : each * r.gain;
    return { title: name, detail: r.done.join(', ') + (r.gain < 1e-6 ? '. 전투력은 그대로지만 다음 연마를 이어 갈 수 있음' : '') + (r.cost ? ` (연마 비용 ${gold(r.cost)} 뺌)` : ''), gold: same === null ? null : Math.max(0, same - r.cost), points: (st.h.cp * r.gain) / 100 };
  }
  const known = (each: number | null, detail: string): Worth | null => (each ? { title, detail, gold: each * count, points: 0 } : null);
  const each = (k: number) => (k === CORE.a ? st.e.pa : st.e.pb) / st.e.bundle;
  const market =
    kind === '귀속 골드' ? known(1, '골드 그대로')
    : kind === '장신구 마력핵' ? known(each(CORE.a), `거래소에서 개당 ${nf.format(each(CORE.a))}`)
    : kind === '보구 마력핵' ? known(each(CORE.b), `거래소에서 개당 ${nf.format(each(CORE.b))}`)
    : kind === '루멘테르 융화 재료' ? known(st.mat.price[2], `거래소에서 개당 ${nf.format(st.mat.price[2])}`)
    : kind === '광휘의 보석' ? known(jewelPrice(st), '1레벨 보석. 합성한 보석 시세로 어림')
    : null;
  if (market) return market;
  const key = `${kind} ${type}`.trim();
  const mine = set.prices[key];
  return { title: type ? `${title} (${type})` : title, detail: mine ? '직접 넣은 값' : '시세를 몰라 값을 직접 넣어야 합니다', gold: mine ? mine * count : null, points: 0, price: { key, count } };
}

export interface Ranked extends Worth { slot: number; pick: boolean }

/** 고를 것을 앞에, 나머지는 값이 큰 순서로. 둘을 고를 때는 첫 번째를 쓴 뒤의 장비로 다시 비교한다 */
export function rank(st: AppState, set: Setting, rewards: (Reward | null)[], picks: number): Ranked[] {
  const out: Ranked[] = [];
  let now = st;
  let rest = rewards.flatMap((r, slot) => (r ? [{ r, slot }] : []));
  const order = () => rest.map(({ r, slot }) => ({ r, slot, w: worthOf(now, set, r) })).sort((a, b) => (b.w.gold ?? -1) - (a.w.gold ?? -1) || b.w.points - a.w.points);
  for (let n = 0; n < picks; n++) {
    const top = order()[0];
    if (!top || top.w.gold === null) break;
    out.push({ ...top.w, slot: top.slot, pick: true });
    rest = rest.filter((x) => x.slot !== top.slot);
    if (isGear(top.r.kind)) {
      const grade = ARMOR.includes(top.r.kind) ? set.grade.armor : set.grade.accessory;
      now = { ...now, h: { ...now.h, gear: useGear(now, top.r.kind, top.r.special ? 2 : 1, grade).gear } };
    }
  }
  return [...out, ...order().map(({ w, slot }) => ({ ...w, slot, pick: false }))];
}

const WEEK = 7 * 24 * 60 * 60_000;
/** 수요일 06시(한국 시간)에 바뀌는 주 번호 */
export const weekOf = (t: number) => Math.floor((t - Date.UTC(2026, 11, 29, 21)) / WEEK);

/** 나온 보상 한 벌. 단계와 등급이 없으면 캐릭터로 짐작한다 */
export interface Board {
  slots: { reward: Reward | null; image?: string; look?: string; ask?: boolean }[];
  blessing: boolean;
  stage?: number;
  armor?: string;
  accessory?: string;
}
export const emptySlots = (n: number): Board['slots'] => Array.from({ length: n }, () => ({ reward: null }));
export const emptyBoard = (side: Side): Board => ({ slots: emptySlots(SLOT_COUNT[side]), blessing: false });
/** 캐릭터 보상은 캐릭터마다, 원정대 보상은 하나만 둔다 */
const boardKey = (side: Side, name: string) => (side === 'roster' ? store.KEY.compassRoster : store.KEY_OF.compass(name));
/** 지난주에 저장한 보상은 이미 사라진 것이라 비운다 */
export function loadBoard(side: Side, name: string, now = Date.now()): Board {
  const saved = store.get<Board & { week: number }>(boardKey(side, name));
  if (saved?.week !== weekOf(now)) return emptyBoard(side);
  const { week: _, ...board } = saved;
  return board;
}
export const saveBoard = (side: Side, name: string, board: Board, now = Date.now()) => void store.set(boardKey(side, name), { ...board, week: weekOf(now) });

export const loadPrices = (): Record<string, number> => store.get<Record<string, number>>(store.KEY.compassPrices) ?? {};
export const savePrices = (x: Record<string, number>) => void store.set(store.KEY.compassPrices, x);
