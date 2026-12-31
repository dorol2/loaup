import { nf } from '../lib/format';
import { SOURCES, effects } from '../lib/effects';
import { gearLines, polishEffects } from '../lib/polish';
import { characterOf } from '../lib/state';
import type { AppState, Character } from '../lib/types';
import { Section } from './fields';

/** 장비, 보석, 아크 그리드에 흩어진 효과의 합계 */
export function EffectSummary({ st }: { st: AppState }) {
  const now = characterOf(st);
  // 줄마다 읽었거나 직접 고친 연마 효과가 있으면 그것으로, 아니면 불러온 합계로 계산한다
  const byLine = [now, st.base ?? now].some((c) => c.gear.some((g) => gearLines(g).some((x) => x != null && x >= 0)));
  const lines = (c: Character) => (byLine ? [...st.h.fx.filter((x) => x.src !== '연마' || /생명력|마나|무력화/.test(x.name)), ...polishEffects(c.gear, c.sup)] : st.h.fx);
  const { rows, skipped } = effects(now, lines(now));
  const before = new Map(effects(st.base ?? now, lines(st.base ?? now)).rows.map((x) => [x.name + x.pct, x.total]));
  const show = (n: number, pct: boolean) => nf.format(+n.toFixed(2)) + (pct ? '%' : '');
  const missing = [
    !byLine && !st.h.fx.some((x) => x.src === '연마') && '연마 효과(고대·에스더 장비에만 있음)',
    !st.h.fx.some((x) => x.src === '아크 그리드') && '아크 그리드',
    now.bad.length > 0 && '못 읽은 마력 주입 슬롯',
    skipped > 0 && `기본 공격력이 확인되지 않은 보석 ${skipped}개`,
  ].filter(Boolean);
  return (
    <Section title="효과 합계" note="마력 주입과 보석은 직접 고치거나 추천에서 적용한 상태로 계산합니다. 각인, 아크 패시브, 전투 특성의 효과는 들어 있지 않습니다.">
      <div className="scroll">
        <table>
          <thead><tr><th>효과</th><th>합계</th>{SOURCES.map((x) => <th key={x}>{x}</th>)}</tr></thead>
          <tbody id="effects">
            {rows.map((x) => {
              const diff = x.total - (before.get(x.name + x.pct) ?? 0);
              return (
                <tr key={x.name + x.pct}>
                  <td className="name">{x.name}{x.pct && rows.some((y) => y.name === x.name && !y.pct) && ' (%)'}</td>
                  <td><b>+{show(x.total, x.pct)}</b>{Math.abs(diff) > 0.004 && <><br /><span className="note">{diff > 0 ? '+' : '-'}{show(Math.abs(diff), x.pct)} 변화</span></>}</td>
                  {SOURCES.map((s) => <td key={s}>{x.by[s] ? show(x.by[s], x.pct) : '–'}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {missing.length > 0 && <p className="note" id="fxmissing">합계에서 빠진 것: {missing.join(', ')}</p>}
    </Section>
  );
}
