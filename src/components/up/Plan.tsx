import { gold, nf } from '../../lib/format';
import { keepPlan, undoLast } from '../../lib/recommend';
import { resetCharacter } from '../../lib/state';
import type { AppState } from '../../lib/types';
import type { Update } from '../../useApp';
import { Section, TagMark } from '../fields';

/** 적용한 스펙업 목록과 되돌리기 */
export function Plan({ st, update }: { st: AppState; update: Update }) {
  const plan = st.h.plan;
  if (!plan.length) return null;
  const cost = plan.reduce((s, x) => s + x.cost, 0);
  const gain = plan.reduce((s, x) => s + x.points, 0);
  const fmt = (n: number) => nf.format(+n.toFixed(1));
  return (
    <Section title="적용한 스펙업" note="평균 비용으로 성공했다고 가정한 상태입니다. 마력 주입의 옵션도 평균 결과로 바꿔 두었습니다.">
      <p id="plansum">
        <b>{plan.length}개</b> 적용, 예상 비용 <b>{gold(cost)}</b> 골드, 전투력 <b>+{fmt(gain)}</b>
      </p>
      <ol className="plan" id="plan">
        {plan.map((x, i) => (
          <li key={i}>
            <span>{x.name} <TagMark tag={x.tag} /></span>
            <span>+{fmt(x.points)}</span>
            <span>{gold(x.cost)}</span>
          </li>
        ))}
      </ol>
      <div className="btns">
        <button type="button" id="undo" onClick={() => update(undoLast)}>마지막 것 되돌리기</button>
        <button type="button" id="undoall" onClick={() => update(resetCharacter)}>모두 되돌리기</button>
        <button type="button" id="keep" onClick={() => update(keepPlan)}>이 상태를 기준으로 삼기</button>
      </div>
    </Section>
  );
}
