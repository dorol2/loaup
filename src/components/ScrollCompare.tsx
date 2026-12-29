import { useMemo } from 'react';
import { marginal } from '../lib/power';
import { OPTION_CHOICES, PHASES, SLOTS } from '../lib/data';
import { gold, points, times, toPoints } from '../lib/format';
import { compareScroll } from '../lib/infusion';
import type { AppState, Scroll } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, Select } from './fields';

export function ScrollCompare({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const r = useMemo(() => compareScroll(marginal(st), st.s, st.c), [st]);
  const unread = st.h.bad.includes(st.c.slot);
  const c = input.c;
  const set = (p: Partial<Scroll>) => update((s) => ({ ...s, c: { ...s.c, ...p } }));
  return (
    <Section
      title="주문서 살까, 직접 돌릴까"
      note="주문서를 쓰면 그 슬롯의 저장된 옵션과 위상이 주문서 값으로 바뀌고 되돌릴 수 없습니다."
    >
      <div className="grid" id="scroll">
        <label>적용할 슬롯<Select id="c-slot" value={c.slot} options={SLOTS.map((x, i) => [i, x[0]] as const)} onPick={(v) => set({ slot: +v })} /></label>
        <label>주문서 위상<Select id="c-p" value={c.p} options={PHASES.map((p) => [p, `${p}`] as const)} onPick={(v) => set({ p: +v })} /></label>
        {(['l0', 'l1', 'l2'] as const).map((k, i) => (
          <label key={k}>{i + 1}번째 줄<Select id={`c-${k}`} value={c[k]} options={OPTION_CHOICES} onPick={(v) => set({ [k]: +v })} /></label>
        ))}
        <label>주문서 가격<NumberField id="c-price" value={c.price} onCommit={(price) => set({ price })} /></label>
      </div>
      <p id="verdict" aria-live="polite">
        {unread ? '이 슬롯은 아직 못 읽었습니다' : r.gain <= 0 ? '사지 마세요' : r.buy ? '주문서가 쌉니다' : '직접 주입이 쌉니다'}
      </p>
      <p id="vwhy">
        {unread
          ? '내 캐릭터 탭의 직접 고치기로 현재 위상과 옵션을 넣으면 비교합니다.'
          : r.gain <= 0
            ? `지금 ${r.name}보다 전투력이 ${points(st.h.cp, -r.gain)} 낮아집니다.`
            : `주문서는 전투력 +${points(st.h.cp, r.gain)}, 1점당 ${gold(st.c.price / toPoints(st.h.cp, r.gain))} 골드. 직접 돌려 같은 위상과 옵션 이상을 만들려면 평균 최소 ${times(r.tries)}, 약 ${gold(r.cost)} 골드입니다.`}
      </p>
    </Section>
  );
}
