import { useEffect, useMemo, useState } from 'react';
import { fetchTracked } from '../lib/api';
import { REWARD_POWER } from '../lib/data';
import { gold, nf } from '../lib/format';
import { CORE, OWN_NAMES, isPlenty, setOwn, togglePlenty } from '../lib/refine';
import { reach, spend } from '../lib/spend';
import type { AppState, Materials } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, TagMark } from './fields';

const QUICK = [200000, 500000, 1000000, 3000000, 5000000, 10000000];
const ORDER = [CORE.a, CORE.b, 0, 1, 2, 3, 4]; // 자주 쓰는 마력핵부터

/** 거래소의 물건 그림. 저장소에 두지 않고 공식 서버의 그림을 그대로 불러온다. 없거나 못 불러오면 빈칸만 둔다 */
function ItemIcon({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="icon">{src && !failed && <img src={src} alt="" width={32} height={32} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}</span>;
}

/** 가진 귀속 재료. 평소에는 한 줄로 접어 둔다 */
function Owned({ mat, icons, update }: { mat: Materials; icons: Map<string, string | undefined>; update: Update }) {
  const [open, setOpen] = useState(false);
  const has = ORDER.filter((k) => isPlenty(mat, k) || mat.own[k] > 0);
  const change = (f: (m: Materials) => Materials) => update((s) => ({ ...s, mat: f(s.mat) }));
  return (
    <div className="owned">
      <button type="button" id="own" aria-expanded={open} aria-controls="ownlist" onClick={() => setOpen(!open)}>
        <span>
          <b>귀속 재료</b>
          {has.length
            ? <span className="has">{has.map((k) => <span key={k}><ItemIcon src={icons.get(OWN_NAMES[k])} /><span className={icons.get(OWN_NAMES[k]) ? 'sr' : undefined}>{OWN_NAMES[k]} </span>{isPlenty(mat, k) ? '넉넉' : nf.format(mat.own[k])}</span>)}</span>
            : <small>없음. 재료를 전부 사는 값으로 계산합니다.</small>}
        </span>
        <i aria-hidden="true">{open ? '접기' : '고치기'}</i>
      </button>
      {open && (
        <div id="ownlist">
          {ORDER.map((k) => (
            <div key={k}>
              <label htmlFor={`own-${k}`}><ItemIcon src={icons.get(OWN_NAMES[k])} />{OWN_NAMES[k]}</label>
              <NumberField id={`own-${k}`} on="blur" step={1} value={isPlenty(mat, k) ? null : mat.own[k] || null} placeholder={isPlenty(mat, k) ? '넉넉' : '0'} onCommit={(v) => change((m) => setOwn(m, k, v))} />
              <button type="button" aria-label={`${OWN_NAMES[k]} 넉넉함`} aria-pressed={isPlenty(mat, k)} onClick={() => change((m) => togglePlenty(m, k))}>넉넉</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** 쓸 골드나 목표 전투력에 맞춘 가장 좋은 조합 */
export function SpendPlan({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const cp = st.h.cp;
  const goal = (s: AppState) => (s.target && s.target > s.h.cp ? s.target : REWARD_POWER.find((x) => x > s.h.cp) ?? Math.ceil(s.h.cp / 500 + 1) * 500);
  const power = st.seek === 'power';
  const target = goal(st);
  const r = useMemo(() => (power ? reach(st, target) : spend(st, st.budget)), [st, power, target]);
  const set = (part: Partial<AppState>) => update((s) => ({ ...s, ...part }));
  const [icons, setIcons] = useState(new Map<string, string | undefined>());
  useEffect(() => {
    let alive = true;
    void fetchTracked().then((list) => alive && setIcons(new Map(list.map((x) => [x.name, x.icon]))));
    return () => { alive = false; };
  }, []);
  const asPower = input.seek === 'power';
  return (
    <Section
      tint title="뭘 하면 좋을까"
      note="슬롯마다 하나만 고르므로 주입한 뒤 주문서로 덮거나 주문서를 두 번 사는 일이 없습니다. 아래 전체 후보에서 숨긴 것과 값이 빈 것은 빼고 고릅니다."
    >
      <div className="card" id="spendcard" aria-busy={st !== input}>
        <div className="seg" role="group" aria-label="찾는 방법">
          <button type="button" aria-pressed={!asPower} onClick={() => set({ seek: 'gold' })}>쓸 골드로</button>
          <button type="button" aria-pressed={asPower} onClick={() => set({ seek: 'power' })}>목표 전투력으로</button>
        </div>
        <div className="ask">
          {asPower
            ? <label>목표 전투력<NumberField id="target" key="power" on="blur" value={goal(input)} onCommit={(v) => v > input.h.cp && set({ target: v })} /></label>
            : <label>쓸 골드<NumberField id="spend" key="gold" on="blur" value={input.budget} onCommit={(budget) => set({ budget })} /></label>}
          <div className="btns" id="quick">
            {asPower
              ? REWARD_POWER.map((x, i) => x > cp && <button key={x} type="button" aria-pressed={x === goal(input)} aria-label={`레이드 보상 ${i + 2}단계 ${nf.format(x)}`} onClick={() => set({ target: x })}>{nf.format(x)}</button>)
              : QUICK.map((x) => <button key={x} type="button" aria-pressed={x === input.budget} onClick={() => set({ budget: x })}>{gold(x)}</button>)}
          </div>
          {asPower && <p className="note">버튼은 레이드 보상 단계별 전투력입니다.</p>}
        </div>
        <Owned mat={input.mat} icons={icons} update={update} />
        {r.rows.length ? (
          <>
            <div className="tiles" id="spendsum" aria-live="polite">
              <div className="main"><span>실제로 쓸 골드 (평균)</span><b>{gold(r.cost)}</b></div>
              {r.saved > 0 && <div><span>귀속 재료로 아낀 골드</span><b>{gold(r.saved)}</b></div>}
              <div><span>전투력</span><b>{nf.format(Math.round(r.cp))}</b><small>지금 {nf.format(Math.round(cp))}, +{nf.format(+(r.cp - cp).toFixed(1))}</small></div>
            </div>
            {!r.reached && <p id="spendmiss">넣어 둔 후보로는 목표 {nf.format(target)}까지 못 갑니다. 갈 수 있는 데까지의 조합입니다.</p>}
            <table>
              <thead><tr><th>할 일</th><th>전투력</th><th>비용</th></tr></thead>
              <tbody id="spendrows">
                {r.rows.map((x) => (
                  <tr key={x.name}>
                    <td>{x.name} <TagMark tag={x.tag} />{x.detail && <><br /><small>{x.detail}</small></>}</td>
                    <td>+{nf.format(+x.points.toFixed(1))}</td>
                    <td>{gold(x.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.buy.length > 0 && (
              <div id="buy">
                <h3>거래소에서 살 것</h3>
                <ul>{r.buy.map((x) => <li key={x.name}><ItemIcon src={icons.get(x.name)} /><span>{x.name}</span> <b>{nf.format(x.count)}개</b></li>)}</ul>
              </div>
            )}
            {r.infusedOnly.length > 0 && (
              <p id="spendskip"><b>{r.infusedOnly.join(', ')}</b> 주입은 나중에 주문서를 쓰면 헛돈이 됩니다. 골드를 더 모아 주문서를 살 생각이면 건너뛰세요.</p>
            )}
            <p className="note">
              {r.worst > r.cost * 1.01 && `운이 가장 나빠 모두 천장까지 가면 ${gold(r.worst)} 골드까지 듭니다. `}1점당 골드가 싼 것부터 적었습니다. 보석과 연마에 쓸 장비는 살 것 목록에 넣지 않았습니다.
            </p>
          </>
        ) : (
          <p id="spendsum" aria-live="polite">{power ? '할 수 있는 스펙업이 없습니다. 숨긴 방식을 켜거나 후보의 비용을 넣어 주세요.' : '이 골드로 할 수 있는 스펙업이 없습니다. 골드를 늘리거나 숨긴 방식을 켜 주세요.'}</p>
        )}
      </div>
    </Section>
  );
}
