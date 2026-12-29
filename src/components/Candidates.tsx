import { useMemo, useState } from 'react';
import { gold } from '../lib/format';
import { candidates, isReady, type Candidate } from '../lib/recommend';
import type { AppState } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, Select } from './fields';

const KINDS = ['아크 그리드', '연마', '보석', '각인', '재련'].map((x) => [x, x] as const);

export function Candidates({ st, update }: { st: AppState; update: Update }) {
  const rows = useMemo(() => candidates(st), [st]);
  const setOverride = (x: Candidate, field: 'g' | 'c', v: number) =>
    update((s) => ({ ...s, h: { ...s.h, ov: { ...s.h.ov, [x.id]: { ...s.h.ov[x.id], [field]: v } } } }));
  const freeSlot = st.h.eng.filter((x) => x[0] && x[2] < 7).sort((a, b) => a[2] - b[2])[0];

  return (
    <Section
      title="전체 후보"
      note="전투력 증가와 비용은 고칠 수 있고, 고친 값이 우선합니다. 게임의 아이템 비교 툴팁에 나오는 전투력 변화를 넣으면 가장 정확합니다. 값이 빈 항목은 순위에 들어가지 않습니다."
    >
      <label className="check">
        <input
          type="checkbox" id="est" checked={!!st.h.est}
          onChange={(e) => { const est = +e.target.checked; update((s) => ({ ...s, h: { ...s.h, est } })); }}
        />
        추정치로 계산한 항목도 보기
      </label>
      <table className="candidates">
        <thead><tr><th>할 일</th><th>전투력 증가 %</th><th>비용 (골드)</th><th>1%당 골드</th></tr></thead>
        <tbody id="all">
          {rows.map((x) => (
            <tr key={x.id}>
              <td><b>{x.name}</b><br /><span className="note">{x.kind} · {isReady(x) ? x.source : '입력 필요'} · {x.tip}</span></td>
              <td data-l="전투력 %">
                {x.custom != null ? x.gain.toFixed(2) : (
                  <NumberField on="blur" aria-label={`${x.name} 전투력 증가 %`} id={`og-${x.id}`} value={x.gain ? +x.gain.toFixed(3) : null} onCommit={(v) => setOverride(x, 'g', v)} />
                )}
              </td>
              <td data-l="골드">
                {x.custom != null ? gold(x.cost) : (
                  <NumberField on="blur" aria-label={`${x.name} 비용`} id={`oc-${x.id}`} value={x.cost ? Math.round(x.cost) : null} onCommit={(v) => setOverride(x, 'c', v)} />
                )}
              </td>
              <td data-l="1%당">
                {isReady(x) ? <b>{gold(x.cost / x.gain)}</b> : '–'}
                {x.custom != null && (
                  <><br /><button type="button" onClick={() => update((s) => ({ ...s, h: { ...s.h, my: s.h.my.filter((_, i) => i !== x.custom) } }))}>삭제</button></>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CustomForm update={update} />
      <h3>골드 없이 할 일</h3>
      <p id="free">
        {freeSlot
          ? `각인 슬롯은 각인 비법서와 실링만 듭니다. 단계가 가장 낮은 ${freeSlot[0]} 슬롯(${freeSlot[2]}→${freeSlot[2] + 1}단계)부터 올리세요. 원한 기준 한 단계에 피해 +0.75%p입니다.`
          : '올릴 각인 슬롯이 없습니다.'}
      </p>
    </Section>
  );
}

function CustomForm({ update }: { update: Update }) {
  const [kind, setKind] = useState('아크 그리드');
  return (
    <>
      <h3>후보 직접 추가</h3>
      <p className="note">살지 고민하는 젬, 연마할 장비, 보석을 넣어 비교하세요.</p>
      <form
        id="myform" className="grid"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const item = { k: kind, n: String(f.get('n')).trim(), p: Number(f.get('p')), c: Number(f.get('c')) };
          if (!item.n || !(item.p > 0) || !(item.c > 0)) return;
          update((s) => ({ ...s, h: { ...s.h, my: [...s.h.my, item] } }));
          e.currentTarget.reset();
        }}
      >
        <label>종류<Select value={kind} options={KINDS} onPick={setKind} /></label>
        <label>이름<input id="my-n" name="n" maxLength={30} required /></label>
        <label>전투력 증가 (점수)<input id="my-p" name="p" type="number" min="0" step="any" inputMode="decimal" required /></label>
        <label>비용 (골드)<input id="my-c" name="c" type="number" min="1" inputMode="numeric" required /></label>
        <div className="btns end"><button>추가</button></div>
      </form>
    </>
  );
}
