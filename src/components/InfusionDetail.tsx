import { useMemo } from 'react';
import { marginal } from '../lib/power';
import { SLOTS } from '../lib/data';
import { gold, toPoints } from '../lib/format';
import { rankSlots } from '../lib/infusion';
import type { AppState } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section } from './fields';

export function InfusionDetail({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const rank = useMemo(() => rankSlots(marginal(st), st.s, st.h.bad), [st]);
  const top = rank[0];
  const perPoint = (rate: number) => gold(1 / toPoints(st.h.cp, rate));
  return (
    <Section title="마력 주입 자세히">
      <p id="mwhy">
        {!top
          ? '마력 주입 정보를 읽지 못했습니다. 내 캐릭터 탭의 직접 고치기로 넣어 주세요.'
          : top.phase < 11
            ? `${top.name}부터. ${top.phase}위상에서 다음 위상까지 평균 ${Math.round(top.tries)}번, 약 ${gold(top.tries * top.cost)} 골드. 전투력 1점당 ${perPoint(top.rate)} 골드로 가장 쌉니다.`
            : `${top.name}부터. 위상은 끝났고 옵션 개선만 남았습니다. 전투력 1점당 ${perPoint(top.rate)} 골드입니다.`}
      </p>
      <div id="mrank">
        {rank.map((x) => (
          <div className="rank" key={x.slot}>
            <b>{x.name}</b>
            <span className="track">
              <i style={{ width: `${(x.phaseRate / top.rate) * 100}%` }} />
              <i style={{ width: `${(x.optionRate / top.rate) * 100}%` }} />
            </span>
            <span>{perPoint(x.rate)}</span>
          </div>
        ))}
      </div>
      <p className="note key"><i />위상 상승분<i />옵션 개선분 · 다음 주입 1회 기준, 전투력 1점당 골드</p>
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
