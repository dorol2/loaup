import {
  CORES_PER_INFUSE, GRADE_PROB, INFUSE_GOLD, KIND_PROB, MAX_PHASE, OPTION_BASE, PHASE_STEP, SLOTS, phaseNeed, phaseRates,
} from './data';
import type { Env, InfusionSlot, SlotKind } from './types';

// 옵션 3줄의 조합 2,925가지(순서 무시)와 각각의 확률
const TRIPLES: [number, number, number][] = [];
const TRIPLE_PROB: number[] = [];
const INDEX = new Int16Array(15625);
const lineProb = (id: number) => KIND_PROB[Math.floor(id / 5)] * GRADE_PROB[id % 5];

for (let a = 0; a < 25; a++)
  for (let b = a; b < 25; b++)
    for (let c = b; c < 25; c++) {
      const n = TRIPLES.length;
      TRIPLES.push([a, b, c]);
      const orders = a === b && b === c ? 1 : a === b || b === c ? 3 : 6;
      TRIPLE_PROB.push(lineProb(a) * lineProb(b) * lineProb(c) * orders);
      for (const [x, y, z] of [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) INDEX[x * 625 + y * 25 + z] = n;
    }

/** 저장 전 변성을 최대 reforges회까지 가장 유리하게 쓸 때의 [기대값, 평균 사용 횟수] */
export function bestWithReforge(pay: Float64Array, reforges: number): [number, number] {
  let value = pay;
  let used = new Float64Array(TRIPLES.length);
  for (let r = 0; r < reforges; r++) {
    const nextValue = new Float64Array(TRIPLES.length);
    const nextUsed = new Float64Array(TRIPLES.length);
    for (let n = 0; n < TRIPLES.length; n++) {
      const t = TRIPLES[n];
      let v = pay[n];
      let u = 0;
      for (let i = 0; i < 3; i++) {
        const rest = t[(i + 1) % 3] * 25 + t[(i + 2) % 3];
        const kind = Math.floor(t[i] / 5);
        const grade = t[i] % 5;
        let kindV = 0, kindU = 0, gradeV = 0, gradeU = 0;
        for (let j = 0; j < 5; j++) {
          const byKind = INDEX[(j * 5 + grade) * 625 + rest];
          const byGrade = INDEX[(kind * 5 + j) * 625 + rest];
          kindV += KIND_PROB[j] * value[byKind];
          kindU += KIND_PROB[j] * used[byKind];
          gradeV += GRADE_PROB[j] * value[byGrade];
          gradeU += GRADE_PROB[j] * used[byGrade];
        }
        if (kindV > v + 1e-9) { v = kindV; u = 1 + kindU; }
        if (gradeV > v + 1e-9) { v = gradeV; u = 1 + gradeU; }
      }
      nextValue[n] = v;
      nextUsed[n] = u;
    }
    value = nextValue;
    used = nextUsed;
  }
  let e = 0, u = 0;
  for (let n = 0; n < TRIPLES.length; n++) {
    e += TRIPLE_PROB[n] * value[n];
    u += TRIPLE_PROB[n] * used[n];
  }
  return [e, u];
}

export const phaseMultiplier = (phase: number) => 1 + 0.15 * (phase - 1);

/** 옵션 한 줄의 전투력 % */
export function lineValue(env: Env, kind: SlotKind, id: number, phase: number): number {
  const k = Math.floor(id / 5);
  if (k > 3) return 0;
  const v = OPTION_BASE[kind][k][id % 5] * phaseMultiplier(phase);
  return k === 0 ? v * env.w0 : k === 1 ? v * env.w1 : k === 2 ? (v / env.atk) * 100 : (v / env.stat) * 50;
}

export const linesValue = (env: Env, kind: SlotKind, lines: number[], phase: number) =>
  lines.reduce((s, id) => s + lineValue(env, kind, id, phase), 0);

export const infuseCost = (env: Env, kind: SlotKind, reforges = 0) =>
  INFUSE_GOLD[kind] + (CORES_PER_INFUSE * (kind === 'a' ? env.pa : env.pb)) / env.bundle + reforges * env.pc;

/** 귀속 마력핵과 제어기만 쓸 때. 팔 수 없는 재료라 값을 0으로 보고 주입 골드만 든다 */
export const boundEnv = (env: Env): Env => ({ ...env, pa: 0, pb: 0, pc: 0 });

/** 운이 가장 나빠도 다음 위상에 오르는 주입 횟수 */
export const maxTriesToNextPhase = (phase: number, xp = 0) => Math.max(1, Math.ceil((phaseNeed(phase) - xp) / phaseRates(phase)[1]));

/** 다음 위상까지의 평균 주입 횟수 */
export function triesToNextPhase(phase: number, xp = 0, reforges = 0): number {
  const [p, gain, p2, gain2] = phaseRates(phase);
  const q = 1 - (1 - p) * (1 - p2) ** reforges;
  const cap = Math.max(1, Math.ceil((phaseNeed(phase) - xp) / (gain + gain2 * reforges)));
  return (1 - (1 - q) ** cap) / q;
}

const payoff = (env: Env, kind: SlotKind, phase: number, f: (total: number) => number) => {
  const v = Array.from({ length: 25 }, (_, i) => lineValue(env, kind, i, phase));
  return Float64Array.from(TRIPLES, ([a, b, c]) => f(v[a] + v[b] + v[c]));
};

const phaseGain = (env: Env, kind: SlotKind, lines: number[]) => linesValue(env, kind, lines, 1) * 0.15 + PHASE_STEP[kind] * (env.ps ?? 1);

// 경로 계산에서 같은 슬롯을 여러 번 묻기 때문에 결과를 기억한다
const memo = new Map<string, number>();

/** 주입 n번 중 가장 좋은 결과만 저장할 때의 기대 이득 */
export function bestOfN(env: Env, kind: SlotKind, lines: number[], phase: number, n: number): number {
  const key = [env.atk, env.stat, env.w0, env.w1, kind, lines, phase, n].join();
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const now = linesValue(env, kind, lines, phase);
  const v = payoff(env, kind, phase, (x) => Math.max(x, now));
  const order = [...v.keys()].sort((a, b) => v[a] - v[b]);
  let cdf = 0, prev = 0, e = 0;
  for (const i of order) {
    cdf += TRIPLE_PROB[i];
    const cur = Math.min(1, cdf) ** n;
    e += v[i] * (cur - prev);
    prev = cur;
  }
  const gain = Math.max(0, e - now);
  if (memo.size > 2000) memo.clear();
  memo.set(key, gain);
  return gain;
}

/** 지금 옵션보다 gain만큼 좋은 값에 가장 가까운 옵션 3줄. 평균적인 결과를 나타낼 때 쓴다 */
export function averageLines(env: Env, kind: SlotKind, lines: number[], phase: number, gain: number): number[] {
  const now = linesValue(env, kind, lines, phase);
  let best = lines;
  let value = now;
  for (const t of TRIPLES) {
    const v = linesValue(env, kind, t, phase);
    if (v > value && v <= now + gain) { best = t; value = v; }
  }
  return best.map((id) => Math.min(20, id));
}

export interface SlotRank {
  slot: number;
  name: string;
  phase: number;
  tries: number;
  cost: number;
  optionRate: number;
  phaseRate: number;
  rate: number; // 골드당 전투력 %
}

/** 다음 주입 1회의 골드당 이득 순위 */
export function rankSlots(env: Env, slots: InfusionSlot[], bad: number[]): SlotRank[] {
  return slots
    .map((s, slot) => {
      const [name, kind] = SLOTS[slot];
      const [phase, xp, ...lines] = s;
      const now = linesValue(env, kind, lines, phase);
      const [gain, used] = bestWithReforge(payoff(env, kind, phase, (x) => Math.max(0, x - now)), env.mod);
      const cost = infuseCost(env, kind, used);
      const tries = phase < MAX_PHASE ? triesToNextPhase(phase, xp, used) : 0;
      const perTry = phase < MAX_PHASE ? phaseGain(env, kind, lines) / tries : 0;
      return { slot, name, phase, tries, cost, optionRate: gain / cost, phaseRate: perTry / cost, rate: (gain + perTry) / cost };
    })
    .filter((x) => !bad.includes(x.slot))
    .sort((a, b) => b.rate - a.rate);
}

export interface BudgetRow { name: string; from: number; to: number; cost: number; gain: number }

/** 예산 안에서 1%당 골드가 싼 위상부터 올린 결과 */
export function planBudget(env: Env, slots: InfusionSlot[], bad: number[], budget: number) {
  let left = budget;
  const st = slots
    .map(([phase, xp, ...lines], i) => ({
      i, name: SLOTS[i][0], kind: SLOTS[i][1], from: phase, to: phase, xp, step: phaseGain(env, SLOTS[i][1], lines), cost: 0, gain: 0,
    }))
    .filter((x) => !bad.includes(x.i));
  for (;;) {
    let pick: (typeof st)[number] | null = null;
    let pickCost = 0;
    for (const x of st) {
      if (x.to >= MAX_PHASE) continue;
      const c = triesToNextPhase(x.to, x.xp) * infuseCost(env, x.kind);
      if (c <= left && (!pick || x.step / c > pick.step / pickCost)) { pick = x; pickCost = c; }
    }
    if (!pick) break;
    left -= pickCost;
    pick.cost += pickCost;
    pick.gain += pick.step;
    pick.to++;
    pick.xp = 0;
  }
  const rows: BudgetRow[] = st.filter((x) => x.cost > 0);
  return { rows, spent: budget - left, gain: rows.reduce((s, x) => s + x.gain, 0) };
}

const GOALS: [number, number, string][] = [
  [1, 0, '1줄, 등급 무관'], [1, 3, '1줄, 상급 이상'], [2, 0, '2줄, 등급 무관'],
  [2, 3, '2줄, 상급 이상'], [3, 0, '3줄, 등급 무관'], [3, 3, '3줄, 상급 이상'],
];

/** 스킬 위력·스킬 피해 목표별 기대 횟수 */
export const goalTable = (env: Env, kind: SlotKind, reforges: number) =>
  GOALS.map(([count, minGrade, name]) => {
    const pay = Float64Array.from(TRIPLES, (t) => +(t.filter((i) => i < 10 && i % 5 >= minGrade).length >= count));
    const [p, used] = bestWithReforge(pay, reforges);
    return { name, mean: 1 / p, unlucky: Math.max(1, Math.log(0.1) / Math.log(1 - p)), cost: infuseCost(env, kind, used) / p, bound: INFUSE_GOLD[kind] / p, cores: CORES_PER_INFUSE / p, used };
  });

/** from에서 to위상까지 오르는 데 걸린 횟수가 n번일 확률 */
function phaseTries(from: number, to: number, xp: number, reforges: number): number[] {
  let dist = [1];
  for (let p = from; p < to; p++) {
    const [rate, gain, rate2, gain2] = phaseRates(p);
    const q = 1 - (1 - rate) * (1 - rate2) ** reforges;
    const cap = Math.max(1, Math.ceil((phaseNeed(p) - (p === from ? xp : 0)) / (gain + gain2 * reforges)));
    // 한 단계는 매번 q로 오르고 cap번째에는 반드시 오른다
    const next = Array<number>(dist.length + cap).fill(0);
    let run = 0; // 아직 이 단계에 머물러 있을 확률
    for (let n = 0; n < next.length; n++) {
      next[n] += run * q;
      run *= 1 - q;
      if (n >= cap) {
        const last = (dist[n - cap] ?? 0) * (1 - q) ** cap; // cap번 안에 못 오른 몫은 cap번째에 몰아 준다
        next[n] += last;
        run -= last;
      }
      run += dist[n] ?? 0;
    }
    dist = next;
  }
  return dist;
}

/**
 * 목표 위상과 옵션이 주는 만큼의 전투력을 직접 주입으로 얻을 때까지의 평균 횟수와 비용. 더 좋은 옵션만 저장하고,
 * 위상이 오를수록 모자란 옵션을 메울 수 있어 필요한 옵션이 낮아진다
 */
export function infuseUntil(env: Env, kind: SlotKind, slot: InfusionSlot, phase: number, target: number[]) {
  const [from, xp, ...lines] = slot;
  const step = PHASE_STEP[kind] * (env.ps ?? 1);
  const goal = linesValue(env, kind, target, phase) + step * phase - 1e-9;
  // 위상별로 [주입 한 번에 필요한 옵션이 나올 확률, 쓰는 변성]. 지금 옵션으로 충분하면 1
  const odds = Array.from({ length: MAX_PHASE - from + 1 }, (_, i): [number, number] => {
    const need = goal - step * (from + i);
    return linesValue(env, kind, lines, from + i) >= need ? [1, 0] : bestWithReforge(payoff(env, kind, from + i, (x) => +(x >= need)), env.mod);
  });
  const used = Math.max(...odds.map((x) => x[1]));
  // risen[i][n] = n번 안에 from+i위상에 닿을 확률
  const risen = odds.map((_, i) => { let sum = 0; return phaseTries(from, from + i, xp, used).map((x) => (sum += x)); });
  const at = (i: number, n: number) => (i >= risen.length ? 0 : (risen[i][n] ?? 1));
  const end = risen.at(-1)!.length;
  // 평균 횟수 = Σ P(n번 돌리고도 못 끝냄). 옵션의 순위는 위상과 상관없어 지금까지 나온 옵션을 지금 위상의 기준으로 본다
  let tries = 0;
  for (let n = 0; n < end; n++) odds.forEach(([p], i) => { if (p < 1) tries += (at(i, n) - at(i + 1, n)) * (1 - p) ** n; });
  const last = odds.at(-1)![0];
  if (last < 1) tries += (1 - last) ** end / last;
  return { tries, cost: tries * infuseCost(env, kind, used), bound: tries * INFUSE_GOLD[kind] };
}
