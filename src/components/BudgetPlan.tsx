import { useMemo } from 'react';
import { marginal } from '../lib/power';
import { gold, points } from '../lib/format';
import { planBudget } from '../lib/infusion';
import type { AppState } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section } from './fields';

export function BudgetPlan({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const plan = useMemo(() => planBudget(marginal(st), st.s, st.h.bad, st.budget), [st]);
  return (
    <Section
      title="예산으로 어디까지 올릴까"
      note="전투력 1점당 골드가 가장 싼 위상부터 차례로 올린 결과입니다. 평균 비용 기준이고, 올리는 도중 더 좋은 옵션이 나올 가능성은 넣지 않았습니다."
    >
      <div className="grid">
        <label>
          예산 (골드)
          <NumberField id="budget" step={100000} value={input.budget} onCommit={(budget) => update((s) => ({ ...s, budget }))} />
        </label>
      </div>
      <table>
        <thead><tr><th>슬롯</th><th>위상</th><th>평균 비용</th><th>전투력 증가</th></tr></thead>
        <tbody id="road">
          {plan.rows.map((x) => (
            <tr key={x.name}><td>{x.name}</td><td>{x.from} → <b>{x.to}</b></td><td>{gold(x.cost)}</td><td>+{points(st.h.cp, x.gain)}</td></tr>
          ))}
          {plan.rows.length ? (
            <tr><td><b>합계</b></td><td /><td><b>{gold(plan.spent)}</b></td><td><b>+{points(st.h.cp, plan.gain)}</b></td></tr>
          ) : (
            <tr><td colSpan={4}>이 예산으로는 평균적으로 한 단계도 올리기 어렵습니다.</td></tr>
          )}
        </tbody>
      </table>
    </Section>
  );
}
