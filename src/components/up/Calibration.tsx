import { useMemo, useState } from 'react';
import { points } from '../../lib/format';
import { GAIN_KINDS, calibrate, candidates } from '../../lib/recommend';
import type { AppState, GainKind } from '../../lib/types';
import type { Update } from '../../useApp';
import { Section, Select } from '../fields';

/** 게임에서 본 전투력 증가로 추정치를 맞춘다 */
export function Calibration({ st, update }: { st: AppState; update: Update }) {
  const list = useMemo(() => candidates({ ...st, h: { ...st.h, hide: [], est: 1 } }).filter((x) => x.gainKind && x.gain > 0 && x.apply), [st]);
  const [id, setId] = useState('');
  const x = list.find((c) => c.id === id) ?? list[0];
  const done = Object.entries(st.h.cal) as [GainKind, number][];
  return (
    <Section
      title="실제 전투력으로 맞추기"
      note="스펙업을 하나 한 뒤 게임에서 오른 전투력을 넣으면, 같은 종류의 후보를 모두 그 비율로 다시 계산합니다. 추정치를 내 캐릭터에 맞추는 가장 확실한 방법입니다."
    >
      {x && (
        <form
          id="calform" className="grid"
          onSubmit={(e) => {
            e.preventDefault();
            const v = Number(new FormData(e.currentTarget).get('v'));
            update((s) => calibrate(s, x, v));
            e.currentTarget.reset();
          }}
        >
          <label>한 스펙업<Select id="cal-x" value={x.id} options={list.map((c) => [c.id, c.name] as const)} onPick={setId} /></label>
          <label>게임에서 오른 전투력 (예상 +{points(st.h.cp, x.gain)})<input id="cal-v" name="v" type="number" min="0.01" step="any" inputMode="decimal" required /></label>
          <div className="btns end"><button>맞추기</button></div>
        </form>
      )}
      {done.length > 0 && (
        <ul className="cal" id="cal">
          {done.map(([k, v]) => (
            <li key={k}>
              {GAIN_KINDS[k]}: 추정치의 <b>{v.toFixed(2)}배</b>
              <button type="button" onClick={() => update((s) => { const { [k]: _, ...cal } = s.h.cal; return { ...s, h: { ...s.h, cal } }; })}>지우기</button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
