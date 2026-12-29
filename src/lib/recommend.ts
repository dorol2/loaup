import {
  ENGRAVING_GAIN, GEM_GAIN, MAX_PHASE, PHASE_STEP, REFINE_PARTS, SLOTS, WEAPON_REFINE_COST, refineGain,
} from './data';
import { gold, nf } from './format';
import { bestOfN, infuseCost, linesValue, phaseMultiplier, triesToNextPhase } from './infusion';
import type { AppState, Character, Env } from './types';

export type Source = '확률 기반' | '추정' | '직접 입력' | '입력 필요';

export interface Candidate {
  id: string;
  kind: string;
  name: string;
  gain: number;
  cost: number;
  source: Source;
  tip: string;
  custom?: number; // 직접 추가한 후보의 번호
}

export const isReady = (x: Candidate) => x.gain > 0 && x.cost > 0;

/** 할 수 있는 스펙업 전체. 1%당 골드가 싼 순, 값이 빈 항목은 뒤로 */
export function candidates(st: AppState): Candidate[] {
  const { h, e } = st;
  const out: Candidate[] = [];
  const add = (id: string, kind: string, name: string, gain: number, cost: number, source: Source, tip: string) => {
    const o = h.ov[id] ?? {};
    const edited = (o.g ?? 0) > 0 || (o.c ?? 0) > 0;
    out.push({ id, kind, name, gain: o.g || gain, cost: o.c || cost, source: edited ? '직접 입력' : source, tip });
  };

  st.s.forEach((s, i) => {
    if (h.bad.includes(i)) return;
    const [name, kind] = SLOTS[i];
    const [phase, xp, ...lines] = s;
    const canRise = phase < MAX_PHASE;
    const n = canRise ? Math.round(triesToNextPhase(phase, xp)) : 50;
    const option = bestOfN(e, kind, lines, phase, n);
    const scaled = ((linesValue(e, kind, lines, phase) + option) / phaseMultiplier(phase)) * 0.15;
    add(
      `m${i}-${s.join('.')}`, '마력 주입',
      canRise ? `${name} ${phase}→${phase + 1}위상` : `${name} 옵션 다시 뽑기 50번`,
      option + (canRise ? PHASE_STEP[kind] + scaled : 0), n * infuseCost(e, kind), '확률 기반',
      `평균 ${n}번 주입, 더 좋은 옵션만 저장`,
    );
  });

  REFINE_PARTS.forEach((name, i) => {
    const lv = h.ref[i];
    if (lv == null || lv > 24) return;
    const cost = i === 0 ? (WEAPON_REFINE_COST[lv] ?? 0) : 0;
    add(`r${i}-${lv}`, '재련', `${name} ${lv}→${lv + 1}단계`, refineGain(i), cost, '추정', cost ? '불씨 사용 평균' : '평균 비용을 넣으세요');
  });

  h.eng.forEach(([name, book]) => {
    if (!name || book > 3) return;
    const price = h.m.book[name];
    add(
      `e${name}${book}`, '각인', `${name} 유물 ${book}→${book + 1}단계`, ENGRAVING_GAIN, price ? price * 5 : 0, '추정',
      price ? `각인서 5권, 권당 ${gold(price)}` : '각인서 5권 값을 넣으세요',
    );
  });

  [...new Set(h.gem)].filter((lv) => lv > 0 && lv < 12).forEach((lv) => {
    const same = h.m.gem[lv];
    const next = h.m.gem[lv + 1];
    const merge = same ? same * (lv > 10 ? 1 : 2) : 0;
    const cost = merge && next ? Math.min(merge, next) : merge || next || 0;
    add(
      `g${lv}`, '보석', `보석 1개 ${lv}→${lv + 1}레벨`, GEM_GAIN[lv] ?? 0, cost, '추정',
      cost ? (cost === next ? '완제품 구매' : '같은 레벨을 사서 합성') : '비용을 넣으세요',
    );
  });

  add('polish', '연마', '연마 효과 변환', 0, 0, '입력 필요', '원하는 효과까지 드는 평균 비용');
  add('grid', '아크 그리드', '젬 교체', 0, 0, '입력 필요', '바꿀 젬의 전투력 증가와 비용');
  h.my.forEach((x, i) =>
    out.push({
      id: `my${i}`, custom: i, kind: x.k, name: x.n, gain: (x.p / h.cp) * 100, cost: x.c, source: '직접 입력', tip: `전투력 +${nf.format(x.p)}`,
    }),
  );

  const shown = out.filter((x) => h.est || x.source !== '추정');
  return [
    ...shown.filter(isReady).sort((a, b) => a.cost / a.gain - b.cost / b.gain),
    ...shown.filter((x) => !isReady(x)),
  ];
}

/** 환산값이 있는 요소만 곱한 전투력 지수. 원래 못 읽은 칸을 채운 것은 상승으로 치지 않는다 */
function power(env: Env, c: Character, base: Character): number {
  let v = 1;
  const up = (x: number) => { v *= 1 + x / 100; };
  c.ref.forEach((lv, i) => base.ref[i] != null && up((lv ?? 0) * refineGain(i)));
  c.s.forEach(([phase, , ...lines], i) => {
    if (c.bad.includes(i) || base.bad.includes(i)) return;
    const kind = SLOTS[i][1];
    up(linesValue(env, kind, lines, phase) + PHASE_STEP[kind] * (phase - 1));
  });
  c.eng.forEach((x, i) => x[0] && base.eng[i][0] && up((x[1] + x[2]) * ENGRAVING_GAIN));
  if (base.gem.length) c.gem.forEach((lv) => { for (let k = 6; k < Math.min(lv, 10); k++) up(GEM_GAIN[k]); });
  return v;
}

/** 원래 상태와 비교한 예상 전투력 변화율 */
export const powerChange = (env: Env, now: Character, base: Character) => power(env, now, base) / power(env, base, base) - 1;
