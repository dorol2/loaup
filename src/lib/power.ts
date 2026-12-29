import { ENV_FIELDS, GEM_ATTACK } from './data';
import { effects } from './effects';
import type { AppState, Character, Env } from './types';

/**
 * 마력 주입 옵션이 전투력에 들어가는 식. 로펙 시뮬레이터에서 기상술사 두 캐릭터(전투력 12,004와 7,604)의
 * 옵션을 하나씩 바꿔 얻은 값에 맞췄다(2026-12-30).
 *
 *   전투력 ∝ (1.016 + 스킬 피해 합 + 1.35 × 스킬 위력 합)   부위가 달라도 서로 더한다
 *          × (1.025 + 기본 공격력 % 합)
 *          × (공격력 + 기본 공격력 옵션 합)
 *          × √(힘·민첩·지능)
 */
const DAMAGE_BASE = 1.016;
const ATTACK_BASE = 1.025;

/** 기본 공격력 옵션이 더해지는 공격력. 프로필의 기본 공격력에는 다른 배율이 섞여 있어 두 캐릭터 값으로 맞춘 식을 쓴다 */
export const plainAttack = (atk: number) => 502.5 * Math.sqrt(atk);

const DEFAULT_STAT = ENV_FIELDS.find((f) => f.key === 'stat')!.initial;
/** API가 주지 않는 힘·민첩·지능의 어림값 */
export const guessStat = (atk: number) => Math.round(4.64 * plainAttack(atk));
/** 직접 넣지 않은 값(예전 기본값이나 어림값)인지 */
export const isGuessedStat = (e: Env) => e.stat === DEFAULT_STAT || e.stat === guessStat(e.atk);

function totals(e: Env, c: Character, bad: number[]) {
  const { rows } = effects({ ...c, bad, gem: [] }, []);
  const of = (name: string, pct: boolean) => rows.find((x) => x.name === name && x.pct === pct)?.total ?? 0;
  return {
    damage: DAMAGE_BASE + (e.w0 * of('스킬 위력', true) + e.w1 * of('스킬 피해', true)) / 100,
    percent: of('기본 공격력', true),
    flat: of('기본 공격력', false),
    stat: of('힘·민첩·지능', false),
  };
}
const attackBase = (gems: number[]) => ATTACK_BASE + gems.reduce((s, lv) => s + (GEM_ATTACK[lv] ?? 0), 0) / 100;

/** 마력 주입만 base에서 c로 바뀌었을 때의 전투력 배율. 어느 한쪽에서 못 읽은 부위는 뺀다 */
export function infusionRatio(e: Env, c: Character, base: Character): number {
  const bad = [...c.bad, ...base.bad];
  const a = totals(e, base, bad);
  const b = totals(e, c, bad);
  const gem = attackBase(base.gem);
  return (
    (b.damage / a.damage) *
    ((gem + b.percent / 100) / (gem + a.percent / 100)) *
    (1 + (b.flat - a.flat) / plainAttack(e.atk)) *
    Math.sqrt(Math.max(0.01, 1 + (b.stat - a.stat) / e.stat))
  );
}

/** 지금 상태에서 옵션 한 줄, 위상 한 단계가 올리는 전투력 %로 바꾼 환산값. 이미 많이 쌓였으면 같은 옵션도 덜 오른다 */
export function marginal(st: AppState): Env {
  const now = totals(st.e, { ...st.h, s: st.s }, st.h.bad);
  const damage = +now.damage.toFixed(2); // 경로를 찾을 때 이전 계산을 다시 쓰도록 반올림한다
  return {
    ...st.e,
    w0: st.e.w0 / damage,
    w1: st.e.w1 / damage,
    atk: plainAttack(st.e.atk),
    ps: 1 / +(attackBase(st.h.gem) + now.percent / 100).toFixed(2),
  };
}
