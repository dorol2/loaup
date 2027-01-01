import { useMemo, useState } from 'react';
import { GRADE_NAMES, SLOTS, optionName } from '../../lib/data';
import { gold, points, times, toPoints } from '../../lib/format';
import { SCROLL_SLOTS, bestScroll, directCost, scrollOffers } from '../../lib/recommend';
import type { AppState } from '../../lib/types';
import { Section, Select } from '../fields';

const lineName = (id: number, sup?: boolean) => (id >= 20 ? '방어력' : `${optionName(Math.floor(id / 5), sup)} ${GRADE_NAMES[id % 5]}`);

export function ScrollCompare({ st }: { st: AppState }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = useMemo(
    () => bestScroll(SCROLL_SLOTS.filter((i) => !st.h.bad.includes(i)).flatMap((i) => scrollOffers(st, i))),
    [st],
  );
  const slot = picked ?? top?.slot ?? SCROLL_SLOTS[0];
  const unread = st.h.bad.includes(slot);
  const rows = useMemo(() => (unread ? [] : scrollOffers(st, slot).map((x) => ({ ...x, direct: x.gain > 1e-6 ? directCost(st, x) : null }))), [st, slot, unread]);
  const best = bestScroll(rows);
  const direct = rows.find((x) => x.grade === best?.grade)?.direct;
  const name = SLOTS[slot][0];
  const cp = st.h.cp;
  return (
    <Section
      title="주문서 살까, 직접 돌릴까"
      note="주문서를 쓰면 그 슬롯의 옵션과 위상이 주문서 값으로 바뀌고 쌓인 위상 경험치도 사라집니다. 되돌릴 수 없습니다. 위상이 내려가는 등급은 추천에서 뺍니다. 거래소에서 사는 목걸이, 귀걸이, 반지 주문서만 비교합니다."
    >
      <div className="grid" id="scroll">
        <label>슬롯<Select id="c-slot" value={slot} options={SCROLL_SLOTS.map((i) => [i, SLOTS[i][0]] as const)} onPick={(v) => setPicked(+v)} /></label>
      </div>
      <p id="verdict" aria-live="polite">
        {unread ? '이 슬롯은 아직 못 읽었습니다' : !best ? rows.some((x) => x.gain > 1e-6 && x.drop) ? '살 만한 주문서가 없습니다' : '지금보다 좋은 주문서가 없습니다' : direct && direct.cost < best.cost ? '직접 주입이 쌉니다' : `${rows.some((x) => x.rate < best.rate) ? '위상이 안 내려가는 것 중 ' : ''}${best.grade}등급 주문서가 1점당 가장 쌉니다`}
      </p>
      <p id="vwhy">
        {unread
          ? '내 캐릭터 탭의 직접 고치기로 현재 위상과 옵션을 넣으면 비교합니다.'
          : best && direct
            ? `${name}에 ${best.grade}등급을 쓰면 전투력 +${points(cp, best.gain)}, ${gold(best.cost)} 골드입니다. 직접 돌려서 그만큼 올리려면 평균 ${times(direct.tries)}, ${gold(direct.cost)} 골드가 듭니다. 귀속 재료로 하면 ${gold(direct.bound)} 골드입니다.`
            : rows.some((x) => x.gain > 1e-6 && !x.cost && !x.drop) ? '더 좋은 등급은 있지만 시세가 없어 비교하지 못했습니다.'
              : rows.some((x) => x.gain > 1e-6) ? '당장 전투력이 오르는 등급은 위상이 내려갑니다. 그동안 올린 위상을 다시 올려야 해서 추천하지 않습니다.'
                : `${name}의 지금 옵션과 위상이 모든 등급보다 낫습니다.`}
      </p>
      {rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>주문서</th><th>전투력</th><th>가격</th><th>1점당</th><th>직접 주입 (귀속 재료)</th></tr></thead>
            <tbody id="scrolls">
              {rows.map((x) => (
                <tr key={x.grade}>
                  <td className="name"><b>{x.grade}등급</b> {x.phase}위상{x.drop > 0 && <small> ({x.drop}단계 내려감)</small>}<br /><small>{x.lines.map((id) => lineName(id, st.h.sup)).join(', ')}</small></td>
                  <td>{x.gain > 0 ? '+' : ''}{points(cp, x.gain)}</td>
                  <td>{x.cost ? gold(x.cost) : '시세 없음'}</td>
                  <td>{isFinite(x.rate) ? (x.grade === best?.grade ? <b>{gold(x.cost / toPoints(cp, x.gain))}</b> : gold(x.cost / toPoints(cp, x.gain))) : '–'}</td>
                  <td>{x.direct ? <>{gold(x.direct.cost)}<br /><small>귀속 {gold(x.direct.bound)}</small></> : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="note">
        직접 주입은 주문서만큼 전투력이 오를 때까지의 평균 비용입니다. 더 좋은 옵션만 저장하고, 도중에 오르는 위상도 셉니다.{st.e.mod ? ' 변성을 3회까지 쓰는 경우입니다.' : ' 변성을 안 쓰는 경우라, 쓰면 1~3등급은 이보다 훨씬 쌉니다(내 캐릭터 탭의 변성 사용).'} 귀속은 귀속 마력핵이 모자라지 않을 때 드는 골드입니다. 주문서 가격은 거래소 가격만이고, 살 때 드는 페온은 넣지 않았습니다.
      </p>
    </Section>
  );
}
