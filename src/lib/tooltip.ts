// 게임의 물건 설명(툴팁)을 화면에 그릴 수 있는 글 조각으로 바꾼다. HTML을 그대로 넣지 않는다

export interface Piece { text: string; color?: string }
export type Line = Piece[];
export interface Block { title?: Line; lines: Line[] }
/** head는 그림 옆에 적는 등급과 티어 */
export interface ItemText { name?: Line; head: Line[]; blocks: Block[] }

const ENTITY: Record<string, string> = { nbsp: ' ', lt: '<', gt: '>', quot: '"', amp: '&' };
const decode = (s: string) => s.replace(/&(nbsp|lt|gt|quot|amp);/g, (_, k: string) => ENTITY[k]);

const POINT: Piece = { text: '◆ ', color: '#8fc31f' };

/** 글자색과 줄바꿈만 살리고 나머지 태그는 버린다 */
function readLines(html: string): Line[] {
  const lines: Line[] = [[]];
  const colors: (string | undefined)[] = [];
  for (const part of html.replace(/^\|/, '').split(/(<[^>]*>)/)) {
    if (/^<br/i.test(part) || /^<\/p/i.test(part)) lines.push([]);
    else if (/^<img/i.test(part)) { if (!lines.at(-1)!.length) lines.at(-1)!.push(POINT); } // 줄 앞의 작은 그림은 점으로 바꾼다
    else if (/^<font/i.test(part)) colors.push(/color=['"]?(#[0-9a-f]{6})\b/i.exec(part)?.[1] ?? colors.at(-1));
    else if (/^<\/font/i.test(part)) colors.pop();
    else if (part && !/^<[^>]*>$/.test(part))
      part.split(/\r?\n/).forEach((text, i) => {
        if (i) lines.push([]);
        if (text) lines.at(-1)!.push({ text: decode(text), color: colors.at(-1) });
      });
  }
  return lines.filter((l) => l.some((p) => p !== POINT && p.text.trim()));
}

/** 그림 주소처럼 글이 아닌 값 */
const isPath = (s: string) => /^(https?:|[\w./-]+\.(png|jpg|dds)$|efui_)/i.test(s);
const walk = (v: unknown): string[] =>
  typeof v === 'string' ? (v.trim() && !isPath(v) ? [v] : []) : v && typeof v === 'object' ? Object.values(v).flatMap(walk) : [];

const plain = (l: Line) => l.map((p) => p.text).join('').trim();

/** ToolTip은 { Element_000: { type, value } } 모양의 JSON 글이다. 모르는 종류도 글은 모두 보여 준다 */
export function parseTooltip(raw: string | null | undefined): ItemText {
  if (!raw) return { head: [], blocks: [] };
  let all: unknown;
  try {
    all = JSON.parse(raw);
  } catch {
    const lines = readLines(raw);
    return { head: [], blocks: lines.length ? [{ lines }] : [] };
  }
  let name: Line | undefined;
  const head: Line[] = [];
  const blocks: Block[] = [];
  for (const x of Object.values((all ?? {}) as Record<string, { type?: string; value?: unknown } | null>)) {
    if (x?.type === 'Progress') continue; // 경험치 막대
    const texts = walk(x?.value);
    if (x?.type === 'NameTagBox') {
      name ??= readLines(texts.join(' '))[0];
      continue;
    }
    if (x?.type === 'ItemTitle') {
      head.push(...texts.flatMap(readLines));
      continue;
    }
    if (x?.type === 'IndentStringGroup') {
      for (const g of Object.values((x.value ?? {}) as Record<string, { topStr?: string; contentStr?: Record<string, { bPoint?: unknown; contentStr?: string }> } | null>)) {
        const title = readLines(g?.topStr ?? '')[0];
        const lines = Object.values(g?.contentStr ?? {}).flatMap((c) => readLines(c?.contentStr ?? '').map((l, i) => (c.bPoint && !i && l[0] !== POINT ? [POINT, ...l] : l)));
        if (title || lines.length) blocks.push({ ...(title ? { title } : {}), lines });
      }
      continue;
    }
    const titled = x?.type === 'ItemPartBox' && texts.length > 1;
    const title = titled ? readLines(texts[0])[0] : undefined;
    const lines = (titled ? texts.slice(1) : texts).flatMap(readLines);
    if (lines.length || title) blocks.push({ ...(title ? { title } : {}), lines });
  }
  // 이름을 다시 적은 칸은 뺀다
  const same = name && plain(name);
  return { ...(name ? { name } : {}), head, blocks: blocks.filter((b) => b.title || b.lines.some((l) => plain(l) !== same)) };
}
