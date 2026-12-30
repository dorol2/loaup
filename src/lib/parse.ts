// 오픈 API 응답 해석. 마력 주입과 보석은 공식 문서에 세부 형식이 없어 여러 모양을 받아들인다
import type { RawGrid } from './grid';
import { OPTION_BASE, SUPPORT_BASE } from './data';
import { phaseMultiplier } from './infusion';
import type { EffectLine, RosterMember, SlotKind } from './types';

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '');

/** 툴팁 JSON을 요소별 텍스트로 바꾼다 */
function sections(tooltip: unknown): string[] {
  let o: unknown = tooltip;
  try {
    if (typeof tooltip === 'string') o = JSON.parse(tooltip);
  } catch {
    return [];
  }
  const walk = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(walk) : [];
  return Object.values((o ?? {}) as object).map((e) =>
    stripTags(walk(e).join('\n').replace(/<br\s*\/?>/gi, '\n')).replace(/&nbsp;/g, ' '),
  );
}

/** 등급 글자가 있으면 그대로, 없으면 위상별 수치표에서 가장 가까운 등급. 못 찾으면 -1 */
function gradeOf(line: string, kind: SlotKind, option: number, value: number, phase: number, support: boolean): number {
  const m = line.match(/최상|최하|상급|중급|하급|[[(](상|중|하)[\])]/);
  if (m) {
    if (m[0] === '최상') return 4;
    if (m[0] === '최하') return 0;
    return { 상: 3, 중: 2, 하: 1 }[(m[1] ?? m[0][0]) as '상' | '중' | '하'];
  }
  if (support) {
    // 수치가 작아 등급 사이가 0.01%까지 좁다. 게임처럼 소수 둘째 자리 아래를 버린 값끼리 비교한다
    const off = SUPPORT_BASE[kind][option].map((b) => Math.abs(Math.floor(b * phaseMultiplier(phase) * 100 + 1e-6) - Math.round(value * 100)));
    const near = off.indexOf(Math.min(...off));
    return off[near] <= 1 ? near : -1;
  }
  const diff = OPTION_BASE[kind][option].map((b) => Math.abs(b * phaseMultiplier(phase) - value) / (b * phaseMultiplier(phase)));
  const best = diff.indexOf(Math.min(...diff));
  return diff[best] < 0.12 ? best : -1;
}

export function parseInfusion(tooltip: unknown, kind: SlotKind): { phase: number; lines: number[]; sup?: boolean } | null {
  const text = sections(tooltip).filter((x) => /마력\s*(주입|효과)|위상/.test(x)).join('\n');
  const pm = text.match(/(\d+)\s*(?:단계\s*)?위상|위상\s*(?:단계)?\s*[:：]?\s*(?:Lv\.?\s*)?(\d+)/);
  const phase = pm ? +(pm[1] ?? pm[2]) : 0;
  if (phase < 1 || phase > 11) return null;
  const lines: number[] = [];
  let sup: boolean | undefined;
  for (const line of text.split('\n')) {
    const m = line.match(
      /(스킬\s*위력|스킬\s*피해|기본\s*공격력|힘|민첩|지능|최대\s*마나|물리\s*방어력|마법\s*방어력)[^\d+]*\+?\s*([\d,]+(?:\.\d+)?)\s*(%?)/,
    );
    if (!m) continue;
    const name = m[1].replace(/\s/g, '');
    if (name === '기본공격력' && m[3]) continue; // 위상 기본 효과
    const option = name === '스킬위력' ? 0 : name === '스킬피해' ? 1 : name === '기본공격력' ? 2 : /힘|민첩|지능/.test(name) ? 3 : 4;
    if (option === 4) {
      lines.push(20);
      continue;
    }
    const support = option < 2 && /(위력|피해)\s*지원/.test(line);
    if (support) sup = true;
    const grade = gradeOf(line, kind, option, +m[2].replace(/,/g, ''), phase, support);
    if (grade < 0) return null;
    lines.push(option * 5 + grade);
  }
  return lines.length === 3 ? { phase, lines, sup } : null;
}

const EFFECT = /^[^가-힣]*([가-힣][가-힣\s/·]*?)\s*\+?\s*([\d,]+(?:\.\d+)?)\s*(%?)/;

const effectName = (s: string) => {
  const name = s.trim().replace(/\s+/g, ' ');
  return /힘|민첩|지능/.test(name) ? '힘·민첩·지능' : name;
};

const toLine = (src: EffectLine['src'], text: string): EffectLine | null => {
  const m = text.match(EFFECT);
  const value = m ? +m[2].replace(/,/g, '') : 0;
  return m && value > 0 ? { src, name: effectName(m[1]), value, pct: !!m[3] } : null;
};

/** 장비 한 개의 연마 효과(최대 5줄) */
export function parsePolish(tooltip: unknown): EffectLine[] {
  const known = /공격력|힘|민첩|지능|마나|생명력|무력화|극대화|숙련도|가호|성흔/;
  return sections(tooltip)
    .filter((x) => /연마/.test(x) && !/위상|마력\s*주입/.test(x))
    .flatMap((x) => x.split('\n'))
    .filter((x) => !/단계|레벨/.test(x))
    .map((x) => toLine('연마', x))
    .filter((x): x is EffectLine => !!x && known.test(x.name))
    .slice(0, 5);
}

/** 아크 그리드 젬 효과 합계 */
export const parseGrid = (raw: Pick<RawGrid, 'Effects'> | null): EffectLine[] =>
  (raw?.Effects ?? []).flatMap((x) => {
    const m = stripTags(x.Tooltip ?? '').match(/([\d,]+(?:\.\d+)?)\s*%/);
    return x.Name && m ? [{ src: '아크 그리드' as const, name: effectName(x.Name), value: +m[1].replace(/,/g, ''), pct: true }] : [];
  });

const asText = (v: unknown) => stripTags(typeof v === 'string' ? v : JSON.stringify(v ?? ''));
const validLevel = (n: number) => (n > 0 && n < 13 ? n : 0);

/** 보석 레벨을 Level 필드, 이름, 툴팁 순으로 찾는다 */
function gemLevel(gem: unknown): number {
  if (!gem || typeof gem !== 'object') return 0;
  const entries = Object.entries(gem);
  for (const [k, v] of entries) {
    const n = /level/i.test(k) ? validLevel(parseInt(asText(v).replace(/^\D+/, ''))) : 0;
    if (n) return n;
  }
  for (const [k, v] of entries) {
    if (!/name|tooltip/i.test(k)) continue;
    const m = asText(v).match(/(\d+)\s*레벨[^\d"]{0,12}보석|보석[^\d"]{0,8}(\d+)\s*레벨|보석 레벨\D{0,4}(\d+)/);
    const n = m ? validLevel(+(m[1] ?? m[2] ?? m[3])) : 0;
    if (n) return n;
  }
  return 0;
}

/** 스킬 목록에서 보석 레벨을 모은다. 하나도 없으면 확인용 원본(sample)을 남긴다 */
export function parseGems(skills: unknown): { levels: number[]; sample: unknown } {
  const list = (Array.isArray(skills) ? skills : (Object.values((skills ?? {}) as object).find(Array.isArray) ?? [])) as unknown[];
  const raw = list.flatMap((x) =>
    Object.entries((x ?? {}) as object).flatMap(([k, v]) => (/gem/i.test(k) && v ? (Array.isArray(v) ? v : [v]) : [])),
  );
  const levels = raw.map(gemLevel).filter(Boolean);
  const sample = levels.length
    ? null
    : { skills: list.length, keys: Object.keys((list[0] ?? {}) as object), gems: raw.length, first: JSON.stringify(raw[0] ?? null).slice(0, 3000) };
  return { levels, sample };
}

interface RawSibling { ServerName?: string; CharacterName?: string; CharacterClassName?: string; ItemAvgLevel?: string | number; ItemMaxLevel?: string | number }

/** 원정대 목록. 아이템 레벨이 높은 순 */
export const parseRoster = (raw: RawSibling[] | null): RosterMember[] =>
  (raw ?? [])
    .filter((x) => x.CharacterName)
    .map((x) => ({
      name: x.CharacterName!,
      server: x.ServerName ?? '',
      job: x.CharacterClassName ?? '',
      itemLevel: +String(x.ItemAvgLevel ?? x.ItemMaxLevel ?? 0).replace(/,/g, '') || 0,
    }))
    .sort((a, b) => b.itemLevel - a.itemLevel);

/** 프로필 툴팁에서 기본 공격력을 찾는다 */
export function parseBaseAttack(stats: { Tooltip?: string | string[] }[]): number | null {
  const m = stats.map((x) => stripTags([x.Tooltip ?? []].flat().join(' '))).join(' ').match(/기본 공격력은\s*([\d,]+)/);
  return m ? +m[1].replace(/,/g, '') : null;
}
