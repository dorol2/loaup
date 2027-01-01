import { describe, expect, it } from 'vitest';
import { parseTooltip } from './tooltip';

const text = (raw: string | null) => {
  const r = parseTooltip(raw);
  const s = (l: { text: string }[] = []) => l.map((p) => p.text).join('');
  return { name: s(r.name), head: r.head.map(s), blocks: r.blocks.map((b) => [s(b.title), ...b.lines.map(s)]) };
};

describe('물건 설명', () => {
  it('이름, 등급, 본문을 차례대로 읽고 그림 주소와 숫자는 뺀다', () => {
    const raw = JSON.stringify({
      Element_000: { type: 'NameTagBox', value: "<P ALIGN='CENTER'><FONT COLOR='#F99200'>장신구 마력핵</FONT></P>" },
      Element_001: { type: 'ItemTitle', value: { bEquip: 0, leftStr0: "<FONT SIZE='12'><FONT COLOR='#F99200'>전설 재료</FONT></FONT>", leftStr1: '', qualityValue: -1, slotData: { iconGrade: 4, iconPath: 'https://cdn-lostark.game.onstove.com/a.png' } } },
      Element_002: { type: 'MultiTextBox', value: '|마력 주입에 쓴다.<BR>&lt;거래 가능&gt;' },
      Element_003: { type: 'ItemPartBox', value: { Element_000: "<FONT COLOR='#A9D0F5'>사용처</FONT>", Element_001: '목걸이<BR><BR>반지' } },
      Element_004: { type: 'IndentStringGroup', value: { Element_000: { topStr: '효과', contentStr: { Element_000: { bPoint: true, contentStr: '공격력 +1%' } } } } },
      Element_005: { type: 'Progress', value: { title: '경험치', value: 3, maximum: 9 } },
      Element_006: { type: 'SingleTextBox', value: null },
      Element_007: null,
    });
    expect(text(raw)).toEqual({ name: '장신구 마력핵', head: ['전설 재료'], blocks: [['', '마력 주입에 쓴다.', '<거래 가능>'], ['사용처', '목걸이', '반지'], ['효과', '◆ 공격력 +1%']] });
  });
  it('글자색은 겹쳐도 안쪽 것을 쓰고, 이상한 색과 태그는 버린다', () => {
    const raw = JSON.stringify({ a: { type: 'SingleTextBox', value: "가<FONT COLOR='#ff0000'>나<FONT SIZE='9'>다</FONT><FONT COLOR='#00ff00'>라</FONT></FONT>마<FONT COLOR='url(x)'>바</FONT><img src='x'></img>" } });
    expect(parseTooltip(raw).blocks[0].lines[0].map((p) => [p.text, p.color])).toEqual([['가', undefined], ['나', '#ff0000'], ['다', '#ff0000'], ['라', '#00ff00'], ['마', undefined], ['바', undefined]]);
  });
  it('줄 앞의 작은 그림은 점으로 바꾼다', () => {
    const raw = JSON.stringify({ a: { type: 'ItemPartBox', value: { Element_000: '마력 주입 효과', Element_001: "<img src='emoticon_x'></img>스킬 피해 +0.37%<BR><img src='emoticon_x'></img><BR>끝<img src='y'></img>" } } });
    expect(text(raw).blocks).toEqual([['마력 주입 효과', '◆ 스킬 피해 +0.37%', '끝']]);
  });
  it('JSON이 아니면 글 그대로, 비어 있으면 빈 설명으로 읽는다', () => {
    expect(text('그냥 글<BR>둘째 줄').blocks).toEqual([['', '그냥 글', '둘째 줄']]);
    expect([parseTooltip(null), parseTooltip(''), parseTooltip('null')]).toEqual(Array(3).fill({ head: [], blocks: [] }));
  });
});
