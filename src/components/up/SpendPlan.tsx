import { useEffect, useMemo, useState } from 'react';
import { fetchTracked, type Tracked } from '../../lib/api/market';
import { RAID_CUTS, nextGoal } from '../../lib/data';
import { gold, nf } from '../../lib/format';
import { CORE, OWN_NAMES, isPlenty, setOwn, togglePlenty } from '../../lib/refine';
import { reach, spend } from '../../lib/spend';
import type { AppState, Materials } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section } from '../fields';
import { ItemIcon } from '../ItemIcon';

const QUICK = [200000, 500000, 1000000, 3000000, 5000000, 10000000];
const ORDER = [CORE.a, CORE.b, 0, 1, 2, 3, 4]; // 자주 쓰는 마력핵부터

type Icons = Map<string, Tracked>;
const shown = (x?: Tracked) => ({ src: x?.icon, item: x?.id, name: x?.name });

/** 가진 귀속 재료. 평소에는 한 줄로 접어 둔다 */
function Owned({ mat, icons, update }: { mat: Materials; icons: Icons; update: Update }) {
  const [open, setOpen] = useState(false);
  const has = ORDER.filter((k) => isPlenty(mat, k) || mat.own[k] > 0);
  const change = (f: (m: Materials) => Materials) => update((s) => ({ ...s, mat: f(s.mat) }));
  return (
    <div className="owned">
      <button type="button" id="own" aria-expanded={open} aria-controls="ownlist" onClick={() => setOpen(!open)}>
        <span>
          <b>귀속 재료</b>
          {open ? <small>가진 만큼 비용에서 뺍니다.</small> : has.length
            ? <span className="has">{has.map((k) => <span key={k}><ItemIcon src={icons.get(OWN_NAMES[k])?.icon} /><span className={icons.get(OWN_NAMES[k])?.icon ? 'sr' : undefined}>{OWN_NAMES[k]} </span>{isPlenty(mat, k) ? '넉넉' : nf.format(mat.own[k])}</span>)}</span>
            : <small>없음 (전부 사는 값으로 계산)</small>}
        </span>
        <i aria-hidden="true">{open ? '접기' : '고치기'}</i>
      </button>
      {open && (
        <div id="ownlist">
          {ORDER.map((k) => (
            <div key={k}>
              <div className="mat"><ItemIcon {...shown(icons.get(OWN_NAMES[k]))} /><label htmlFor={`own-${k}`}>{OWN_NAMES[k]}</label></div>
              <NumberField id={`own-${k}`} on="blur" step={1} value={isPlenty(mat, k) ? null : mat.own[k] || null} placeholder={isPlenty(mat, k) ? '넉넉' : '0'} onCommit={(v) => change((m) => setOwn(m, k, v))} />
              <button type="button" aria-label={`${OWN_NAMES[k]} 넉넉함`} aria-pressed={isPlenty(mat, k)} onClick={() => change((m) => togglePlenty(m, k))}>넉넉</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const LEVELS = ['노말', '하드', '마스터', '나이트메어'];
const RAIDS = ['지평의 성당', '세르카', '벨가르딘'];

/** 레이드 입장에 필요한 최소 전투력. 아직 못 넘은 것을 누르면 목표가 된다 */
function RaidCuts({ cp, goal, onPick }: { cp: number; goal: number; onPick: (x: number) => void }) {
  return (
    <table id="cuts">
      <caption>레이드 입장 최소 전투력</caption>
      <thead><tr><td />{LEVELS.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
      <tbody>
        {RAIDS.map((raid) => (
          <tr key={raid}>
            <th scope="row">{raid}</th>
            {LEVELS.map((level) => {
              const x = RAID_CUTS.find(([, name]) => name === `${raid} ${level}`)?.[0];
              return (
                <td key={level}>
                  {!x ? '–' : x <= cp
                    ? <span className="passed">{nf.format(x)}<small>입장 가능</small></span>
                    : <button type="button" aria-label={`${raid} ${level} ${nf.format(x)}`} aria-pressed={x === goal} onClick={() => onPick(x)}>{nf.format(x)}<small>+{nf.format(Math.ceil(x - cp))}</small></button>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 쓸 골드나 목표 전투력에 맞춘 가장 좋은 조합 */
export function SpendPlan({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const cp = st.h.cp;
  const goal = (s: AppState) => (s.target && s.target > s.h.cp ? s.target : nextGoal(s.h.cp));
  const power = st.seek === 'power';
  const target = goal(st);
  const r = useMemo(() => (power ? reach(st, target) : spend(st, st.budget)), [st, power, target]);
  const set = (part: Partial<AppState>) => update((s) => ({ ...s, ...part }));
  const [icons, setIcons] = useState<Icons>(new Map());
  useEffect(() => {
    let alive = true;
    void fetchTracked().then((list) => alive && setIcons(new Map(list.map((x) => [x.name, x]))));
    return () => { alive = false; };
  }, []);
  const asPower = input.seek === 'power';
  const gain = r.cp - cp;
  const left = r.left && (r.left.next
    ? <><b>{gold(r.left.gold)}</b>이 남습니다. 다음은 {r.left.next.name}이고 <b>{gold(r.left.next.cost)}</b>이 필요합니다.</>
    : <><b>{gold(r.left.gold)}</b>이 남습니다. 골드를 더 써도 올릴 수 있는 것이 없습니다.</>);
  const picture = (item: string) => icons.get(item) ?? (/^\d+레벨$/.test(item) ? [...icons].find(([name]) => name.startsWith(item + ' '))?.[1] : undefined);
  return (
    <Section tint quiet title="뭘 하면 좋을까">
      <div id="planner" aria-busy={st !== input}>
        <div className="ask">
          <div className="seg" role="group" aria-label="찾는 방법">
            <button type="button" aria-pressed={!asPower} onClick={() => set({ seek: 'gold' })}>이 골드로 뭘 하면 좋을까</button>
            <button type="button" aria-pressed={asPower} onClick={() => set({ seek: 'power' })}>목표 전투력까지</button>
          </div>
          <div className="line">
          {asPower
            ? <NumberField id="target" key="power" aria-label="목표 전투력" on="blur" value={goal(input)} onCommit={(v) => v > input.h.cp && set({ target: v })} />
            : <NumberField id="spend" key="gold" aria-label="쓸 골드" on="blur" value={input.budget} onCommit={(budget) => set({ budget })} />}
          {!asPower && <div id="quick">
            {QUICK.map((x) => <button key={x} type="button" aria-pressed={x === input.budget} onClick={() => set({ budget: x })}>{gold(x)}</button>)}
          </div>}
          </div>
          {asPower && <RaidCuts cp={cp} goal={goal(input)} onPick={(x) => set({ target: x })} />}
          <Owned mat={input.mat} icons={icons} update={update} />
        </div>
        <div className="answer">
          {r.rows.length ? (
            <>
              <div id="spendsum" aria-live="polite">
                <p className="big"><b>{gold(r.cost)}</b> 골드로 전투력 <b className="gain">+{nf.format(Math.round(gain))}</b></p>
                <p>
                  <span>{nf.format(Math.round(cp))} → {nf.format(Math.round(r.cp))}</span>
                  {r.saved > 0 && <span>귀속 재료로 {gold(r.saved)} 아낌</span>}
                  {r.worst > r.cost * 1.01 && <span>운이 가장 나쁘면 {gold(r.worst)}</span>}
                </p>
              </div>
              {!r.reached && <p id="spendmiss">넣어 둔 후보로는 목표 {nf.format(target)}까지 못 갑니다. 갈 수 있는 데까지의 조합입니다.</p>}
              <ol id="spendrows" aria-label="할 일">
                {r.rows.map((x) => (
                  <li key={x.name}>
                    <ItemIcon {...shown(picture(x.item))} letter={x.name[0]} />
                    <div><b>{x.name}</b>{x.detail && <small>{x.detail}</small>}</div>
                    <span className="gain">+{nf.format(+x.points.toFixed(1))}</span>
                    <span>{gold(x.cost)}<small className="sr"> 골드</small></span>
                  </li>
                ))}
              </ol>
              {left && <p className="tell" id="spendleft">{left}</p>}
              {r.infusedOnly.length > 0 && (
                <p className="tell" id="spendskip"><b>{r.infusedOnly.join(', ')}</b> 주입은 나중에 주문서를 쓰면 헛돈이 됩니다. 주문서를 살 생각이면 건너뛰세요.</p>
              )}
              {r.buy.length > 0 && (
                <div id="buy">
                  <h3>거래소에서 살 것</h3>
                  <ul>{r.buy.map((x) => <li key={x.name}><ItemIcon {...shown(icons.get(x.name))} />{x.name} <b>{nf.format(x.count)}개</b></li>)}</ul>
                </div>
              )}
              <p className="note">비용은 평균입니다. 보석과 연마에 쓸 장비는 살 것에 넣지 않았고, 아래 전체 후보에서 숨긴 것은 빼고 골랐습니다.</p>
            </>
          ) : (
            <p id="spendsum" aria-live="polite">{power ? '할 수 있는 스펙업이 없습니다. 숨긴 방식을 켜거나 후보의 비용을 넣어 주세요.' : r.left?.next ? <>이 골드로 할 수 있는 스펙업이 없습니다. 가장 싼 것은 {r.left.next.name}이고 <b>{gold(r.left.next.cost)}</b>이 필요합니다.</> : '이 골드로 할 수 있는 스펙업이 없습니다. 골드를 늘리거나 숨긴 방식을 켜 주세요.'}</p>
          )}
        </div>
      </div>
    </Section>
  );
}
