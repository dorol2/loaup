import { CORES_PER_INFUSE, ENGRAVING_BASE, INFUSE_GOLD, GEM_GAIN, MAX_PHASE, PHASE_STEP, REFINE_PARTS, SCROLLS, SCROLL_PARTS, SLOTS, scrollKey } from './data';
import { gold, nf } from './format';
import { averageLines, bestOfN, infuseUntil, linesValue, maxTriesToNextPhase, phaseMultiplier, triesToNextPhase } from './infusion';
import { GEAR, MAX_POLISH, gearGain, gearRatio, lineChange, polishCost, stageOf } from './polish';
import { infusionRatio, marginal, refineGain, refineRatio } from './power';
import { CORE, boostLabel, isPlenty, refinePlan, useUp } from './refine';
import { characterOf, withCharacter } from './state';
import type { AppState, Character, GainKind, PlanStep, Tag } from './types';

export type Source = '확률 기반' | '추정' | '실측 반영' | '직접 입력' | '입력 필요';

export interface Candidate {
  id: string;
  kind: string;
  name: string;
  gain: number; // 전투력 %
  cost: number;
  tag: Tag;
  source: Source;
  tip: string;
  worst?: number; // 천장까지 갔을 때의 비용
  use?: number[]; // OWN_NAMES 순서의 평균 재료 사용량
  gainKind?: GainKind;
  custom?: number; // 직접 추가한 후보의 번호
  /** 적용한 뒤의 상태. 없으면 적용할 수 없는 후보다 */
  apply?: (st: AppState) => AppState;
}

export const TAGS: Tag[] = ['확정', '천장', '확률', '드롭'];
export const GAIN_KINDS: Record<GainKind, string> = {
  weapon: '무기 재련', bracer: '완갑 재련', armor: '방어구 재련', gem: '보석', engraving: '각인', infusion: '마력 주입',
};

export const isReady = (x: Candidate) => x.gain > 0 && x.cost > 0;
export const refineKind = (part: number): GainKind => (part === 0 ? 'weapon' : part === 1 ? 'bracer' : 'armor');
/** 보석을 팔 때 떼는 수수료를 뺀 비율 */
const RESALE = 0.95;

/** 캐릭터를 고치고 쓴 재료를 뺀다 */
const editCharacter = (st: AppState, f: (c: Character) => void, use: number[] = []) => {
  const c = characterOf(st);
  f(c);
  return { ...withCharacter(st, c), mat: useUp(st.mat, use) };
};
const dropOverride = (st: AppState, id: string) => {
  const { [id]: _, ...ov } = st.h.ov;
  return { ...st, h: { ...st.h, ov } };
};

const scrollPart = (slot: number) => SCROLL_PARTS.find((part) => SLOTS[slot][0].startsWith(part));
/** 주문서를 쓸 수 있는 슬롯 번호 */
export const SCROLL_SLOTS = SLOTS.map((_, i) => i).filter(scrollPart);

export interface ScrollOffer {
  slot: number;
  grade: number;
  phase: number;
  drop: number; // 지금보다 내려가는 위상 수
  lines: number[];
  gain: number; // 전투력 %
  cost: number;
  rate: number; // 전투력 1%당 골드. 오르지 않으면 Infinity
}

/** 이 슬롯에 쓸 수 있는 주문서 여섯 등급. 지금 옵션과 위상은 주문서 값으로 바뀐다 */
export function scrollOffers(st: AppState, slot: number): ScrollOffer[] {
  const now = characterOf(st);
  return SCROLLS.map(([phase, lines], i) => {
    const s = now.s.map((x, j) => (j === slot ? [phase, 0, ...lines] : x));
    const gain = (infusionRatio(st.e, { ...now, s }, now) - 1) * 100;
    const cost = st.sc.price[scrollKey(scrollPart(slot)!, i + 1)] ?? 0;
    return { slot, grade: i + 1, phase, drop: Math.max(0, now.s[slot][0] - phase), lines, gain, cost, rate: gain > 1e-6 && cost ? cost / gain : Infinity };
  });
}

/**
 * 1%당 가장 싼 주문서. 살 만한 것이 없으면 undefined.
 * 위상이 내려가는 주문서는 당장 오르더라도 그동안 주입한 것을 다시 해야 하므로 추천하지 않는다
 */
export const bestScroll = (offers: ScrollOffer[]) =>
  offers.filter((x) => !x.drop).reduce<ScrollOffer | undefined>((a, b) => (b.rate < (a?.rate ?? Infinity) ? b : a), undefined);

/** 주문서를 썼을 때만큼의 전투력을 직접 주입으로 얻을 때 */
export const directCost = (st: AppState, x: ScrollOffer) => infuseUntil(marginal(st), 'a', st.s[x.slot], x.phase, x.lines);

/** 할 수 있는 스펙업 전체. 1%당 골드가 싼 순, 값이 빈 항목은 뒤로. every면 주문서를 가장 싼 등급만이 아니라 모두 넣고, only면 그 종류와 직접 넣은 것만 계산한다 */
export function candidates(st: AppState, { every = false, only }: { every?: boolean; only?: string } = {}): Candidate[] {
  const want = (kind: string) => !only || only === kind;
  const { h } = st;
  const e = marginal(st);
  const out: Candidate[] = [];
  const add = (x: Omit<Candidate, 'source'> & { source?: Source }) => {
    const o = h.ov[x.id] ?? {};
    const k = x.gainKind && h.cal[x.gainKind];
    const source = o.g || o.c ? '직접 입력' : k ? '실측 반영' : (x.source ?? '추정');
    out.push({ ...x, gain: o.g || x.gain * (k || 1), cost: o.c || x.cost, worst: o.c ? undefined : x.worst, source });
  };

  if (want('마력 주입')) st.s.forEach((s, i) => {
    if (h.bad.includes(i)) return;
    const [name, kind] = SLOTS[i];
    const [phase, xp, ...lines] = s;
    const canRise = phase < MAX_PHASE;
    const n = canRise ? Math.round(triesToNextPhase(phase, xp)) : 50;
    const most = canRise ? maxTriesToNextPhase(phase, xp) : 0;
    // 가진 마력핵을 먼저 쓰고 모자란 만큼만 산다. 주입 골드는 늘 든다
    const core = CORE[kind];
    const have = isPlenty(st.mat, core) ? Infinity : st.mat.own[core] ?? 0;
    const pay = (tries: number) => tries * INFUSE_GOLD[kind] + (Math.max(0, tries * CORES_PER_INFUSE - have) * (kind === 'a' ? e.pa : e.pb)) / e.bundle;
    const use: number[] = [];
    use[core] = n * CORES_PER_INFUSE;
    const option = bestOfN(e, kind, lines, phase, n);
    const scaled = ((linesValue(e, kind, lines, phase) + option) / phaseMultiplier(phase)) * 0.15;
    add({
      id: `m${i}-${s.join('.')}`, kind: '마력 주입', gainKind: 'infusion', tag: canRise ? '천장' : '확률', source: '확률 기반',
      name: canRise ? `${name} ${phase}→${phase + 1}위상` : `${name} 옵션 다시 뽑기 50번`,
      gain: option + (canRise ? PHASE_STEP[kind] * e.ps! + scaled : 0), cost: pay(n), worst: canRise ? pay(most) : undefined, use,
      tip: `평균 ${n}번 주입${canRise ? `, 천장 ${most}번 ${gold(pay(most))}` : ''}, 더 좋은 옵션만 저장`,
      // 옵션은 이만큼 주입했을 때의 평균 결과로 바꿔 둔다. 그대로 두면 다음 단계에서 같은 개선을 또 세게 된다
      apply: canRise
        ? (p) => editCharacter(p, (c) => { c.s[i] = [phase + 1, 0, ...averageLines(e, kind, lines, phase, option)]; }, use)
        : undefined,
    });
  });

  if (want('주문서')) SCROLL_SLOTS.filter((i) => !h.bad.includes(i)).forEach((i) => {
    const offers = scrollOffers(st, i);
    const best = bestScroll(offers);
    for (const x of every ? offers.filter((o) => !o.drop && isFinite(o.rate)) : best ? [best] : []) add({
      id: `s${i}-${x.grade}-${st.s[i].join('.')}`, kind: '주문서', gainKind: 'infusion', tag: '확정', name: `${SLOTS[i][0]}에 ${x.grade}등급 주문서`, gain: x.gain, cost: x.cost,
      tip: `${st.s[i][0]}위상 → ${x.phase}위상. 지금 옵션이 사라지는 손해를 뺀 값`,
      apply: (p) => editCharacter(p, (c) => { c.s[i] = [x.phase, 0, ...x.lines]; }),
    });
  });

  if (want('재련')) REFINE_PARTS.forEach((name, i) => {
    const lv = h.ref[i];
    if (lv == null || lv > 24) return;
    const r = refinePlan(i, lv, h.art[i] ?? 0, st.mat);
    add({
      id: `r${i}-${lv}`, kind: '재련', gainKind: refineKind(i), tag: '천장', name: `${name} ${lv}→${lv + 1}단계`, gain: refineGain(h.ref, i), cost: r.cost, worst: r.worst, use: r.used,
      tip: `평균 ${r.mean.toFixed(1)}번, ${boostLabel(i, r)}, 천장(장기백) ${gold(r.worst)}`,
      apply: (p) => {
        const next = editCharacter(p, (c) => { c.ref[i] = lv + 1; }, r.used);
        return {
          ...next,
          h: { ...next.h, art: next.h.art.map((a, j) => (j === i ? 0 : a)) },
        };
      },
    });
  });

  if (want('각인')) h.eng.forEach(([name, book, slot], i) => {
    if (!name || book > 3) return;
    const price = h.m.book[name];
    add({
      id: `e${name}${book}`, kind: '각인', gainKind: 'engraving', tag: '확정', name: `${name} 유물 ${book}→${book + 1}단계`, gain: 100 / (ENGRAVING_BASE + book + slot), cost: price ? price * 5 : 0,
      tip: price ? `각인서 5권, 권당 ${gold(price)}` : '각인서 5권 값을 넣으세요',
      apply: (p) => editCharacter(p, (c) => { c.eng[i][1] = book + 1; }),
    });
  });

  if (want('보석')) [...new Set(h.gem)].filter((lv) => lv > 0 && lv < 12).forEach((lv) => {
    const same = h.m.gem[lv];
    const next = h.m.gem[lv + 1];
    const merge = same ? same * (lv > 10 ? 1 : 2) : 0; // 11레벨은 2개, 그 아래는 3개를 합친다
    const swap = next ? Math.max(1, next - (same ?? 0) * RESALE) : 0;
    const cost = merge && swap ? Math.min(merge, swap) : merge || swap;
    add({
      id: `g${lv}`, kind: '보석', gainKind: 'gem', tag: '확정', name: `보석 1개 ${lv}→${lv + 1}레벨`, gain: GEM_GAIN[lv] ?? 0, cost,
      tip: !cost ? '비용을 넣으세요' : cost === merge ? '같은 레벨을 사서 합성' : same ? '윗레벨을 사고 쓰던 보석 판매' : '윗레벨 구매',
      apply: (p) => editCharacter(p, (c) => { c.gem[c.gem.indexOf(lv)] = lv + 1; }),
    });
  });

  if (!h.nopol && want('연마')) h.gear.forEach((now, i) => {
    if (!now || stageOf(now) >= MAX_POLISH) return;
    const stage = stageOf(now);
    add({
      id: `p${i}-${now.lv}`, kind: '연마', tag: '드롭', name: `${GEAR[i][0]} 연마 ${stage}→${stage + 1}단계`, gain: gearGain(h.gear, i, now.lv, now.lv + 5), cost: polishCost(i, now.g),
      tip: `연마하지 않은 ${now.g} ${GEAR[i][0].split(' ')[0]} 1개 필요`,
      apply: (p) => editCharacter(p, (c) => { c.gear[i] = { ...now, lv: now.lv + 5 }; }),
    });
  });
  if (!h.nopol && want('연마')) add({ id: 'polish', kind: '연마', tag: '확률', name: '연마 효과 변환', gain: 0, cost: 0, source: '입력 필요', tip: '고대 장비의 효과를 바꿀 때 드는 평균 비용', apply: (p) => dropOverride(p, 'polish') });
  if (want('아크 그리드')) add({ id: 'grid', kind: '아크 그리드', tag: '드롭', name: '젬 교체', gain: 0, cost: 0, source: '입력 필요', tip: '아래 젬 비교에서 새 젬을 넣으면 계산해서 추가', apply: (p) => dropOverride(p, 'grid') });
  h.my.forEach((x, i) =>
    out.push({
      id: `my${i}`, custom: i, kind: x.k, name: x.n, gain: (x.p / h.cp) * 100, cost: x.c, tag: x.t ?? '확정', source: '직접 입력', tip: `전투력 +${nf.format(x.p)}`,
      apply: (p) => ({ ...p, h: { ...p.h, my: p.h.my.filter((_, j) => j !== i) } }),
    }),
  );

  const shown = out.filter((x) => (h.est || x.source !== '추정') && !h.hide.includes(x.tag));
  return [
    ...shown.filter(isReady).sort((a, b) => a.cost / a.gain - b.cost / b.gain),
    ...shown.filter((x) => !isReady(x)),
  ];
}

/** 마력 주입과 주문서가 바꾸는 슬롯. 그 밖의 후보는 undefined */
const infusionSlot = (x: Candidate) => /^[ms](\d+)-/.exec(x.id)?.[1];

/**
 * 순위를 지키면서 같은 슬롯의 주입과 주문서를 한 묶음으로 모은다. 주입하고 나중에 주문서를 쓰면
 * 주입한 값이 헛돈이 되므로 나란히 놓고 비교해야 한다. 묶음 안에서는 비용이 적은 것부터
 */
export function grouped(st: AppState): Candidate[][] {
  const groups = new Map<string, Candidate[]>();
  for (const x of candidates(st)) {
    const slot = isReady(x) && x.apply && infusionSlot(x);
    const key = slot ? `slot${slot}` : x.id;
    const offer = slot && x.kind === '주문서' && bestScroll(scrollOffers(st, +slot));
    const y = offer ? { ...x, tip: `${x.tip}. 직접 주입으로 이만큼 올리려면 평균 ${gold(directCost(st, offer).cost)}` } : x;
    groups.set(key, [...(groups.get(key) ?? []), y]);
  }
  return [...groups.values()].map((g) => g.sort((p, q) => (g.length > 1 ? p.cost - q.cost : 0)));
}

// ---- 적용과 되돌리기 ----

const snapshot = (st: AppState): PlanStep['before'] =>
  structuredClone({ c: characterOf(st), art: st.h.art, own: st.mat.own, ov: st.h.ov, my: st.h.my });

/** 후보를 적용한다. 전투력도 예상 증가분만큼 올려 다음 후보의 점수가 이어지게 한다 */
export function applyCandidate(st: AppState, x: Candidate): AppState {
  if (!x.apply || !isReady(x)) return st;
  const points = (st.h.cp * x.gain) / 100;
  const next = x.apply(st);
  const step: PlanStep = { name: x.name, tag: x.tag, cost: x.cost, points, before: snapshot(st) };
  return { ...next, h: { ...next.h, cp: st.h.cp + points, plan: [...st.h.plan, step] } };
}

/** 마지막으로 적용한 것 하나를 되돌린다 */
export function undoLast(st: AppState): AppState {
  const step = st.h.plan.at(-1);
  if (!step) return st;
  const { c, art, own, ov, my } = structuredClone(step.before);
  const back = withCharacter(st, c);
  return { ...back, h: { ...back.h, art, ov, my, plan: st.h.plan.slice(0, -1) }, mat: { ...st.mat, own } };
}

/** 적용한 상태를 새 출발점으로 삼는다 */
export const keepPlan = (st: AppState): AppState => {
  const c = { ...characterOf(st), cp: expectedPower(st).to };
  const next = withCharacter(st, c);
  return { ...next, base: c, h: { ...next.h, plan: [] } };
};

// ---- 목표 전투력까지의 순서 ----

export interface RouteRow { name: string; tag: Tag; count: number; cost: number; total: number; cp: number }
export interface Route { rows: RouteRow[]; cp: number; cost: number; reached: boolean }

const MAX_STEPS = 400;
/** "무기 17→18단계"를 [무기, 17, 18, 단계]로 나눈다 */
const parts = (name: string) => name.match(/^(.*?)(\d+)→(\d+)(.*)$/);

interface Step { x: Candidate; cost: number; points: number }

/**
 * 주문서는 그 슬롯의 위상과 옵션을 통째로 바꾸므로 앞서 같은 슬롯에 한 주입이나 주문서는 헛돈이 된다.
 * 그 단계를 빼고 오른 점수를 주문서에 합친 뒤, 1점당 골드가 더 비싼 단계보다 앞으로 옮긴다
 */
function addStep(steps: Step[], step: Step): Step[] {
  const slot = infusionSlot(step.x);
  const wasted = step.x.kind === '주문서' ? steps.filter((a) => infusionSlot(a.x) === slot) : [];
  if (!wasted.length) return [...steps, step];
  const left = steps.filter((a) => !wasted.includes(a));
  const merged = { ...step, points: wasted.reduce((n, a) => n + a.points, step.points) };
  const rate = (a: Step) => a.cost / a.points;
  const at = left.findIndex((a) => rate(a) > rate(merged));
  return at < 0 ? [...left, merged] : [...left.slice(0, at), merged, ...left.slice(at)];
}

/** 매번 1점당 골드가 가장 싼 후보를 골라 목표에 닿을 때까지 적용한 순서. 나중에 덮어쓸 단계는 뺀다 */
export function routeTo(start: AppState, target: number): Route {
  let st = start;
  let steps: Step[] = [];
  for (let i = 0; i < MAX_STEPS && st.h.cp < target; i++) {
    const x = candidates(st).find((c) => c.apply && isReady(c));
    if (!x) break;
    const next = applyCandidate(st, x);
    steps = addStep(steps, { x, cost: x.cost, points: next.h.cp - st.h.cp });
    st = { ...next, h: { ...next.h, plan: [] } };
  }
  let total = 0;
  let cp = start.h.cp;
  const rows: RouteRow[] = [];
  for (const { x, cost, points } of steps) {
    total += cost;
    cp += points;
    // 같은 부위를 이어서 올리면 한 줄로 합친다
    const last = rows.at(-1);
    const a = last && parts(last.name);
    const b = parts(x.name);
    if (last && a && b && x.kind !== '보석' && a[1] === b[1] && a[4] === b[4] && a[3] === b[2])
      Object.assign(last, { name: `${a[1]}${a[2]}→${b[3]}${a[4]}`, count: last.count + 1, cost: last.cost + cost, total, cp });
    else if (last && b && last.name === x.name) Object.assign(last, { count: last.count + 1, cost: last.cost + cost, total, cp });
    else rows.push({ name: x.name, tag: x.tag, count: 1, cost, total, cp });
  }
  return { rows, cp: st.h.cp, cost: total, reached: st.h.cp >= target };
}

/** 게임에서 확인한 전투력 증가로 그 종류의 환산 배율을 맞춘다 */
export function calibrate(st: AppState, x: Candidate, actualPoints: number): AppState {
  if (!x.gainKind || !(actualPoints > 0) || !(x.gain > 0)) return st;
  const raw = x.gain / (st.h.cal[x.gainKind] || 1);
  const { [x.id]: _, ...ov } = st.h.ov;
  return { ...st, h: { ...st.h, ov, cal: { ...st.h.cal, [x.gainKind]: ((actualPoints / st.h.cp) * 100) / raw } } };
}

// ---- 고친 상태의 예상 전투력 ----

/** 환산값이 있는 요소만 곱한 전투력 지수. 원래 못 읽은 칸을 채운 것은 상승으로 치지 않는다 */
function power(st: AppState, c: Character, base: Character): number {
  const k = (kind: GainKind) => st.h.cal[kind] || 1;
  let v = 1;
  const up = (x: number) => { v *= 1 + x / 100; };
  v *= refineRatio(c.ref, base.ref, (i) => k(refineKind(i)));
  up((infusionRatio(st.e, c, base) - 1) * 100 * k('infusion'));
  v *= gearRatio(c.gear, base.gear);
  const env = marginal(st);
  GEAR.forEach((_, i) => up(lineChange(env, i, c.gear[i], base.gear[i])));
  c.eng.forEach((x, i) => x[0] && base.eng[i][0] && up(((x[1] + x[2]) * 100 / ENGRAVING_BASE) * k('engraving')));
  if (base.gem.length) c.gem.forEach((lv) => { for (let n = 6; n < lv; n++) up(GEM_GAIN[n] * k('gem')); });
  return v;
}

/** 원래 상태와 비교한 예상 전투력 변화율 */
const powerChange = (st: AppState, now: Character, base: Character) => power(st, now, base) / power(st, base, base) - 1;

/** 직접 고치기 전의 전투력(from)과 고치거나 적용한 뒤의 예상 전투력(to). draft는 아직 적용하지 않은 수정 */
export function expectedPower(st: AppState, draft?: Character): { from: number; to: number } {
  const first = draft ? undefined : st.h.plan[0]?.before.c; // 추천을 적용하기 직전, 직접 고친 것만 있는 상태
  const c = draft ?? first ?? characterOf(st);
  const change = powerChange(st, c, st.base ?? c);
  return { from: c.cp, to: (first ? st.h.cp : c.cp) * (1 + change) };
}

/** 화면에서 누른 후보를 지금 상태 기준으로 다시 찾아 적용한다. 빠르게 두 번 눌러도 같은 단계가 두 번 들어가지 않는다 */
export function applyById(st: AppState, id: string): AppState {
  const x = candidates(st).find((c) => c.id === id);
  return x ? applyCandidate(st, x) : st;
}
