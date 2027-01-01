import { useEffect, useState } from 'react';
import { fetchHistory, type PriceHistory as History } from '../../lib/api/market';
import { nf } from '../../lib/format';
import { dayPoints, dayRows, kstDay, kstHour, kstTime, timeRows, versusWeek } from '../../lib/history';
import { PriceChart } from './PriceChart';

const price = (n: number | null) => (n == null ? '–' : nf.format(+n.toFixed(1)));
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const dayText = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${WEEKDAY[new Date(d).getUTCDay()]})`;

function Change({ v }: { v: number | null }) {
  if (v == null) return <>–</>;
  const n = +v.toFixed(1);
  return <span className={n > 0 ? 'up' : n < 0 ? 'down' : undefined}>{n > 0 ? '+' : n < 0 ? '−' : ''}{Math.abs(n)}%</span>;
}

/** 저장해 둔 시세를 그래프와 표로 보여 준다 */
export function PriceHistory({ name, now }: { name: string; now: number }) {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [by, setBy] = useState<'slot' | 'day' | 'hour' | 'all'>('day');
  useEffect(() => {
    let alive = true;
    fetchHistory(name).then((h) => alive && setData(h), (e: unknown) => alive && setError(e instanceof Error ? e.message : '기록을 읽지 못했습니다.'));
    return () => { alive = false; };
  }, [name]);
  if (!data) return <p className="note" role="status">{error || '시세 기록을 불러오는 중…'}</p>;
  if (!data.days.length && !data.hours.length) return <p className="note" role="status">아직 모인 기록이 없습니다.</p>;
  const month = kstDay(Date.now() / 1000 - 30 * 86400);
  const long = data.days.some((x) => x.d < month); // 30일보다 오래된 기록이 있을 때만 전체를 따로 둔다
  const week = versusWeek(now, data);
  const slots = data.slots ?? [];
  const timed = by === 'slot' ? slots : by === 'hour' ? data.hours : null;
  const timeText = (t: number) => `${dayText(kstDay(t))} ${by === 'slot' ? kstTime(t) : `${kstHour(t)}시`}`;
  const diff = week == null ? 0 : Math.round(week);
  return (
    <div className="history">
      <div className="btns">
        {data.slots && <button type="button" aria-pressed={by === 'slot'} onClick={() => setBy('slot')}>10분별 (24시간)</button>}
        <button type="button" aria-pressed={by === 'hour'} onClick={() => setBy('hour')}>시간별 (7일)</button>
        <button type="button" aria-pressed={by === 'day'} onClick={() => setBy('day')}>날짜별 (30일)</button>
        {long && <button type="button" aria-pressed={by === 'all'} onClick={() => setBy('all')}>전체</button>}
        {week != null && <span>지금 최저가는 최근 7일 평균 거래가{diff === 0 ? '와 비슷합니다' : <>보다 <b>{Math.abs(diff)}% {diff > 0 ? '비쌉니다' : '쌉니다'}</b></>}</span>}
      </div>
      {timed
        ? <PriceChart points={timed} maxGap={by === 'slot' ? 3600 : 3 * 3600} title={by === 'slot' ? '10분별 최저가' : '시간별 최저가'} label={timeText} />
        : <PriceChart points={dayPoints(data, by === 'day' ? 30 : undefined)} maxGap={86400} title="날짜별 평균 거래가" label={(t) => dayText(kstDay(t))} />}
      <div className="rows" tabIndex={0} role="region" aria-label={`${name} 시세 기록`}>
        <table>
          {!timed ? (
            <>
              <thead><tr><th>날짜</th><th>평균 거래가</th><th>전날보다</th><th>최저가 범위</th></tr></thead>
              <tbody>
                {dayRows(data).filter((x) => by === 'all' || x.day >= month).map((x) => (
                  <tr key={x.day}>
                    <td>{dayText(x.day)}</td>
                    <td>{x.avg == null && x.day === kstDay(Date.now() / 1000) ? <span className="note">내일 나옴</span> : <b>{price(x.avg)}</b>}</td>
                    <td><Change v={x.change} /></td>
                    <td>{x.low === x.high ? price(x.low) : `${price(x.low)} ~ ${price(x.high)}`}</td>
                  </tr>
                ))}
              </tbody>
            </>
          ) : (
            <>
              <thead><tr><th>시각</th><th>최저가</th><th>앞 기록보다</th></tr></thead>
              <tbody>
                {timeRows(timed).map((x) => (
                  <tr key={x.t}><td>{timeText(x.t)}</td><td><b>{price(x.price)}</b></td><td><Change v={x.change} /></td></tr>
                ))}
              </tbody>
            </>
          )}
        </table>
      </div>
    </div>
  );
}
