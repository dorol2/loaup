import { useState, type ReactNode } from 'react';
import { GRADE_NAMES, OPTION_CHOICES, OPTION_NAMES, PHASES, REFINE_PARTS, SLOTS } from '../lib/data';
import { nf } from '../lib/format';
import { powerChange } from '../lib/recommend';
import { characterOf, isEdited, resetCharacter, slotKey, withCharacter } from '../lib/state';
import type { Character } from '../lib/types';
import type { AppModel } from '../useApp';
import { NumberField, Select } from './fields';

const GEM_LEVELS = [12, 11, 10, 9, 8, 7, 6, 5];
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const countOf = (gems: number[], lv: number) => gems.filter((x) => x === lv).length;
const replace = <T,>(list: T[], i: number, v: T) => list.map((x, j) => (j === i ? v : x));
const whole = (v: number, max: number) => Math.min(max, Math.round(v));

function Cell({ label, edited, children }: { label: string; edited?: boolean; children: ReactNode }) {
  return <div className={edited ? 'cell edited' : 'cell'}>{label}{children}</div>;
}
const Unread = () => <b className="unread">못 읽음</b>;

export function CharacterStatus({ app, children }: { app: AppModel; children: ReactNode }) {
  const { state, update } = app;
  // 고치는 중인 사본. 적용하기 전에는 계산에 쓰지 않는다
  const [draft, setDraft] = useState<Character | null>(null);
  const [base, setBase] = useState(state.base);
  if (base !== state.base) {
    // 캐릭터를 새로 불러오면 고치던 내용은 버린다
    setBase(state.base);
    setDraft(null);
  }

  const now = characterOf(state);
  const c = draft ?? now;
  const origin = state.base ?? now;
  const editing = draft !== null;
  const edited = isEdited(state);
  const change = edited && !editing ? powerChange(state.e, now, origin) : 0;
  const patch = (p: Partial<Character>) => setDraft((d) => d && { ...d, ...p });

  const toggle = () => {
    if (!draft) return setDraft(now);
    const clean = { ...draft, cp: Math.max(1, draft.cp), eng: draft.eng.map(([n, b, s]): [string, number, number] => [n.trim(), b, s]) };
    const names = (x: Character) => x.eng.map((e) => e[0]).join();
    update((st) => withCharacter(st, clean));
    setDraft(null);
    if (names(clean) !== names(now)) void app.loadPrices(false); // 새 각인의 각인서 시세
  };
  const reset = () => {
    update(resetCharacter);
    setDraft(null);
  };

  const levels = [...new Set([...(editing ? GEM_LEVELS : []), ...c.gem])].sort((a, b) => b - a);
  const engravings = c.eng.map((x, i) => ({ x, i })).filter(({ x }) => editing || x[0]);

  return (
    <section className="band top">
      <div className="in">
        <div className="head">
          <h1>
            <span id="who">{state.h.demo ? '예시 캐릭터' : app.loadedName || '내 캐릭터'}</span>
            <small>
              전투력{' '}
              {editing ? (
                <NumberField id="d-cp" aria-label="전투력" min={0} value={c.cp} onCommit={(cp) => patch({ cp })} />
              ) : (
                <b>{nf.format(c.cp)}</b>
              )}
              <span id="gain" role="status">
                {Math.abs(change) > 5e-5 &&
                  `고친 상태의 예상 전투력 ${nf.format(+(origin.cp * (1 + change)).toFixed(2))} (${change > 0 ? '+' : ''}${(change * 100).toFixed(2)}%)`}
              </span>
            </small>
          </h1>
          {children}
        </div>

        <div className={editing ? 'bar on' : 'bar'}>
          <h2>현재 상태</h2>
          {(editing || edited) && <button type="button" id="reset" onClick={reset}>원래대로</button>}
          <button type="button" id="editbtn" className="primary" aria-pressed={editing} onClick={toggle}>
            {editing ? '적용하고 계산하기' : '직접 고치기'}
          </button>
          {editing ? (
            <p>칸을 고친 뒤 적용하고 계산하기를 누르세요. 누르기 전에는 계산에 반영되지 않습니다.</p>
          ) : (
            edited && <p>테두리가 있는 칸이 고친 값입니다. 원래대로를 누르면 처음 불러온 상태로 돌아갑니다.</p>
          )}
        </div>

        <h3>재련</h3>
        <div className="cells" id="v-ref">
          {REFINE_PARTS.map((name, i) => (
            <Cell key={name} label={name} edited={c.ref[i] !== origin.ref[i]}>
              {editing ? (
                <NumberField
                  id={`d-r-${i}`} aria-label={`${name} 재련 단계`} max={25} step={1} value={c.ref[i]}
                  onCommit={(v) => patch({ ref: replace(c.ref, i, whole(v, 25)) })}
                />
              ) : c.ref[i] == null ? <Unread /> : <b>+{c.ref[i]}</b>}
            </Cell>
          ))}
        </div>

        <h3>마력 주입</h3>
        <div className={editing ? 'cells wide' : 'cells'} id="v-inf">
          {c.s.map((s, i) => {
            const name = SLOTS[i][0];
            const bad = c.bad.includes(i);
            return (
              <Cell key={name} label={name} edited={slotKey(c, i) !== slotKey(origin, i)}>
                {editing ? (
                  <>
                    <Select
                      id={`d-p-${i}`} aria-label={`${name} 위상`} value={bad ? 0 : s[0]}
                      options={[...(bad ? [[0, '못 읽음'] as const] : []), ...PHASES.map((p) => [p, `${p}위상`] as const)]}
                      onPick={(v) =>
                        +v && patch({ s: replace(c.s, i, [+v, +v === now.s[i][0] ? now.s[i][1] : 0, ...s.slice(2)]), bad: c.bad.filter((x) => x !== i) })
                      }
                    />
                    {[2, 3, 4].map((k) => (
                      <Select
                        key={k} id={`d-l-${i}-${k}`} aria-label={`${name} ${k - 1}번째 줄`} options={OPTION_CHOICES}
                        value={Math.min(20, s[k])} onPick={(v) => patch({ s: replace(c.s, i, replace(s, k, +v)) })}
                      />
                    ))}
                  </>
                ) : bad ? <Unread /> : (
                  <>
                    <b>{s[0]}위상</b>
                    {s.slice(2).map((id, k) => (
                      <i key={k}>{id > 19 ? '그 외' : `${OPTION_NAMES[Math.floor(id / 5)]} ${GRADE_NAMES[id % 5]}`}</i>
                    ))}
                  </>
                )}
              </Cell>
            );
          })}
        </div>

        <h3>각인</h3>
        <div className="cells five" id="v-eng">
          {engravings.map(({ x: [name, book, slot], i }) => (
            <Cell key={i} label={editing ? `각인 ${i + 1}` : name} edited={differs(c.eng[i], origin.eng[i])}>
              {editing ? (
                <>
                  <input
                    id={`d-n-${i}`} aria-label={`각인 ${i + 1} 이름`} maxLength={20} value={name}
                    onChange={(e) => patch({ eng: replace(c.eng, i, [e.target.value, book, slot]) })}
                  />
                  <label>
                    각인서 단계 (0~4)
                    <NumberField id={`d-b-${i}`} max={4} step={1} value={book} onCommit={(v) => patch({ eng: replace(c.eng, i, [name, whole(v, 4), slot]) })} />
                  </label>
                  <label>
                    슬롯 단계 (0~7)
                    <NumberField id={`d-s-${i}`} max={7} step={1} value={slot} onCommit={(v) => patch({ eng: replace(c.eng, i, [name, book, whole(v, 7)]) })} />
                  </label>
                </>
              ) : (
                <><b>유물 {book}단계</b><i>슬롯 {slot}단계</i></>
              )}
            </Cell>
          ))}
          {!engravings.length && <Cell label="각인"><Unread /></Cell>}
        </div>

        <h3>보석</h3>
        <div className="cells" id="v-gem">
          {levels.map((lv) => (
            <Cell key={lv} label={`${lv}레벨`} edited={countOf(c.gem, lv) !== countOf(origin.gem, lv)}>
              {editing ? (
                <NumberField
                  id={`d-g-${lv}`} aria-label={`${lv}레벨 보석 개수`} max={22} step={1} value={countOf(c.gem, lv)}
                  onCommit={(v) => patch({ gem: [...c.gem.filter((x) => x !== lv), ...Array<number>(whole(v, 22)).fill(lv)] })}
                />
              ) : <b>{countOf(c.gem, lv)}개</b>}
            </Cell>
          ))}
          {!levels.length && <Cell label="보석"><Unread /></Cell>}
        </div>
      </div>
    </section>
  );
}
