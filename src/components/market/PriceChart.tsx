import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { nf } from '../../lib/format';
import { dayTicks, hourTicks, kstDay, kstHour, kstTime, priceTicks, segments, type Point } from '../../lib/history';

const H = 220;
const TOP = 14;
const BOTTOM = 26;
const shortDay = (t: number) => { const d = kstDay(t); return `${+d.slice(5, 7)}/${+d.slice(8)}`; };

/** 시세 꺾은선. 같은 내용이 바로 아래 표에도 있다 */
export function PriceChart({ points, maxGap, title, label }: { points: Point[]; maxGap: number; title: string; label: (t: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const see = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    see.observe(box.current!);
    return () => see.disconnect();
  }, []);
  // 기간을 바꾸면 가리키던 점을 지운다
  useEffect(() => setAt(null), [points.length, maxGap]);
  if (points.length < 2) return <div ref={box}><p className="note">기록이 2개 이상 모이면 그래프가 나옵니다.</p></div>;

  const values = points.map((x) => x.p);
  const ticks = priceTicks(values);
  const text = (n: number) => nf.format(+n.toFixed(1));
  const left = Math.max(...ticks.map((n) => text(n).length)) * 7.4 + 10;
  const right = 14;
  const [t0, t1] = [points[0].t, points[points.length - 1].t];
  const short = t1 - t0 <= 2 * 86400 && maxGap < 86400;
  const [lo, hi] = [ticks[0], ticks[ticks.length - 1]];
  const x = (t: number) => left + ((t - t0) / (t1 - t0)) * (width - left - right);
  const y = (p: number) => TOP + (1 - (p - lo) / (hi - lo)) * (H - TOP - BOTTOM);
  const end = points[points.length - 1];
  const pick = at == null ? null : points[at];

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setAt(points.reduce((best, q, i) => (Math.abs(x(q.t) - px) < Math.abs(x(points[best].t) - px) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) {
      e.preventDefault();
      setAt(Math.min(points.length - 1, Math.max(0, (at ?? points.length - (step < 0 ? 0 : 1)) + step)));
    } else if (e.key === 'Escape') setAt(null);
  };
  return (
    <figure className="chart">
      <figcaption>{title} <span className="note">최저 {text(Math.min(...values))} · 최고 {text(Math.max(...values))}</span></figcaption>
      <div ref={box} className="plot">
        {width > 0 && (
          <svg width={width} height={H} role="img" tabIndex={0} aria-label={`${title} 그래프. ${label(t0)} ${text(points[0].p)}골드에서 ${label(t1)} ${text(end.p)}골드. 좌우 화살표로 값을 볼 수 있습니다.`}
            onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
            {ticks.map((n) => (
              <g key={n}><line className="grid" x1={left} x2={width - right} y1={y(n)} y2={y(n)} /><text x={left - 8} y={y(n) + 4} textAnchor="end">{text(n)}</text></g>
            ))}
            {(short ? hourTicks : dayTicks)(t0, t1, Math.max(2, Math.floor((width - left) / 64))).map((t) => (
              <text key={t} x={Math.max(left, Math.min(x(t), width - 16))} y={H - 6} textAnchor="middle">{!short || kstHour(t) === 0 && t1 - t0 > 6 * 3600 ? shortDay(t) : kstTime(t)}</text>
            ))}
            {pick && <line className="cross" x1={x(pick.t)} x2={x(pick.t)} y1={TOP} y2={H - BOTTOM} />}
            {segments(points, maxGap).map((s) => (s.length > 1
              ? <polyline key={s[0].t} className="line" points={s.map((q) => `${x(q.t)},${y(q.p)}`).join(' ')} />
              : <circle key={s[0].t} className="dot" cx={x(s[0].t)} cy={y(s[0].p)} r={3} />))}
            <circle className="dot ring" cx={x((pick ?? end).t)} cy={y((pick ?? end).p)} r={5} />
          </svg>
        )}
        {pick && (
          <div className="tip" aria-live="polite" style={x(pick.t) > width / 2 ? { right: width - x(pick.t) + 12 } : { left: x(pick.t) + 12 }}>
            <b>{text(pick.p)}</b><span>{label(pick.t)}</span>
          </div>
        )}
      </div>
    </figure>
  );
}
