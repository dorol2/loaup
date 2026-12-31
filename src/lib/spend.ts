import { applyCandidate, candidates, isReady, type Candidate } from './recommend';
import type { AppState, Tag } from './types';

// 쓸 골드 안에서 전투력이 가장 많이 오르는 조합. 슬롯이나 부위마다 최종 상태를 하나만 고르므로
// 주입한 뒤 주문서로 덮는 것처럼 앞에 쓴 값을 버리는 일이 생기지 않는다

/** 한 부위를 어디까지 올릴지의 선택지 하나 */
interface Option { steps: Candidate[]; cost: number; value: number }
interface Node { cost: number; value: number; prev?: Node; option?: Option }

export interface SpendRow { name: string; tag: Tag; cost: number; points: number; detail?: string }
export interface Spend {
  rows: SpendRow[];
  cost: number;
  cp: number;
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
function chain(start: AppState, budget: number, pick: (x: Candidate, step: number) => boolean, from = NONE): Option[] {
  const out: Option[] = [];
  let st = start;
  let now = from;
  for (let i = 0; i < 30; i++) {
    const x = candidates(st).find((c) => c.apply && isReady(c) && pick(c, i));
    if (!x || now.cost + x.cost > budget) break;
    now = add(now, x);
    out.push(now);
    st = act(st, x);
  }
  return out;
}

/** 서로 상관없이 고를 수 있는 부위마다의 선택지 */
function optionGroups(st: AppState, budget: number): Option[][] {
  const all = candidates(st, true).filter((x) => x.apply && isReady(x));
  const groups: Option[][] = [];
  const slots = new Set(all.flatMap((x) => /^[ms](\d+)-/.exec(x.id)?.[1] ?? []));
  for (const i of slots) {
    const infuse = (x: Candidate) => x.id.startsWith(`m${i}-`);
    const options = chain(st, budget, infuse);
    for (const x of all) if (x.id.startsWith(`s${i}-`) && x.cost <= budget) {
      const scroll = add(NONE, x);
      options.push(scroll, ...chain(act(st, x), budget, infuse, scroll));
    }
    groups.push(options);
  }
  for (const x of all) {
    if (/^[ms]\d+-/.test(x.id)) continue;
    if (x.kind === '보석' && x.custom == null) {
      const lv = +x.id.slice(1);
      const options = chain(st, budget, (c, n) => c.id === `g${lv + n}`);
      for (const have of st.h.gem) if (have === lv) groups.push(options);
      continue;
    }
    // 재련 r0-18, 각인 e원한2, 연마 p3-1760처럼 끝의 숫자가 지금 단계다. 직접 넣은 후보는 한 번만
    const key = /^(r\d+-|p\d+-|e.*?)\d+$/.exec(x.id)?.[1];
    groups.push(key && x.custom == null ? chain(st, budget, (c) => c.id.startsWith(key)) : x.cost <= budget ? [add(NONE, x)] : []);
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

function best(groups: Option[][], budget: number): Option[] {
  let nodes: Node[] = [{ cost: 0, value: 0 }];
  for (const options of groups) {
    const next = [...nodes];
    for (const prev of nodes) for (const option of options) {
      const cost = prev.cost + option.cost;
      if (cost <= budget) next.push({ cost, value: prev.value + option.value, prev, option });
    }
    nodes = prune(next, budget);
  }
  const out: Option[] = [];
  for (let n: Node | undefined = nodes.at(-1); n?.option; n = n.prev) out.push(n.option);
  return out.sort((a, b) => a.cost / a.value - b.cost / b.value);
}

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
  return [...ends].map(([to, parts]) => `${to}단계까지: ${parts.join(', ')}`).join(' / ');
}

/** 고른 것을 차례로 적용하며 비용과 점수를 다시 잰다. 가진 재련 재료는 여러 부위가 나눠 쓰고 옵션끼리도 서로 영향을 준다 */
function replay(start: AppState, picked: Option[]) {
  let st = start;
  let cost = 0;
  const rows: (SpendRow & { key: string; parts: string[] })[] = [];
  for (const { steps } of picked) {
    const before = st.h.cp;
    let sum = 0;
    for (const step of steps) {
      const x = candidates(st, true).find((c) => c.id === step.id && c.apply && isReady(c)) ?? step;
      st = act(st, x);
      sum += x.cost;
    }
    cost += sum;
    const { kind, tag, custom } = steps[0];
    const name = title(steps);
    // 연마는 한 줄로, 보석은 같은 레벨끼리 모은다
    const key = custom != null ? '' : kind === '연마' ? '연마' : kind === '보석' ? name : '';
    const same = key && rows.find((x) => x.key === key);
    const row = same || { key, name, tag, cost: 0, points: 0, parts: [] };
    if (!same) rows.push(row);
    row.cost += sum;
    row.points += st.h.cp - before;
    row.parts.push(name);
  }
  return {
    rows: rows.map(({ key, parts, ...x }): SpendRow => parts.length < 2 ? x
      : key === '연마' ? { ...x, name: `연마 ${parts.length}부위`, detail: polished(parts) }
        : { ...x, name: x.name.replace('1개', `${parts.length}개`) }),
    cost, cp: st.h.cp,
  };
}

export function spend(start: AppState, budget: number): Spend {
  const groups = optionGroups(start, budget);
  let picked = best(groups, budget);
  let done = replay(start, picked);
  // 재료를 나눠 쓰느라 예산을 넘으면, 넘지 않는 가장 큰 한도를 찾는다
  if (done.cost > budget + 1) {
    let low = 0;
    let high = budget;
    [picked, done] = [[], replay(start, [])];
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) / 2;
      const some = best(groups, mid);
      const r = replay(start, some);
      if (r.cost > budget + 1) { high = mid; continue; }
      low = mid;
      if (r.cp > done.cp) [picked, done] = [some, r];
    }
  }
  const scrollable = new Set(candidates(start, true).filter((x) => x.kind === '주문서' && isReady(x)).map((x) => /^s(\d+)-/.exec(x.id)?.[1]));
  const infusedOnly = picked
    .filter(({ steps: [x] }) => x.kind === '마력 주입' && scrollable.has(/^m(\d+)-/.exec(x.id)?.[1]))
    .map(({ steps: [x] }) => x.name.replace(/ \d+→.*/, ''));
  return { ...done, infusedOnly };
}
