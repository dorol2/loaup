import { describe, expect, it } from 'vitest';
import { guessStat } from './power';
import { st } from './sample';
import { characterOf, isEdited, memoOf, resetCharacter, withCharacter, withMemo } from './state';

describe('직접 고치기와 캐릭터별 저장', () => {
  it('고친 뒤 원래대로 되돌린다', () => {
    const edited = withCharacter(st, { ...characterOf(st), ref: [25, 25, 25, 25, 25, 25, 25, 25] });
    expect(isEdited(edited)).toBe(true);
    expect(isEdited(resetCharacter(edited))).toBe(false);
  });
  it('캐릭터를 오가도 직접 넣은 값이 섞이지 않는다', () => {
    const a = { ...st, e: { ...st.e, stat: 123 }, h: { ...st.h, my: [{ k: '연마', n: '무기', p: 1, c: 1 }] }, s: st.s.map((s) => [s[0], 777, ...s.slice(2)]) };
    const memo = memoOf(a);
    const b = withMemo(a, null);
    expect([b.h.my.length, b.e.stat]).toEqual([0, guessStat(a.e.atk)]);
    const back = withMemo({ ...b, s: st.s }, memo);
    expect([back.h.my.length, back.e.stat, back.s[0][1]]).toEqual([1, 123, 777]);
  });
  it('귀속 재료는 캐릭터마다 따로 남는다', () => {
    const a = { ...st, mat: { ...st.mat, own: [1, 2, 3, 4, 5, 6, 7], plenty: [6] } };
    const other = withMemo(a, null);
    expect([other.mat.own, other.mat.plenty]).toEqual([[0, 0, 0, 0, 0, 0, 0], []]);
    expect(withMemo(other, memoOf(a)).mat).toEqual(a.mat);
  });
});
