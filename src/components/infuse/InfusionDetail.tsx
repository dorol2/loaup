import { useMemo } from 'react';
import { marginal } from '../../lib/power';
import { CORES_PER_INFUSE, SLOTS } from '../../lib/data';
import { gold, toPoints } from '../../lib/format';
import { boundEnv, infuseCost, rankSlots } from '../../lib/infusion';
import type { AppState } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section } from '../fields';

export function InfusionDetail({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const [rank, bound] = useMemo(() => {
    const e = marginal(st);
    return [rankSlots(e, st.s, st.h.bad), rankSlots(boundEnv(e), st.s, st.h.bad)];
  }, [st]);
  const top = rank[0];
  const free = bound[0];
  const perPoint = (rate: number) => gold(1 / toPoints(st.h.cp, rate));
  return (
    <Section title="마력 주입 자세히">
      <table id="percost">
        <thead><tr><th>주입 1회</th><th>전부 살 때</th><th>귀속 재료</th></tr></thead>
        <tbody>
          {([['a', '장신구'], ['b', '보구']] as const).map(([kind, name]) => (
            <tr key={kind}><td>{name} 마력핵 {CORES_PER_INFUSE}개</td><td>{gold(infuseCost(st.e, kind))}</td><td>{gold(infuseCost(boundEnv(st.e), kind))}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="note">귀속 재료는 팔 수 없어 0골드로 치고, 주입할 때 내는 골드만 셉니다. 귀속 재료가 떨어진 뒤부터는 전부 살 때의 비용이 듭니다.</p>
      <p id="mwhy">
        {!top
          ? '마력 주입 정보를 읽지 못했습니다. 내 캐릭터 탭의 직접 고치기로 넣어 주세요.'
          : top.phase < 11
            ? `${top.name}부터. ${top.phase}위상에서 다음 위상까지 평균 ${Math.round(top.tries)}번, 약 ${gold(top.tries * top.cost)} 골드. 전투력 1점당 ${perPoint(top.rate)} 골드로 가장 쌉니다.`
            : `${top.name}부터. 위상은 끝났고 옵션 개선만 남았습니다. 전투력 1점당 ${perPoint(top.rate)} 골드입니다.`}
      </p>
      {free && (
        <p id="mbound">귀속 재료로 하면 {free.slot === top.slot ? '똑같이 ' : ''}{free.name}부터입니다. 전투력 1점당 {perPoint(free.rate)} 골드입니다.</p>
      )}
      <div id="mrank">
        <div className="rank head"><span /><span /><span>전부 살 때</span><span>귀속 재료</span></div>
        {rank.map((x) => (
          <div className="rank" key={x.slot}>
            <b>{x.name}</b>
            <span className="track">
              <i style={{ width: `${(x.phaseRate / top.rate) * 100}%` }} />
              <i style={{ width: `${(x.optionRate / top.rate) * 100}%` }} />
            </span>
            <span>{perPoint(x.rate)}</span>
            <span>{perPoint(bound.find((y) => y.slot === x.slot)!.rate)}</span>
          </div>
        ))}
      </div>
      <p className="note key"><i />위상 상승분<i />옵션 개선분 · 다음 주입 1회 기준, 전투력 1점당 골드. 막대와 순서는 전부 살 때 기준입니다.</p>
      <h3>위상 경험치</h3>
      <p className="note">API가 주지 않는 값입니다. 넣으면 다음 위상까지 드는 비용이 더 정확해집니다.</p>
      <div className="grid" id="slots">
        {input.s.map((s, i) => (
          <label key={i}>
            {SLOTS[i][0]} ({s[0]}위상)
            <NumberField
              id={`s${i}-1`} max={18999} value={s[1]}
              onCommit={(v) => update((p) => ({ ...p, s: p.s.map((x, j) => (j === i ? [x[0], v, ...x.slice(2)] : x)) }))}
            />
          </label>
        ))}
      </div>
    </Section>
  );
}
