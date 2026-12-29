export const nf = new Intl.NumberFormat('ko-KR');

export const gold = (n: number) =>
  !isFinite(n)
    ? '–'
    : n >= 1e8
      ? (n / 1e8).toFixed(1) + '억'
      : n >= 1e4
        ? (n / 1e4).toFixed(n < 1e5 ? 1 : 0).replace(/\.0$/, '') + '만'
        : nf.format(Math.round(n));

export const percent = (n: number) => n.toFixed(2) + '%';
export const times = (n: number) => (n < 10 ? n.toFixed(1) + '번' : gold(n) + '번');
export const clock = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
