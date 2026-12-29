export const nf = new Intl.NumberFormat('ko-KR');

export const gold = (n: number) =>
  !isFinite(n)
    ? '–'
    : n >= 1e8
      ? (n / 1e8).toFixed(1) + '억'
      : n >= 1e4
        ? (n / 1e4).toFixed(n < 1e5 ? 1 : 0).replace(/\.0$/, '') + '만'
        : nf.format(Math.round(n));

/** 전투력 %를 캐릭터 전투력 기준 점수로 바꾼다 */
export const toPoints = (cp: number, percent: number) => (cp * percent) / 100;
/** 점수 표시. 작은 값도 구분되도록 소수 둘째 자리까지 */
export const points = (cp: number, percent: number) => nf.format(+toPoints(cp, percent).toFixed(2));
export const times = (n: number) => (n < 10 ? n.toFixed(1) + '번' : gold(n) + '번');
export const clock = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
