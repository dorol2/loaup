import { useMemo } from 'react';
import { marginal } from '../../lib/power';
import { CORES_PER_INFUSE, INFUSE_GOLD, SLOTS } from '../../lib/data';
import { gold, nf, points } from '../../lib/format';
import { boundEnv, planBudget } from '../../lib/infusion';
import type { AppState } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section } from '../fields';

export function BudgetPlan({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const plans = useMemo(() => {
    const e = marginal(st);
    return [e, boundEnv(e)].map((x) => planBudget(x, st.s, st.h.bad, st.budget));
  }, [st]);
  const names = SLOTS.map(([name]) => name).filter((name) => plans.some((p) => p.rows.some((x) => x.name === name)));
  // 귀속 재료일 때는 비용이 곧 주입 골드라 횟수와 마력핵 개수를 되짚을 수 있다
  const cores = (['a', 'b'] as const).map((kind) =>
    plans[1].rows.reduce((n, x) => n + (SLOTS.find(([name]) => name === x.name)![1] === kind ? (x.cost / INFUSE_GOLD[kind]) * CORES_PER_INFUSE : 0), 0));
  return (
    <Section
      title="예산으로 어디까지 올릴까"
      note="전투력 1점당 골드가 가장 싼 위상부터 차례로 올린 결과입니다. 평균 비용 기준이고, 올리는 도중 더 좋은 옵션이 나올 가능성은 넣지 않았습니다. 귀속 재료 칸은 마력핵이 모자라지 않을 때 같은 골드로 올릴 수 있는 위상입니다."
    >
      <div className="grid">
        <label>
          예산 (골드)
          <NumberField id="budget" step={100000} value={input.budget} onCommit={(budget) => update((s) => ({ ...s, budget }))} />
        </label>
      </div>
      <table>
        <thead><tr><th>슬롯</th><th>전부 살 때</th><th>귀속 재료</th></tr></thead>
        <tbody id="road">
          {names.map((name) => (
            <tr key={name}>
              <td>{name}</td>
              {plans.map((p, k) => {
                const x = p.rows.find((r) => r.name === name);
                return <td key={k}>{x ? <>{x.from} → <b>{x.to}</b><br /><small>{gold(x.cost)}, +{points(st.h.cp, x.gain)}</small></> : '–'}</td>;
              })}
            </tr>
          ))}
          {names.length ? (
            <tr>
              <td><b>합계</b></td>
              {plans.map((p, k) => <td key={k}><b>+{points(st.h.cp, p.gain)}</b><br /><small>{gold(p.spent)}</small></td>)}
            </tr>
          ) : (
            <tr><td colSpan={3}>이 예산으로는 평균적으로 한 단계도 올리기 어렵습니다.</td></tr>
          )}
        </tbody>
      </table>
      {plans[1].rows.length > 0 && (
        <p className="note" id="needcores">귀속 재료 칸대로 올리려면 장신구 마력핵 평균 {nf.format(Math.round(cores[0]))}개, 보구 마력핵 평균 {nf.format(Math.round(cores[1]))}개가 필요합니다.</p>
      )}
    </Section>
  );
}
