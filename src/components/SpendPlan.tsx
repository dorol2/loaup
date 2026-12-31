import { useMemo } from 'react';
import { gold, nf } from '../lib/format';
import { spend } from '../lib/spend';
import type { AppState } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, TagMark } from './fields';

const QUICK = [200000, 500000, 1000000, 3000000, 5000000, 10000000];

/** 쓸 골드 안에서 전투력이 가장 많이 오르는 조합 */
export function SpendPlan({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const r = useMemo(() => spend(st, st.budget), [st]);
  const set = (budget: number) => update((s) => ({ ...s, budget }));
  const gain = r.cp - st.h.cp;
  return (
    <Section
      tint title="이 골드로 뭘 하면 좋을까"
      note="쓸 골드 안에서 전투력이 가장 많이 오르는 조합입니다. 슬롯마다 하나만 고르므로 주입한 뒤 주문서로 덮거나 주문서를 두 번 사는 일이 없습니다. 아래 전체 후보에서 숨긴 것과 값이 빈 것은 빼고 고릅니다."
    >
      <div className="grid narrow">
        <label>쓸 골드<NumberField id="spend" on="blur" value={input.budget} onCommit={set} /></label>
      </div>
      <div className="btns" id="spendquick">
        {QUICK.map((x) => <button key={x} type="button" aria-pressed={x === input.budget} onClick={() => set(x)}>{gold(x)}</button>)}
      </div>
      <p id="spendsum" aria-live="polite">
        {r.rows.length
          ? <>전투력 {nf.format(Math.round(st.h.cp))} → <b>{nf.format(Math.round(r.cp))}</b> (+{nf.format(+gain.toFixed(1))}), 평균 <b>{gold(r.cost)}</b> 골드</>
          : '이 골드로 할 수 있는 스펙업이 없습니다. 골드를 늘리거나 숨긴 방식을 켜 주세요.'}
      </p>
      {r.rows.length > 0 && (
        <table>
          <thead><tr><th>할 일</th><th>전투력</th><th>비용</th></tr></thead>
          <tbody id="spendrows">
            {r.rows.map((x) => (
              <tr key={x.name}>
                <td>{x.name} <TagMark tag={x.tag} />{x.detail && <><br /><small>{x.detail}</small></>}</td>
                <td>+{nf.format(+x.points.toFixed(1))}</td>
                <td>{gold(x.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.infusedOnly.length > 0 && (
        <p id="spendskip"><b>{r.infusedOnly.join(', ')}</b> 주입은 나중에 주문서를 쓰면 헛돈이 됩니다. 골드를 더 모아 주문서를 살 생각이면 건너뛰세요.</p>
      )}
      {r.rows.length > 0 && <p className="note">평균 비용이라 운에 따라 더 들거나 덜 듭니다. 1점당 골드가 싼 것부터 적었습니다.</p>}
    </Section>
  );
}
