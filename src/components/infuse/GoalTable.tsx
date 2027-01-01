import { useMemo } from 'react';
import { marginal } from '../../lib/power';
import { gold, times } from '../../lib/format';
import { goalTable } from '../../lib/infusion';
import type { AppState, SlotKind } from '../../lib/types';
import type { Update } from '../../useApp';
import { Section, Select } from '../fields';

export function GoalTable({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const rows = useMemo(() => goalTable(marginal(st), st.gtype, +st.gmod), [st]);
  const used = rows.map((x) => x.used);
  return (
    <Section
      tint title="목표 옵션까지 몇 번"
      note="스킬 위력·스킬 피해만 유효 옵션으로 셉니다. 변성은 매번 남은 3회를 가장 유리하게 쓰는 경우입니다."
    >
      <div className="grid">
        <label>슬롯 종류<Select id="gtype" value={input.gtype} options={[['a', '장신구'], ['b', '보구']]} onPick={(v) => update((s) => ({ ...s, gtype: v as SlotKind }))} /></label>
        <label>변성<Select id="gmod" value={input.gmod} options={[['0', '안 씀'], ['3', '3회까지 사용']]} onPick={(gmod) => update((s) => ({ ...s, gmod }))} /></label>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>목표</th><th>평균 (마력핵)</th><th>운 나쁜 10%</th><th>전부 살 때</th><th>귀속 재료</th></tr></thead>
          <tbody id="goal">
            {rows.map((x) => (
              <tr key={x.name}><td className="name">{x.name}</td><td><b>{times(x.mean)}</b><br /><small>{gold(x.cores)}개</small></td><td>{times(x.unlucky)}</td><td>{gold(x.cost)}</td><td>{gold(x.bound)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note" id="gnote">
        {+st.gmod
          ? `주입 1회당 제어기를 평균 ${Math.min(...used).toFixed(1)}~${Math.max(...used).toFixed(1)}개 씁니다. 제어기 가치가 0이면 전부 살 때의 비용에도 빠져 있습니다.`
          : '운 나쁜 10%는 이 횟수를 돌려도 목표를 못 본다는 뜻입니다.'}
      </p>
    </Section>
  );
}
