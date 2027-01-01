import { REFINE_PARTS } from '../../lib/data';
import { MATERIALS, isPlenty, setOwn } from '../../lib/refine';
import type { AppState } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section } from '../fields';

const replace = (list: number[], i: number, v: number) => list.map((x, j) => (j === i ? v : x));

/** 재련 비용에 쓰는 재료 시세, 보유 수량, 장인의 기운 */
export function RefineSettings({ state, update }: { state: AppState; update: Update }) {
  const { mat, h } = state;
  return (
    <Section tint title="재련 재료" note="가진 수량만큼은 비용에서 뺍니다. 귀속 재료도 넣으세요. 추천 탭의 귀속 재료와 같은 값입니다. 가격은 API로 불러오면 거래소 최저가로 채워집니다.">
      <table className="mats" id="mats">
        <thead><tr><th>재료</th><th>개당 가격</th><th>가진 수량</th></tr></thead>
        <tbody>
          {MATERIALS.map((name, i) => (
            <tr key={name}>
              <td>{name}</td>
              <td><NumberField id={`mp-${i}`} aria-label={`${name} 가격`} value={+mat.price[i].toFixed(2)} onCommit={(v) => update((s) => ({ ...s, mat: { ...s.mat, price: replace(s.mat.price, i, v) } }))} /></td>
              <td><NumberField id={`mo-${i}`} aria-label={`${name} 보유 수량`} step={1} value={isPlenty(mat, i) ? null : mat.own[i]} placeholder={isPlenty(mat, i) ? '넉넉' : undefined} onCommit={(v) => update((s) => ({ ...s, mat: setOwn(s.mat, i, v) }))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>장인의 기운 (%)</h3>
      <div className="cells" id="art">
        {REFINE_PARTS.map((name, i) => (
          <div className="cell" key={name}>
            <label>{name}
              <NumberField id={`art-${i}`} max={100} value={h.art[i]} onCommit={(v) => update((s) => ({ ...s, h: { ...s.h, art: replace(s.h.art, i, Math.min(100, v)) } }))} />
            </label>
          </div>
        ))}
      </div>
    </Section>
  );
}
