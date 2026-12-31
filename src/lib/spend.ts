import { gold } from './format';
import { applyCandidate, candidates, isReady, type Candidate } from './recommend';
import { GEAR } from './polish';
import { CORE, OWN_NAMES, isPlenty } from './refine';
import type { AppState, Tag } from './types';

// 쓸 골드 안에서 전투력이 가장 많이 오르는 조합. 슬롯이나 부위마다 최종 상태를 하나만 고르므로
// 주입한 뒤 주문서로 덮는 것처럼 앞에 쓴 값을 버리는 일이 생기지 않는다

/** 한 부위를 어디까지 올릴지의 선택지 하나 */
interface Option { steps: Candidate[]; cost: number; value: number }
interface Node { cost: number; value: number; prev?: Node; option?: Option }

export interface SpendRow { name: string; tag: Tag; cost: number; points: number; detail?: string; item: string } // item은 그림을 찾을 거래소 물건 이름
export interface Spend {
  rows: SpendRow[];
  cost: number; // 가진 재료를 뺀 평균 비용
  worst: number; // 모두 천장까지 갔을 때
  saved: number; // 가진 재료로 아낀 골드
  cp: number;
  buy: { name: string; count: number }[]; // 거래소에서 살 것
  left?: { gold: number; next?: { name: string; cost: number } }; // 골드가 많이 남을 때 남는 골드와, 그다음으로 싼 것
  reached: boolean; // 목표 전투력에 닿았는지. 쓸 골드로 찾을 때는 늘 참
  /** 주입만 고른 슬롯 가운데 주문서도 쓸 수 있는 곳. 나중에 주문서를 사면 이 주입은 헛돈이 된다 */
  infusedOnly: string[];
}

const MAX_NODES = 1500;
const NONE: Option = { steps: [], cost: 0, value: 0 };
const act = (st: AppState, x: Candidate): AppState => {
  const next = applyCandidate(st, x);
  return { ...next, h: { ...next.h, plan: [] } };
};
const add = (o: Option, x: Candidate): Option => ({ steps: [...o.steps, x], cost: o.cost + x.cost, value: o.value + Math.log1p(x.gain / 100) });

/** 고른 후보를 이어서 올릴 때 거치는 모든 상태 */
function chain(start: AppState, budget: number, only: string, pick: (x: Candidate, step: number) => boolean, from = NONE): Option[] {
  const out: Option[] = [];
  let st = start;
  let now = from;
  for (let i = 0; i < 30; i++) {
    const x = candidates(st, { only }).find((c) => c.apply && isReady(c) && pick(c, i));
    if (!x || now.cost + x.cost > budget) break;
    now = add(now, x);
    out.push(now);
    st = act(st, x);
  }
  return out;
}

/** 서로 상관없이 고를 수 있는 부위마다의 선택지 */
function optionGroups(st: AppState, budget: number): Option[][] {
  const all = candidates(st, { every: true }).filter((x) => x.apply && isReady(x));
  const groups: Option[][] = [];
  const slots = new Set(all.flatMap((x) => /^[ms](\d+)-/.exec(x.id)?.[1] ?? []));
  for (const i of slots) {
    const infuse = (x: Candidate) => x.id.startsWith(`m${i}-`);
    const options = chain(st, budget, '마력 주입', infuse);
    for (const x of all) if (x.id.startsWith(`s${i}-`) && x.cost <= budget) {
      const scroll = add(NONE, x);
      options.push(scroll, ...chain(act(st, x), budget, '마력 주입', infuse, scroll));
    }
    groups.push(options);
  }
  for (const x of all) {
    if (/^[ms]\d+-/.test(x.id)) continue;
    if (x.kind === '보석' && x.custom == null) {
      const lv = +x.id.slice(1);
      const options = chain(st, budget, '보석', (c, n) => c.id === `g${lv + n}`);
      for (const have of st.h.gem) if (have === lv) groups.push(options);
      continue;
    }
    // 재련 r0-18, 각인 e원한2, 연마 p3-1760처럼 끝의 숫자가 지금 단계다. 직접 넣은 후보는 한 번만
    const key = /^(r\d+-|p\d+-|e.*?)\d+$/.exec(x.id)?.[1];
    groups.push(key && x.custom == null ? chain(st, budget, x.kind, (c) => c.id.startsWith(key)) : x.cost <= budget ? [add(NONE, x)] : []);
  }
  return groups.filter((g) => g.length);
}

/** 비용이 늘 때 전투력도 느는 것만 남기고, 너무 많으면 비용 구간마다 가장 좋은 것만 남긴다 */
function prune(nodes: Node[], budget: number): Node[] {
  const front: Node[] = [];
  for (const x of nodes.sort((a, b) => a.cost - b.cost || b.value - a.value)) if (!front.length || x.value > front.at(-1)!.value) front.push(x);
  if (front.length <= MAX_NODES) return front;
  const bucket = (x: Node) => Math.floor((x.cost / budget) * MAX_NODES);
  return front.filter((x, i) => i === front.length - 1 || bucket(x) !== bucket(front[i + 1]));
}

/** 비용과 전투력을 맞바꾸는 가장 좋은 조합들. 뒤로 갈수록 비싸고 더 오른다 */
function frontier(groups: Option[][], budget: number): Node[] {
  let nodes: Node[] = [{ cost: 0, value: 0 }];
  for (const options of groups) {
    const next = [...nodes];
    for (const prev of nodes) for (const option of options) {
      const cost = prev.cost + option.cost;
      if (cost <= budget) next.push({ cost, value: prev.value + option.value, prev, option });
    }
    nodes = prune(next, budget);
  }
  return nodes;
}

const optionsOf = (node: Node): Option[] => {
  const out: Option[] = [];
  for (let n: Node | undefined = node; n?.option; n = n.prev) out.push(n.option);
  return out.sort((a, b) => a.cost / a.value - b.cost / b.value);
};

/** 이어진 단계를 "무기 18→20단계", "반지 1에 3등급 주문서 쓴 뒤 7→8위상"으로 줄인다 */
function title(steps: Candidate[]): string {
  const range = (xs: Candidate[]) => {
    const [a, b] = [xs[0], xs.at(-1)!].map((x) => /^(.*?)(\d+)→(\d+)(.*)$/.exec(x.name));
    return a && b ? { part: a[1], text: `${a[2]}→${b[3]}${a[4]}` } : null;
  };
  if (steps[0].kind === '주문서') {
    const rest = steps.length > 1 && range(steps.slice(1));
    return steps[0].name + (rest ? ` 쓴 뒤 ${rest.text}` : '');
  }
  const r = range(steps);
  return r ? r.part + r.text : steps[0].name;
}

/** "장갑 연마 2→5단계"들을 "5단계까지: 장갑, 목걸이"로 모은다 */
function polished(names: string[]): string {
  const ends = new Map<string, string[]>();
  for (const n of names) {
    const m = /^(.*) 연마 .*→(\d+)단계$/.exec(n);
    if (m) ends.set(m[2], [...(ends.get(m[2]) ?? []), m[1]]);
  }
  const all = names.length === GEAR.length && ends.size === 1;
  return [...ends].map(([to, parts]) => all ? `전 부위 ${to}단계까지` : `${to}단계까지: ${parts.join(', ')}`).join(' / ');
}

const priceOf = (st: AppState, k: number) =>
  k === CORE.a ? st.e.pa / st.e.bundle : k === CORE.b ? st.e.pb / st.e.bundle : st.mat.price[k];
const count = (n: number) => Math.ceil(n - 1e-6).toLocaleString('ko-KR');

/** 고른 것을 차례로 적용하며 비용과 점수를 다시 잰다. 가진 재료는 여러 부위가 나눠 쓰고 옵션끼리도 서로 영향을 준다 */
function replay(start: AppState, picked: Option[]) {
  let st = start;
  let cost = 0, worst = 0, saved = 0;
  const bought = OWN_NAMES.map(() => 0);
  const goods = new Map<string, number>(); // 주문서와 각인서
  const rows: (SpendRow & { key: string; parts: string[] })[] = [];
  for (const { steps } of picked) {
    const before = st.h.cp;
    const used = OWN_NAMES.map(() => 0);
    const had = OWN_NAMES.map(() => 0);
    let sum = 0, kept = 0, picture = '';
    for (const step of steps) {
      const x = candidates(st, { every: true, only: step.kind }).find((c) => c.id === step.id && c.apply && isReady(c)) ?? step;
      x.use?.forEach((n, k) => {
        const mine = isPlenty(st.mat, k) ? n : Math.min(n, st.mat.own[k] ?? 0);
        used[k] += n;
        had[k] += mine;
        bought[k] += n - mine;
        kept += mine * priceOf(st, k);
      });
      const scroll = /^(.*?)(?: \d)?에 (\d)등급 주문서$/.exec(x.name);
      const book = /^(.*) 유물 \d+→/.exec(x.name);
      const [item, n] = x.custom != null ? [''] : scroll ? [`${scroll[2]}등급 ${scroll[1]} 마력 주입 주문서`, 1] : book ? [`유물 ${book[1]} 각인서`, 5] : [''];
      picture ||= item ?? '';
      if (item) goods.set(item, (goods.get(item) ?? 0) + n!);
      st = act(st, x);
      sum += x.cost;
      worst += Math.max(x.cost, x.worst ?? 0);
    }
    cost += sum;
    saved += kept;
    const { kind, tag, custom } = steps[0];
    const name = title(steps);
    // 연마는 한 줄로, 보석은 같은 레벨끼리 모은다
    const key = custom != null ? '' : kind === '연마' ? '연마' : kind === '보석' ? name : '';
    const same = key && rows.find((x) => x.key === key);
    const level = kind === '보석' ? /→(\d+)레벨/.exec(name)?.[1] : '';
    const main = [CORE.a, CORE.b, 0, 1].find((k) => used[k]);
    const item = custom != null ? '' : picture || (level ? `${level}레벨` : main != null ? OWN_NAMES[main] : '');
    const row = same || { key, name, tag, item, cost: 0, points: 0, parts: [] };
    if (!same) rows.push(row);
    row.cost += sum;
    row.points += st.h.cp - before;
    row.parts.push(name);
    const core = [CORE.a, CORE.b].find((k) => used[k]);
    if (core) {
      const lack = used[core] - had[core] >= 0.5;
      row.detail = `${OWN_NAMES[core]} ` + (!had[core] ? `${count(used[core])}개 구매` : lack ? `귀속 ${count(had[core])}개 + 구매 ${count(used[core] - had[core])}개` : `귀속 ${count(used[core])}개`);
    }
    else if (kept > 0) row.detail = `귀속 재료로 약 ${gold(kept)} 아낌`;
  }
  return {
    rows: rows.map(({ key, parts, ...x }): SpendRow => parts.length < 2 ? x
      : key === '연마' ? { ...x, name: `연마 ${parts.length}부위`, detail: polished(parts) }
        : { ...x, name: x.name.replace('1개', `${parts.length}개`) }),
    cost, worst, saved, cp: st.h.cp, end: st,
    buy: [
      ...[...goods].map(([name, n]) => ({ name, count: n })),
      ...[CORE.a, CORE.b, 0, 1, 2, 3, 4].filter((k) => bought[k] >= 0.5).map((k) => ({ name: OWN_NAMES[k], count: Math.ceil(bought[k] - 1e-6) })),
    ],
  };
}

type Tried = ReturnType<typeof replay> & { picked: Option[] };
const tryNode = (start: AppState, node: Node): Tried => {
  const picked = optionsOf(node);
  return { ...replay(start, picked), picked };
};

/**
 * 조합을 고를 때 볼 상태들. 가진 재료를 부위마다 다 쓸 수 있다고 보면 재료가 모자란 조합을 고를 수 있어서,
 * 재료를 모두 시세대로 치고 고른 것도 함께 비교한다
 */
function views(start: AppState): AppState[] {
  const some = start.mat.own.some((n, k) => n > 0 && !isPlenty(start.mat, k));
  return some ? [start, { ...start, mat: { ...start.mat, own: start.mat.own.map(() => 0) } }] : [start];
}
const worth = (st: AppState) => st.mat.own.reduce((s, n, k) => s + (isPlenty(st.mat, k) ? 0 : n * priceOf(st, k)), 0);

function finish(start: AppState, { picked, end: _, ...done }: Tried, reached: boolean): Spend {
  const scrollable = new Set(candidates(start, { every: true, only: '주문서' }).filter((x) => x.kind === '주문서' && isReady(x)).map((x) => /^s(\d+)-/.exec(x.id)?.[1]));
  const infusedOnly = picked
    .filter(({ steps: [x] }) => x.kind === '마력 주입' && scrollable.has(/^m(\d+)-/.exec(x.id)?.[1]))
    .map(({ steps: [x] }) => x.name.replace(/ \d+→.*/, ''));
  return { ...done, infusedOnly, reached };
}

/** 쓸 골드 안에서 전투력이 가장 많이 오르는 조합 */
export function spend(start: AppState, budget: number): Spend {
  const found = within(start, budget);
  const gold = budget - found.cost;
  const out = finish(start, found, true);
  if (gold < Math.max(1, budget * 0.1)) return out;
  const next = candidates(found.end).filter((x) => x.apply && isReady(x) && x.cost > gold).sort((a, b) => a.cost - b.cost)[0];
  return { ...out, left: { gold, next: next && { name: next.name, cost: next.cost } } };
}

function within(start: AppState, budget: number): Tried {
  let top = tryNode(start, { cost: 0, value: 0 });
  views(start).forEach((view, i) => {
    const limit = i ? budget + Math.min(worth(start), budget * 3) : budget;
    const nodes = frontier(optionGroups(view, limit), limit);
    // 재료를 나눠 쓰느라 예산을 넘으면, 넘지 않는 가장 비싼 조합을 찾는다
    let low = 0;
    let high = nodes.length - 1;
    for (let mid = high; low <= high; mid = (low + high) >> 1) {
      const r = tryNode(start, nodes[mid]);
      if (r.cost > budget + 1) { high = mid - 1; continue; }
      low = mid + 1;
      if (r.cp > top.cp) top = r;
    }
  });
  return top;
}

/** 목표 전투력에 닿는 가장 싼 조합. 닿을 수 없으면 가장 높이 가는 조합 */
export function reach(start: AppState, target: number): Spend {
  let top: Tried | undefined; // 목표에 닿은 것 가운데 가장 싼 것
  let far = tryNode(start, { cost: 0, value: 0 }); // 닿지 못한 것 가운데 가장 높은 것
  if (far.cp >= target) return finish(start, far, true);
  const all = views(start);
  for (const view of all) {
    let last = -1;
    for (let limit = 3e5; limit < 1e11; limit *= 5) {
      const nodes = frontier(optionGroups(view, limit), limit);
      const most = nodes.at(-1)!.value;
      let need = Math.log(target / start.h.cp);
      let done = false;
      const seen = new Set<number>();
      // 옵션끼리 주고받는 영향만큼 어긋난 것을 몇 번 맞춘다
      for (let i = 0; i < 6; i++) {
        let at = nodes.findIndex((x) => x.value >= need);
        if (at < 0) at = nodes.length - 1;
        if (seen.has(at)) at = Math.min(nodes.length - 1, at + 1);
        if (seen.has(at)) break;
        seen.add(at);
        const r = tryNode(start, nodes[at]);
        if (r.cp >= target - 1e-6) {
          done = true;
          if (!top || r.cost < top.cost) top = r;
        } else if (r.cp > far.cp) far = r;
        need += Math.log(target / r.cp);
      }
      if (done || most <= last + 1e-12) break; // 골드를 늘려도 더 오를 것이 없다
      last = most;
    }
  }
  // 가진 재료가 있으면 비용이 어림과 달라 더 싼 조합을 놓칠 수 있다. 찾은 비용보다 조금 적은 골드로 한 번 더 찾는다
  if (top && all.length > 1) {
    const less = within(start, top.cost * 0.97);
    if (less.cp >= target - 1e-6) top = less;
  }
  return finish(start, top ?? far, !!top);
}
