// 캐릭터와 원정대 불러오기
import { REFINE_PARTS, SLOTS } from '../data';
import { parseCores, type RawGrid } from '../grid';
import { parseBaseAttack, parseGems, parseGrid, parseInfusion, parsePolish, parseRoster } from '../parse';
import { parseBonus, parseItemLevel, readGear } from '../polish';
import { guessStat, isGuessedStat } from '../power';
import { characterOf } from '../state';
import * as store from '../store';
import type { AppState, EffectLine, Engraving, RosterMember } from '../types';
import { HttpError, cached, call, type Cached } from './http';

const CHARACTER_TTL = 3 * 60_000;
const ROSTER_TTL = 30 * 60_000;

interface RawEquipment { Type: string; Grade?: string; EnhanceLevel?: number; Tooltip?: string }
interface RawProfile { CombatPower?: string | number; Stats?: { Type: string; Tooltip?: string | string[] }[] }
interface RawEngravings { Effects?: { Name?: string; Level?: number; EnhanceLevel?: number }[] }

const KOREAN_TYPE: Record<string, string> = { 'holy relic': '성물', sigil: '인장', belt: '허리띠' };

export interface CharacterData {
  equipment: { type: string; level?: number; grade?: string; lv?: number; bonus?: number; polish?: EffectLine[]; tooltip: string }[];
  engravings: [string, number | undefined, number | undefined][];
  gems: ReturnType<typeof parseGems>;
  combatPower: number;
  baseAttack: number | null;
  effects: EffectLine[];
  grid: RawGrid | null;
}

export const fetchCharacter = (key: string, name: string, force: boolean) =>
  cached<CharacterData>(store.KEY_OF.character(name), CHARACTER_TTL, force, async () => {
    const base = '/armories/characters/' + encodeURIComponent(name);
    // 각인이나 스킬만 실패하면 나머지는 그대로 보여준다
    const optional = <T,>(p: string) =>
      call<T | null>(key, base + p).catch((e: unknown) => {
        if (e instanceof HttpError) return null;
        throw e;
      });
    const [eq, profile, eng, skills, grid] = await Promise.all([
      call<RawEquipment[] | null>(key, base + '/equipment'),
      call<RawProfile | null>(key, base + '/profiles'),
      optional<RawEngravings>('/engravings'),
      optional<unknown>('/combat-skills'),
      optional<RawGrid>('/arkgrid'),
    ]);
    if (!eq && !profile) throw new Error('캐릭터를 찾지 못했습니다. 이름을 확인하세요.');
    return {
      equipment: (eq ?? []).map((x) => {
        const type = KOREAN_TYPE[String(x.Type).toLowerCase()] ?? x.Type;
        return { type, level: x.EnhanceLevel, grade: x.Grade, lv: parseItemLevel(x.Tooltip), bonus: parseBonus(x.Tooltip), polish: parsePolish(x.Tooltip), tooltip: /성물|인장|목걸이|귀걸이|반지|팔찌/.test(type) ? (x.Tooltip ?? '') : '' };
      }),
      engravings: (eng?.Effects ?? []).map((x) => [String(x.Name ?? '').replace(/\s*Lv\..*$/, ''), x.Level, x.EnhanceLevel]),
      gems: parseGems(skills),
      effects: [...(eq ?? []).flatMap((x) => parsePolish(x.Tooltip)), ...parseGrid(grid)],
      grid,
      combatPower: toNumber(profile?.CombatPower),
      baseAttack: parseBaseAttack((profile?.Stats ?? []).filter((x) => /공격력|attack/i.test(x.Type))),
    };
  });

/** 원정대 목록. 같은 원정대의 다른 캐릭터로 바꿀 때는 받아 둔 목록을 다시 쓴다 */
export async function fetchRoster(key: string, name: string): Promise<RosterMember[]> {
  const hit = store.get<Cached<RosterMember[]>>(store.KEY.roster);
  if (hit && Date.now() - hit.at < ROSTER_TTL && hit.data.some((x) => x.name === name)) return hit.data;
  const data = parseRoster(await call(key, `/characters/${encodeURIComponent(name)}/siblings`));
  store.set(store.KEY.roster, { at: Date.now(), data });
  return data;
}

const toNumber = (v: unknown) => +String(v ?? '').replace(/,/g, '') || 0;

/**
 * 원정대 캐릭터의 전투력. 목록 API에는 없어서 캐릭터마다 한 번씩 부른다.
 * 하나 읽을 때마다 onRead로 알리고, 받아 둔 값은 다시 부르지 않는다
 */
export async function fetchPowers(key: string, names: string[], force: boolean, onRead: (all: Record<string, number>) => void) {
  const saved = store.get<Record<string, Cached<number>>>(store.KEY.powers) ?? {};
  const fresh = Object.fromEntries(names.flatMap((n) => (saved[n] ? [[n, saved[n]]] : [])));
  const report = () => onRead(Object.fromEntries(Object.entries(fresh).map(([n, x]) => [n, x.data])));
  const queue = names.filter((n) => force || !fresh[n] || Date.now() - fresh[n].at > ROSTER_TTL);
  report();
  const work = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      try {
        const p = await call<RawProfile | null>(key, `/armories/characters/${encodeURIComponent(name)}/profiles`);
        fresh[name] = { at: Date.now(), data: toNumber(p?.CombatPower) };
      } catch (e) {
        if (!(e instanceof HttpError)) {
          queue.length = 0; // 호출 한도나 키 문제면 나머지도 실패한다
          throw e;
        }
      }
      store.set(store.KEY.powers, fresh);
      report();
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}

/** 읽은 값을 상태에 넣는다. 같은 캐릭터면 못 읽은 항목에 예전 값을 남긴다 */
export function applyCharacter(st: AppState, d: CharacterData, sameCharacter: boolean) {
  const keep = sameCharacter && !st.h.demo;
  const missing: string[] = [];
  const unread: unknown[] = [];
  const h = { ...st.h, bad: [] as number[], demo: 0, plan: [], fx: d.effects };
  const valid = (v: number | undefined, max: number): v is number => Number.isInteger(v) && v! >= 0 && v! <= max;

  const seen: Record<string, number> = {};
  let sup = keep ? st.h.sup : undefined;
  const s = SLOTS.map(([label, kind], i) => {
    const type = label.split(' ')[0];
    const nth = (seen[type] = (seen[type] ?? 0) + 1);
    const item = d.equipment.filter((x) => x.type.includes(type))[nth - 1];
    const r = item && parseInfusion(item.tooltip, kind);
    if (!r) {
      missing.push(label);
      if (item) unread.push(item);
      h.bad.push(i);
      return keep ? st.s[i] : [1, 0, 20, 20, 20];
    }
    if (r.sup) sup = true;
    return [r.phase, keep && st.s[i][0] === r.phase ? st.s[i][1] : 0, ...r.lines];
  });

  h.sup = sup;

  h.gear = readGear(d.equipment);
  h.grid = parseCores(d.grid, sup);
  const slots = d.grid?.Slots ?? [];
  if (slots.length && !h.grid.some((x) => x.gems.some(Boolean))) {
    missing.push('아크 그리드 젬(추천 탭의 젬 비교에서 입력)');
    unread.push({ type: '아크 그리드', sample: slots[0] });
  }

  h.ref = REFINE_PARTS.map((name, i) => {
    const item = d.equipment.find((x) => x.type === name || (name === '견갑' && /어깨/.test(x.type)));
    if (item && valid(item.level, 25)) return item.level;
    missing.push(name + ' 재련');
    return keep ? st.h.ref[i] : null;
  });

  const blank = (): Engraving => ['', 0, 0];
  const eng = d.engravings.filter((x): x is Engraving => !!x[0] && valid(x[1], 4) && valid(x[2], 7)).slice(0, 5);
  if (eng.length) h.eng = [...eng, ...Array.from({ length: 5 - eng.length }, blank)];
  else {
    missing.push('각인');
    if (!keep) h.eng = Array.from({ length: 5 }, blank);
  }

  if (d.gems.levels.length) h.gem = d.gems.levels;
  else {
    missing.push('보석');
    unread.push({ type: '보석', sample: d.gems.sample });
    if (!keep) h.gem = [];
  }

  if (d.combatPower > 0) h.cp = d.combatPower;
  else missing.push('전투력');
  if (!d.baseAttack) missing.push('기본 공격력');

  const atk = d.baseAttack || st.e.atk;
  const state: AppState = { ...st, s, h, e: { ...st.e, atk, stat: isGuessedStat(st.e) ? guessStat(atk) : st.e.stat } };
  state.base = characterOf(state);
  return { state, missing, unread };
}
