import { useState, type ReactNode } from 'react';
import { GRADE_NAMES, OPTION_NAMES, PHASES, REFINE_PARTS, SLOTS, optionName } from '../../lib/data';
import { nf } from '../../lib/format';
import { BONUS, GEAR, LINE_STEPS, MAX_POLISH, gearLines, gradesOf, itemLevel, lineName, lineOptions, stageOf } from '../../lib/polish';
import { expectedPower } from '../../lib/recommend';
import { characterOf, isEdited, resetCharacter, slotKey, withCharacter } from '../../lib/state';
import type { Character, PolishGear } from '../../lib/types';
import type { AppModel } from '../../useApp';
import { NumberField, PowerGain, Select } from '../fields';

const GEM_LEVELS = [12, 11, 10, 9, 8, 7, 6, 5];
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const countOf = (gems: number[], lv: number) => gems.filter((x) => x === lv).length;
const replace = <T,>(list: T[], i: number, v: T) => list.map((x, j) => (j === i ? v : x));
const whole = (v: number, max: number) => Math.min(max, Math.round(v));

function Cell({ label, edited, children }: { label: string; edited?: boolean; children: ReactNode }) {
  return <div className={edited ? 'cell edited' : 'cell'}>{label}{children}</div>;
}
/** 옵션 종류와 등급을 따로 고르는 한 줄. 종류를 바꿔도 등급은 남는다 */
function OptionLine({ id, label, value, sup, onPick }: { id: string; label: string; value: number; sup?: boolean; onPick: (v: number) => void }) {
  const kind = Math.floor(value / 5);
  const grade = value % 5;
  return (
    <div className="line">
      <Select id={id} aria-label={`${label} 옵션`} value={kind} options={OPTION_NAMES.map((_, k) => [k, optionName(k, sup)] as const)} onPick={(k) => onPick(+k * 5 + grade)} />
      {kind < 4 && (
        <Select id={`${id}-g`} aria-label={`${label} 등급`} value={grade} options={[4, 3, 2, 1, 0].map((g) => [g, GRADE_NAMES[g]] as const)} onPick={(g) => onPick(kind * 5 + +g)} />
      )}
    </div>
  );
}
const lineText = (part: number, k: number, id: number | null, sup?: boolean) => {
  if (id == null) return '못 읽음';
  if (id < 0) return '고르지 않음';
  const [name, , v] = lineOptions(part, k)[Math.floor(id / LINE_STEPS)];
  return `${lineName(part, name, sup)} ${nf.format(v[id % LINE_STEPS])}${name.endsWith('%') ? '%' : ''}`;
};
/** 장비 등급과 연마 단계, 고대 장비면 연마 효과까지 고치는 칸 */
function PolishEdit({ part, value, sup, onPick }: { part: number; value: PolishGear | null; sup?: boolean; onPick: (g: PolishGear) => void }) {
  const name = GEAR[part][0];
  const stage = value ? stageOf(value) : 0;
  const lines = gearLines(value);
  const set = (g: string, n: number) => onPick({ ...value, g, lv: itemLevel(g, n) });
  const setLine = (k: number, id: number) => value && onPick({ ...value, fx: lines.map((x, j) => (j === k ? id : x)) });
  return (
    <>
      <div className="line">
        <Select id={`d-pg-${part}`} aria-label={`${name} 등급`} value={value?.g ?? ''} options={[...(value ? [] : [['', '못 읽음'] as const]), ...gradesOf(part).map((g) => [g, g] as const)]} onPick={(g) => g && set(g, stage)} />
        <Select id={`d-pn-${part}`} aria-label={`${name} 연마 단계`} value={stage} options={Array.from({ length: MAX_POLISH + 1 }, (_, n) => [n, `${n}단계`] as const)} onPick={(n) => set(value?.g ?? '전설', +n)} />
      </div>
      {value && (
        <div className="line">
          <Select
            id={`d-pb-${part}`} aria-label={`${name} 장비 기본 효과 추가`} value={value.b ?? 0}
            options={[...new Set([...BONUS, value.b ?? 0])].map((b) => [b, b ? `기본 효과 +${b}%` : '추가 효과 없음'] as const)} onPick={(b) => onPick({ ...value, b: +b || undefined })}
          />
        </div>
      )}
      {lines.map((id, k) => {
        const options = lineOptions(part, k);
        const kind = id == null ? -2 : id < 0 ? -1 : Math.floor(id / LINE_STEPS);
        return (
          <div className="line" key={k}>
            <Select
              id={`d-pl-${part}-${k}`} aria-label={`${name} 연마 효과 ${k + 1}번째 줄`} value={kind}
              options={[...(kind === -2 ? [[-2, '못 읽음'] as const] : []), ...options.map(([n], i) => [i, lineName(part, n, sup)] as const), ...(kind === -1 ? [[-1, '고르지 않음'] as const] : [])]}
              onPick={(v) => +v > -2 && setLine(k, +v < 0 ? -1 : +v * LINE_STEPS + (kind < 0 ? 0 : id! % LINE_STEPS))}
            />
            {kind >= 0 && (
              <Select
                id={`d-pv-${part}-${k}`} aria-label={`${name} 연마 효과 ${k + 1}번째 줄 수치`} value={id! % LINE_STEPS}
                options={options[kind][2].map((v, j) => [j, nf.format(v) + (options[kind][0].endsWith('%') ? '%' : '')] as const)} onPick={(j) => setLine(k, kind * LINE_STEPS + +j)}
              />
            )}
          </div>
        );
      })}
    </>
  );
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
  const patch = (p: Partial<Character>) => setDraft((d) => d && { ...d, ...p });

  const toggle = () => {
    if (!draft) return setDraft({ ...now, cp: expectedPower(state).from }); // 전투력 칸에는 추천으로 오를 점수를 넣지 않는다
    const clean = { ...draft, cp: Math.max(1, draft.cp), eng: draft.eng.map(([n, b, s]): [string, number, number] => [n.trim(), b, s]) };
    const names = (x: Character) => x.eng.map((e) => e[0]).join();
    // 적용 목록의 되돌리기 값이 어긋나지 않도록 목록을 비운다
    update((st) => { const next = withCharacter(st, clean); return { ...next, h: { ...next.h, plan: [] } }; });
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
    <section className="band me">
      <div className="in">
        {children}

        <div className={editing ? 'bar on' : 'bar'}>
          <h2>현재 상태</h2>
          {(editing || edited) && <button type="button" id="reset" onClick={reset}>원래대로</button>}
          <button type="button" id="editbtn" className="primary" aria-pressed={editing} onClick={toggle}>
            {editing ? '적용하고 계산하기' : '직접 고치기'}
          </button>
          {editing ? (
            <>
              <p className="live" id="livegain" role="status"><PowerGain label="예상 전투력" {...expectedPower(state, draft)} /></p>
              <p>칸을 고치면 예상 전투력이 바로 바뀝니다. 추천과 비용에도 쓰려면 적용하고 계산하기를 누르세요.{state.h.plan.length > 0 && ' 추천에서 적용한 목록은 비워집니다.'}</p>
            </>
          ) : (
            edited && <p>테두리가 있는 칸이 고친 값입니다. 원래대로를 누르면 처음 불러온 상태로 돌아갑니다.</p>
          )}
        </div>

        {editing && (
          <label className="cp">
            지금 전투력
            <NumberField id="d-cp" min={0} value={+c.cp.toFixed(2)} onCommit={(cp) => patch({ cp })} />
          </label>
        )}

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

        <h3>연마</h3>
        <div className={editing ? 'cells wide' : 'cells'} id="v-pol">
          {GEAR.map(([name], i) => {
            const g = c.gear[i] ?? null;
            return (
              <Cell key={name} label={name} edited={differs(g, origin.gear[i] ?? null)}>
                {editing ? (
                  <PolishEdit part={i} value={g} sup={c.sup} onPick={(v) => patch({ gear: GEAR.map((_, j) => (j === i ? v : (c.gear[j] ?? null))) })} />
                ) : g ? (
                  <>
                    <b>{stageOf(g)}단계</b>
                    <i>{g.g} {nf.format(g.lv)}레벨</i>
                    {!!g.b && <i>기본 효과 +{g.b}%</i>}
                    {gearLines(g).map((id, k) => <i key={k}>{lineText(i, k, id, c.sup)}</i>)}
                  </>
                ) : <Unread />}
              </Cell>
            );
          })}
        </div>
        {editing && <p className="note" style={{ marginTop: 8 }}>연마 효과 줄은 고대와 에스더 장비에만 있고, 단계 수만큼 고를 수 있습니다. 최대 마나, 최대 생명력, 무력화 피해는 전투력에 0으로 계산합니다. 기본 효과 +n%는 일부 장비에만 붙는 추가 효과입니다. 게임 설명대로 그 장비의 능력치를 n% 올려 계산하지만, 실제 전투력으로 확인한 값은 아닙니다.</p>}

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
                      <OptionLine
                        key={k} id={`d-l-${i}-${k}`} label={`${name} ${k - 1}번째 줄`} value={s[k]} sup={c.sup}
                        onPick={(v) => patch({ s: replace(c.s, i, replace(s, k, v)) })}
                      />
                    ))}
                  </>
                ) : bad ? <Unread /> : (
                  <>
                    <b>{s[0]}위상</b>
                    {s.slice(2).map((id, k) => (
                      <i key={k}>{id > 19 ? '그 외' : `${optionName(Math.floor(id / 5), c.sup)} ${GRADE_NAMES[id % 5]}`}</i>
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
