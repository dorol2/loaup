import { describe, expect, it } from 'vitest';
import { ENGRAVING_BASE, GEM_GAIN } from './data';
import { effects } from './effects';
import { lineValue } from './infusion';
import { guessStat, infusionRatio, marginal, refineRatio } from './power';
import { st } from './sample';
import { characterOf, withCharacter } from './state';

/** 2026-12-30 시뮬레이터에서 옵션을 하나씩 바꿔 읽은 예상 전투력 */
describe('시뮬레이터와 비교', () => {
  const make = (cp: number, atk: number, slots: number[][]) => {
    const c = { ...characterOf(st), cp, bad: [], gem: [...Array(9).fill(10), 9, 9], s: slots };
    const e = { ...st.e, atk, stat: guessStat(atk) };
    return { c, e, predict: (s: number[][]) => cp * infusionRatio(e, { ...c, s }, c) };
  };
  const acc = [5, 0, 4, 1, 5];
  const high = make(12004.22, 957771, [[5, 0, 20, 20, 9], [8, 0, 4, 8, 6], acc, acc, acc, acc, acc, [5, 0, 20, 4, 2]]);
  const ring = [3, 0, 3, 1, 5];
  const ear = [1, 0, 8, 7, 6];
  const low = make(7604.2, 713266, [[1, 0, 5, 4, 15], [2, 0, 2, 1, 0], ring, ear, ear, ring, ring, [1, 0, 5, 20, 3]]);
  const necklace = (s: number[][], id: number) => s.map((x, i) => (i === 2 ? [...x.slice(0, 4), id] : x));
  const phase = (s: number[][], p: number) => s.map((x) => [p, ...x.slice(1)]);
  const top = (s: number[][]) => s.map((x) => [x[0], x[1], ...x.slice(2).map((id) => Math.floor(id / 5) * 5 + 4)]);

  it.each([[6, 12009.22], [7, 12014.22], [8, 12051.21], [9, 12072.2], [4, 12100.19], [14, 12034.29], [19, 12016.47], [20, 11992.22]])(
    '전투력 12,004의 목걸이 셋째 줄을 %i번 옵션으로', (id, expected) => expect(Math.abs(high.predict(necklace(high.c.s, id)) - expected)).toBeLessThan(1));
  it.each([[9, 7641.88], [4, 7656.95], [10, 7601.31], [14, 7622.52], [19, 7611.31]])(
    '전투력 7,604의 목걸이 셋째 줄을 %i번 옵션으로', (id, expected) => expect(Math.abs(low.predict(necklace(low.c.s, id)) - expected)).toBeLessThan(1));
  it('전체를 한꺼번에 바꿔도 0.2% 안에서 맞는다', () => {
    const s = high.c.s;
    const pairs = [
      [high.predict(phase(s, 1)), 10802.11], [high.predict(phase(s, 11)), 13329.62], [high.predict(top(phase(s, 11))), 15011.83],
      [low.predict(phase(necklace(low.c.s, 4), 11)), 9119.13],
    ];
    for (const [ours, expected] of pairs) expect(Math.abs(ours / expected - 1)).toBeLessThan(0.002);
  });
  it('추천에 쓰는 한 줄 값도 같은 식에서 나온다', () => {
    const now = { ...withCharacter(st, high.c), e: high.e };
    const gain = (lineValue(marginal(now), 'a', 4, 5) - lineValue(marginal(now), 'a', 5, 5)) / 100;
    expect(12004.22 * (1 + gain)).toBeCloseTo(12100, -1);
  });
  // 슬레이어(전투력 6,214.63)는 마력 주입 식과 재련 증가량을 만들 때 쓰지 않은 캐릭터다
  it('다른 직업도 전체 변경의 증가분이 2% 안에서 맞는다', () => {
    const x = make(6214.63, 564489, [[2, 0, 1, 20, 1], [10, 0, 4, 8, 2], ear, ear, ear, ear, ear, [1, 0, 18, 7, 2]]);
    const grade = (s: number[][], g: number) => s.map((l) => [l[0], l[1], ...l.slice(2).map((id) => (id === 20 ? 20 : Math.floor(id / 5) * 5 + g))]);
    for (const [s, expected] of [[phase(x.c.s, 11), 7024.09], [grade(x.c.s, 4), 6893.7], [grade(x.c.s, 0), 5726.06], [grade(phase(x.c.s, 11), 4), 8446.42]] as const)
      expect(Math.abs((x.predict(s) - 6214.63) / (expected - 6214.63) - 1)).toBeLessThan(0.02);
  });
  // 바드(전투력 6,007.57)의 목걸이를 11위상으로 올리고 셋째 줄을 바꾼 값. 식을 만들 때 쓰지 않은 캐릭터다
  it('서포터도 같은 식으로 맞는다', () => {
    const x = make(6007.57, 570116, [[1, 0, 20, 9, 7], [7, 0, 4, 2, 0], acc, ear, ear, ring, ring, [3, 0, 3, 10, 15]]);
    x.c.sup = true;
    for (const [id, expected] of [[5, 6075.97], [6, 6079.61], [7, 6083.77], [8, 6113.39], [9, 6130.54], [0, 6084.81], [2, 6096.76], [4, 6152.89], [14, 6111.31], [19, 6090.85], [20, 6065.57]])
      expect(Math.abs(x.predict(x.c.s.map((s, i) => (i === 2 ? [11, 0, 4, 1, id] : s))) - expected)).toBeLessThan(4);
    const shown = effects(x.c, []).rows;
    expect(shown.find((r) => r.name === '스킬 위력 지원')!.total).toBeCloseTo(2.41, 2);
    expect(shown.find((r) => r.name === '스킬 피해 지원')!.total).toBeCloseTo(1.16, 2);
  });
  const tea = { cp: 12004.22, ref: [25, 25, 21, 21, 21, 21, 21, 21] };
  const green = { cp: 7604.2, ref: [20, 23, 19, 19, 19, 19, 19, 9] };
  const taro = { cp: 6214.63, ref: [16, 20, 15, 15, 15, 15, 15, 5] };
  it.each([
    [tea, 0, 0, 10648.67], [tea, 0, 10, 11036.77], [tea, 0, 11, 11079.78], [tea, 1, 15, 11261.43], [tea, 0, 20, 11574.64], [tea, 0, 24, 11913.14],
    [tea, 2, 0, 11669.26], [tea, 7, 0, 11669.26], [tea, 2, 6, 11743.13], [tea, 2, 15, 11874.18], [tea, 2, 16, 11893.41], [tea, 2, 19, 11955.65], [tea, 2, 22, 12032.05], [tea, 4, 25, 12120.6],
    [green, 0, 21, 7660.39], [green, 2, 20, 7619.3],
    [taro, 0, 17, 6253.4], [taro, 0, 25, 6647.52], [taro, 0, 0, 5789.11], [taro, 7, 6, 6222.96], [taro, 7, 25, 6461.99],
  ])('재련 증가분이 5%% 안에서 맞는다 (%o, 부위 %i를 %i단계로)', ({ cp, ref }, part, to, expected) => {
    const ours = cp * refineRatio(ref.map((lv, i) => (i === part ? to : lv)), ref) - cp;
    expect(Math.abs(ours / (expected - cp) - 1)).toBeLessThan(0.05);
  });
  it('보석과 각인의 증가가 맞는다', () => {
    for (const [lv, from, to] of [[7, 5176.1, 5521.78], [8, 5521.78, 5893.16], [9, 5893.16, 6287.03], [10, 6287.03, 6708.3], [11, 6708.3, 6990.45], [9, 11394.22, 12141.57], [10, 12141.57, 12940.83], [11, 12940.83, 13474.67]])
      expect(Math.abs((1 + GEM_GAIN[lv] / 100) ** 11 / (to / from) - 1)).toBeLessThan(0.0015);
    // [지금 단계 합, 바뀐 단계, 지금 전투력, 바뀐 전투력]
    for (const [n, d, from, to] of [[11, -1, 6214.63, 6176.81], [11, -4, 6214.63, 6063.36], [11, -6, 6214.63, 5987.73], [4, 1, 6214.63, 6254.13], [4, 7, 6214.63, 6491.13], [4, -1, 12004.22, 11928.91]])
      expect(Math.abs(d / (ENGRAVING_BASE + n) / (to / from - 1) - 1)).toBeLessThan(0.02);
  });
});
