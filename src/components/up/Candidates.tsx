import { Fragment, useMemo, useState } from 'react';
import { gold, nf, points, toPoints } from '../../lib/format';
import { TAGS, applyById, grouped, isReady, type Candidate } from '../../lib/recommend';
import type { AppState, Tag } from '../../lib/types';
import type { Update } from '../../useApp';
import { TAG_LABEL, NumberField, Section, Select, TagMark } from '../fields';

const KINDS = ['아크 그리드', '연마', '보석', '각인', '재련'].map((x) => [x, x] as const);

const TAG_HELP: Record<Tag, string> = {
  확정: '사면 오름', 천장: '운이 나빠도 최대 횟수가 있음', 확률: '횟수 제한 없음', 드롭: '획득 운',
};

export function Candidates({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const groups = useMemo(() => grouped(st), [st]);
  const cp = st.h.cp;
  const [editing, setEditing] = useState(false);
  const changed = Object.keys(st.h.ov).length;
  const reset = (id?: string) => update((s) => ({ ...s, h: { ...s.h, ov: id ? Object.fromEntries(Object.entries(s.h.ov).filter(([k]) => k !== id)) : {} } }));
  const setOverride = (x: Candidate, field: 'g' | 'c', v: number) =>
    update((s) => ({ ...s, h: { ...s.h, ov: { ...s.h.ov, [x.id]: { ...s.h.ov[x.id], [field]: v } } } }));
  const freeSlot = st.h.eng.filter((x) => x[0] && x[2] < 7).sort((a, b) => a[2] - b[2])[0];

  return (
    <Section
      title="전체 후보"
      note="전투력 증가는 지금 전투력을 기준으로 오르는 점수입니다. 값이 빈 항목은 숫자를 넣기 전까지 순위에 들어가지 않습니다. 주입과 주문서를 둘 다 할 수 있는 슬롯은 한데 묶고, 더 싼 쪽을 기준으로 줄을 세웁니다. 적용을 누르면 그 단계를 올린 상태로 다시 계산합니다."
    >
      <div className="filters" id="tags" role="group" aria-label="보여 줄 방식">
        {TAGS.map((t) => (
          <label className="check" key={t}>
            <input
              type="checkbox" checked={!input.h.hide.includes(t)}
              onChange={() => update((s) => ({ ...s, h: { ...s.h, hide: s.h.hide.includes(t) ? s.h.hide.filter((x) => x !== t) : [...s.h.hide, t] } }))}
            />
            <span>{TAG_LABEL[t]} <small>{TAG_HELP[t]}</small></span>
          </label>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox" id="est" checked={!!input.h.est}
          onChange={(e) => { const est = +e.target.checked; update((s) => ({ ...s, h: { ...s.h, est } })); }}
        />
        추정치로 계산한 항목도 보기
      </label>
      <label className="check">
        <input
          type="checkbox" id="usepolish" checked={!input.h.nopol}
          onChange={(e) => { const nopol = !e.target.checked; update((s) => ({ ...s, h: { ...s.h, nopol } })); }}
        />
        <span>연마도 추천에 넣기 <small>같은 부위, 같은 등급의 장비가 있어야 할 수 있음</small></span>
      </label>
      <div className="btns" id="fix">
        <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? '고치기 끝내기' : '값 직접 고치기'}</button>
        {changed > 0 && <button type="button" onClick={() => reset()}>고친 값 모두 되돌리기</button>}
      </div>
      {editing && <p className="note">게임의 아이템 비교 툴팁에 나오는 전투력 변화나 실제로 쓸 골드를 넣으세요. 고친 값은 시세가 바뀌어도 그대로 쓰니, 다시 계산하려면 되돌리세요.</p>}
      <table className="candidates">
        <thead><tr><th>할 일</th><th>전투력 증가</th><th>평균 비용 (골드)</th><th>1점당 골드</th><th><span className="sr">적용</span></th></tr></thead>
        <tbody id="all">
          {groups.map((group) => {
            const [low, high] = [group[0], group.at(-1)!];
            // 주입으로 조금 올릴지 주문서로 크게 올릴지, 아니면 주문서가 싸고 더 오르는지
            const label = (x: Candidate) => low === high ? ''
              : low.gain >= high.gain ? (x === low ? '더 싸고 더 오름' : '')
                : low.kind === '마력 주입' ? (x === low ? '조금만' : '크게') : '';
            return (
              <Fragment key={group[0].id}>
                {group.length > 1 && (
                  <tr className="slot"><td colSpan={5}><b>{group[0].name.replace(/ \d+→.*|에 \d등급.*/, '')} 마력 주입</b> <span className="note">주문서를 쓸 거면 주입보다 먼저 쓰세요. 주입한 뒤에 쓰면 주입한 골드가 헛돈이 됩니다.</span></td></tr>
                )}
                {group.map((x) => (
                    <tr key={x.id} className={group.length > 1 ? 'either' : undefined}>
                      <td>{label(x) && <span className="pick">{label(x)}</span>}<b>{x.name}</b> <TagMark tag={x.tag} /><br /><span className="note">{x.kind} · {isReady(x) ? x.source : '입력 필요'} · {x.tip}</span>
                        {st.h.ov[x.id] && <><br /><button type="button" className="undo" aria-label={`${x.name} 고친 값 되돌리기`} onClick={() => reset(x.id)}>고친 값 되돌리기</button></>}
                      </td>
                      <td data-l="전투력">
                        {x.custom != null || (isReady(x) && !editing) ? <span className={st.h.ov[x.id]?.g ? 'fixed' : undefined}>+{points(cp, x.gain)}</span> : (
                          <NumberField on="blur" aria-label={`${x.name} 전투력 증가`} id={`og-${x.id}`} value={x.gain ? +toPoints(cp, x.gain).toFixed(2) : null} onCommit={(v) => setOverride(x, 'g', (v / cp) * 100)} />
                        )}
                      </td>
                      <td data-l="골드">
                        {x.custom != null || (isReady(x) && !editing) ? <span className={st.h.ov[x.id]?.c ? 'fixed' : undefined}>{nf.format(Math.round(x.cost))}</span> : (
                          <NumberField on="blur" aria-label={`${x.name} 비용`} id={`oc-${x.id}`} value={x.cost ? Math.round(x.cost) : null} onCommit={(v) => setOverride(x, 'c', v)} />
                        )}
                      </td>
                      <td data-l="1점당">
                        {isReady(x) ? <><b>{gold(x.cost / toPoints(cp, x.gain))}</b><br /><span className="note">10만 골드당 +{(1e5 / (x.cost / toPoints(cp, x.gain))).toFixed(1)}</span></> : '–'}
                        {x.custom != null && (
                          <><br /><button type="button" onClick={() => update((s) => ({ ...s, h: { ...s.h, my: s.h.my.filter((_, i) => i !== x.custom) } }))}>삭제</button></>
                        )}
                      </td>
                      <td className="act">
                        {x.apply && isReady(x) && <button type="button" aria-label={`${x.name} 적용`} onClick={() => update((s) => applyById(s, x.id))}>적용</button>}
                      </td>
                    </tr>
                ))}
              </Fragment>
            );
          })}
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
  const [tag, setTag] = useState<Tag>('확정');
  return (
    <>
      <h3>후보 직접 추가</h3>
      <p className="note">살지 고민하는 젬, 연마할 장비, 보석을 넣어 비교하세요.</p>
      <form
        id="myform" className="grid"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const item = { k: kind, n: String(f.get('n')).trim(), p: Number(f.get('p')), c: Number(f.get('c')), t: tag };
          if (!item.n || !(item.p > 0) || !(item.c > 0)) return;
          update((s) => ({ ...s, h: { ...s.h, my: [...s.h.my, item] } }));
          e.currentTarget.reset();
        }}
      >
        <label>종류<Select value={kind} options={KINDS} onPick={setKind} /></label>
        <label>방식<Select value={tag} options={TAGS.map((t) => [t, TAG_LABEL[t]] as const)} onPick={(v) => setTag(v as Tag)} /></label>
        <label>이름<input id="my-n" name="n" maxLength={30} required /></label>
        <label>전투력 증가<input id="my-p" name="p" type="number" min="0" step="any" inputMode="decimal" required /></label>
        <label>비용 (골드)<input id="my-c" name="c" type="number" min="1" inputMode="numeric" required /></label>
        <div className="btns end"><button>추가</button></div>
      </form>
    </>
  );
}
