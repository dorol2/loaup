import { expect, it } from 'vitest';
import { amountOf, goldPerPercent, gradeFor, rank, stageFor, weekOf, worthOf, type Setting } from './compass';
import { st } from './sample';
import type { AppState } from './types';

const set: Setting = { stage: 6, grade: { armor: '전설', accessory: '유물' }, prices: {} };
const one = (kind: string, special = false) => ({ kind, special });

it('보상은 수요일 06시에 바뀐다', () => {
  const at = (s: string) => weekOf(Date.parse(s + '+09:00'));
  expect(at('2027-01-06T05:59')).toBe(at('2026-12-30T06:00'));
  expect(at('2027-01-06T06:00')).toBe(at('2026-12-30T06:00') + 1);
});

it('단계별 수량', () => {
  expect(amountOf('장신구 마력핵', 6, true).count).toBe(84); // 2027-01-02 홍차향 캡처의 x84
  expect(amountOf('귀속 골드', 5, false).count).toBe(31500);
  expect(amountOf('아크 그리드 젬', 4, true)).toEqual({ count: 3, type: '영웅 선택' });
  expect(amountOf('카드 팩', 7, false)).toEqual({ count: 2, type: '전설' });
  expect(amountOf('반지', 1, true).count).toBe(2);
  for (const kind of ['아크 그리드 젬', '카드 팩', '실링']) for (let s = 1; s <= 9; s++) for (const x of [false, true]) expect(amountOf(kind, s, x).count).toBeGreaterThan(0);
});

it('전투력으로 단계를, 평균 레벨로 등급을 짐작한다', () => {
  expect([0, 1100, 7499, 7500, 99999].map(stageFor)).toEqual([1, 2, 5, 6, 9]);
  expect(gradeFor(st.h.gear, false)).toBe('전설');
  expect(gradeFor(st.h.gear.map((g) => g && { g: '유물', lv: 1780 }), true)).toBe('유물');
  expect(gradeFor([], true)).toBe('희귀');
});

it('같은 등급 장비는 연마 재료로 쓰고 비용을 뺀다', () => {
  const x = worthOf(st, set, one('하의', true));
  expect(x.detail).toContain('하의 연마 2→3단계, 하의 연마 3→4단계');
  expect(x.points).toBeGreaterThan(worthOf(st, set, one('하의')).points);
  expect(x.gold).toBeCloseTo((x.points / st.h.cp) * 100 * goldPerPercent(st)! - 1500);
});

it('레벨이 같은 윗등급은 하나로 바꾸고 남은 하나로 연마한다', () => {
  const wear = (g: string, lv: number): AppState => ({ ...st, h: { ...st.h, gear: st.h.gear.map((x) => x && { g, lv }) } });
  expect(worthOf(wear('전설', 1775), set, one('성물', true)).detail).toContain('성물 교체 (전설 → 유물), 성물 연마 0→1단계');
  expect(worthOf(wear('전설', 1775), set, one('성물')).points).toBeCloseTo(0);
  // 유물 4단계는 하나만, 고대는 하나도 못 쓴다
  expect(worthOf(wear('유물', 1795), set, one('성물', true)).detail).toMatch(/^성물 연마 4→5단계 \(/);
  expect(worthOf(wear('고대', 1800), set, one('인장', true)).gold).toBe(0);
});

it('어차피 살 싼 스펙업은 전투력 값의 기준으로 삼지 않는다', () => {
  expect(goldPerPercent(st)!).toBeGreaterThan(goldPerPercent({ ...st, budget: 1 })!);
  expect(worthOf(st, set, one('무기')).gold!).toBeGreaterThan(0);
});

it('더 좋은 등급은 바꿔 끼고, 낮은 등급은 쓸 데가 없다', () => {
  expect(worthOf(st, set, one('반지')).detail).toContain('교체 (전설 → 유물)');
  expect(worthOf(st, { ...set, grade: { ...set.grade, accessory: '영웅' } }, one('반지')).gold).toBe(0);
});

it('둘을 고를 때는 첫 번째를 쓴 뒤로 다시 비교한다', () => {
  const near: AppState = { ...st, h: { ...st.h, gear: st.h.gear.map((g) => g && { ...g, lv: 1770 }) } };
  const list = rank(near, set, [one('하의'), one('하의'), null, one('귀속 골드')], 2);
  expect(list.filter((x) => x.pick)).toHaveLength(2);
  const pants = list.filter((x) => x.title.includes('하의'));
  if (pants.some((x) => x.pick)) expect(pants.at(-1)!.gold).toBe(0); // 5단계가 되면 하나는 남는다
});

it('시세를 모르면 추천하지 않고, 값을 넣으면 함께 비교한다', () => {
  const rewards = [one('아크 그리드 젬'), one('귀속 골드')];
  expect(rank(st, set, rewards, 1).map((x) => [x.title.slice(0, 2), x.pick])).toEqual([['귀속', true], ['아크', false]]);
  expect(rank(st, { ...set, prices: { '아크 그리드 젬 영웅 랜덤': 100000 } }, rewards, 1)[0]).toMatchObject({ gold: 400000, pick: true });
});
