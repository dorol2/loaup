import { useMemo, useState } from 'react';
import { REWARD_POWER } from '../lib/data';
import { gold, nf } from '../lib/format';
import { routeTo } from '../lib/recommend';
import type { AppState } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, TagMark } from './fields';

const FIRST = 12;

/** 목표 전투력까지 가장 싼 순서 */
export function RoutePlan({ st, update }: { st: AppState; update: Update }) {
  const [open, setOpen] = useState(false);
  const cp = st.h.cp;
  const next = REWARD_POWER.find((x) => x > cp);
  const target = st.target && st.target > cp ? st.target : (next ?? Math.ceil(cp / 500 + 1) * 500);
  const route = useMemo(() => routeTo(st, target), [st, target]);
  const set = (v: number) => update((s) => ({ ...s, target: v }));
  const rows = open ? route.rows : route.rows.slice(0, FIRST);
  return (
    <Section
      tint title="목표 전투력까지의 순서"
      note="매번 1점당 골드가 가장 싼 것을 고른 순서입니다. 위에서 숨긴 방식과 값이 빈 후보는 빼고 계산합니다. 주문서는 슬롯을 통째로 바꾸므로, 나중에 덮어쓸 주입이나 주문서는 순서에서 뺍니다."
    >
      <div className="grid narrow">
        <label>목표 전투력<NumberField id="target" on="blur" value={target} onCommit={(v) => v > cp && set(v)} /></label>
      </div>
      <p className="note cuts">레이드 보상 단계별 전투력</p>
      <div className="btns" id="cuts">
        {REWARD_POWER.map((x, i) => x > cp && (
          <button key={x} type="button" aria-pressed={x === target} onClick={() => set(x)}>{i + 2}단계 {nf.format(x)}</button>
        ))}
        <button type="button" onClick={() => set(Math.round(target) + 500)}>+500</button>
      </div>
      <p id="routesum">
        {!route.rows.length
          ? '계산할 수 있는 후보가 없습니다. 숨긴 방식을 켜거나 후보의 비용을 넣어 주세요.'
          : route.reached
            ? <>전투력 {nf.format(Math.round(target))}까지 평균 <b>{gold(route.cost)}</b> 골드</>
            : <>넣어 둔 후보로는 전투력 {nf.format(Math.round(route.cp))}까지만 갑니다. 여기까지 평균 <b>{gold(route.cost)}</b> 골드</>}
      </p>
      {rows.length > 0 && (
        <table>
          <thead><tr><th>순서</th><th>비용</th><th>누적</th><th>전투력</th></tr></thead>
          <tbody id="route">
            {rows.map((x, i) => (
              <tr key={i}>
                <td>{i + 1}. {x.name}{x.count > 1 && x.name.startsWith('보석') && ` × ${x.count}`} <TagMark tag={x.tag} /></td>
                <td>{gold(x.cost)}</td><td>{gold(x.total)}</td><td>{nf.format(Math.round(x.cp))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {route.rows.length > FIRST && (
        <div className="btns"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : `${route.rows.length - FIRST}개 더 보기`}</button></div>
      )}
    </Section>
  );
}
