import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { learn, readCapture, type Found } from '../../lib/capture';
import { DROP_GRADES, KINDS, SLOT_COUNT, amountOf, emptyBoard, emptySlots, goldPerPercent, gradeFor, isGear, loadBoard, loadPrices, rank, saveBoard, savePrices, stageFor, type Board, type Ranked, type Reward, type Side } from '../../lib/compass';
import { gold, nf } from '../../lib/format';
import type { AppState } from '../../lib/types';
import { NumberField, Select, round } from '../fields';

type Slot = Board['slots'][number];

const SIDES = [['character', '캐릭터 보상'], ['roster', '원정대 보상']] as const;
const BLESSING: Record<Side, string> = { character: '아제나의 축복', roster: '아르케의 축복' };
const MAX_SLOTS = 8;
const options = (names: string[]) => names.map((x) => [x, x] as const);

/** 캡처를 읽고 칸마다 아이콘을 잘라 둔다 */
async function readImage(file: Blob): Promise<{ found: Found; images: string[] }> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(bitmap, 0, 0);
  const found = readCapture(c.getImageData(0, 0, canvas.width, canvas.height));
  const images = found.slots.map(({ x, y }) => {
    const small = document.createElement('canvas');
    small.width = small.height = 80;
    const r = 38 * found.scale;
    small.getContext('2d')!.drawImage(bitmap, x - r, y - r, r * 2, r * 2, 0, 0, 80, 80);
    return small.toDataURL('image/jpeg', 0.85);
  });
  bitmap.close();
  return { found, images };
}

const Picture = ({ slot }: { slot: Slot }) =>
  slot.image ? <span className="icon"><img src={slot.image} alt="" /></span> : <span className="icon blank" aria-hidden="true">{slot.reward?.kind[0] ?? '?'}</span>;

/** 황금 나침반에서 나온 보상 가운데 무엇을 고를지. name은 불러온 캐릭터, 예시면 빈 글자 */
export function Compass({ st, name }: { st: AppState; name: string }) {
  const [side, setSide] = useState<Side>('character');
  const [boards, setBoards] = useState<Record<Side, Board>>(() => ({ character: loadBoard('character', name), roster: loadBoard('roster', name) }));
  const [prices, setPrices] = useState(loadPrices);
  const [note, setNote] = useState({ text: '', bad: false });
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => savePrices(prices), [prices]);
  useEffect(() => saveBoard('character', name, boards.character), [name, boards.character]);
  useEffect(() => saveBoard('roster', name, boards.roster), [name, boards.roster]);

  const { slots, blessing, stage, armor, accessory } = boards[side];
  const edit = (f: (b: Board) => Board) => setBoards((all) => ({ ...all, [side]: f(all[side]) }));
  const setSlot = (i: number, reward: Reward | null) => edit((b) => ({ ...b, slots: b.slots.map((x, j) => (j === i ? { ...x, reward, ask: false } : x)) }));
  const set = useMemo(() => ({
    stage: stage ?? stageFor(st.h.cp), prices,
    grade: { armor: armor ?? gradeFor(st.h.gear, false), accessory: accessory ?? gradeFor(st.h.gear, true) },
  }), [stage, armor, accessory, prices, st.h.cp, st.h.gear]);
  const list = useMemo(() => rank(st, set, slots.map((x) => x.reward), blessing ? 2 : 1), [st, set, slots, blessing]);

  const read = useCallback(async (image: Blob) => {
    setBusy(true);
    setNote({ text: '캡처를 읽는 중…', bad: false });
    await new Promise((done) => setTimeout(done, 30)); // 안내를 먼저 그린다
    try {
      const { found, images } = await readImage(image);
      const n = found.slots.length;
      if (!n) throw new Error('보상 칸을 찾지 못했습니다. 보상 아이콘이 모두 보이는 화면을 캡처해 주세요.');
      const seen = found.slots.slice(0, MAX_SLOTS);
      const roster = seen.filter((x) => x.kind && KINDS.roster.includes(x.kind)).length;
      const known = seen.filter((x) => x.kind).length;
      const to = known ? (roster * 2 > known ? 'roster' : 'character') : side;
      const next = seen.map((x, i): Slot => ({
        reward: x.kind && KINDS[to].includes(x.kind) ? { kind: x.kind, special: x.special } : null, image: images[i], look: x.look, ask: !x.sure,
      }));
      setSide(to);
      setBoards((all) => ({ ...all, [to]: { ...all[to], slots: next, blessing: n > SLOT_COUNT[to] } }));
      const ask = next.filter((x) => x.ask || !x.reward).length;
      setNote({ text: ask ? `${next.length}칸을 찾았습니다. ${ask}칸은 확실하지 않으니 확인해 주세요. 고른 아이콘은 이 브라우저가 기억합니다.` : `${next.length}칸을 모두 읽었습니다.`, bad: false });
    } catch (e) {
      setNote({ text: e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '그림을 읽지 못했습니다.', bad: true });
    }
    setBusy(false);
  }, [side]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const image = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (!image) return;
      e.preventDefault();
      void read(image);
    };
    addEventListener('paste', paste);
    return () => removeEventListener('paste', paste);
  }, [read]);

  const each = useMemo(() => goldPerPercent(st), [st]);
  const picks = list.filter((x) => x.pick);
  const unknown = list.filter((x) => x.gold === null).length;
  const filled = slots.filter((x) => x.reward).length;
  const gear = slots.some((x) => x.reward && isGear(x.reward.kind));
  return (
    <section className="band tint" id="compass">
      <div className="in">
        <h2 className="sr">황금 나침반</h2>
        <div className="seg" role="group" aria-label="보상 종류">
          {SIDES.map(([id, name]) => <button key={id} type="button" aria-pressed={side === id} onClick={() => setSide(id)}>{name}</button>)}
        </div>

        <div className="paste" aria-busy={busy}>
          <div>
            <p><b>{side === 'roster' ? '원정대' : name || '예시 캐릭터'} 보상 화면을 캡처해 여기서 <kbd>Ctrl</kbd> + <kbd>V</kbd></b></p>
            <p role="status" className={note.bad ? 'unread' : undefined}>{note.text || '캡처는 이 브라우저 안에서만 읽고 어디에도 보내지 않습니다.'}</p>
          </div>
          <button type="button" className="primary" disabled={busy} onClick={() => file.current?.click()}>사진 고르기</button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void read(x); }} />
        </div>

        <div className="set">
          <label>보상 단계{stage === undefined && ' (전투력으로 짐작)'}
            <Select value={set.stage} options={Array.from({ length: 9 }, (_, i) => [i + 1, `${i + 1}단계`] as const)} onPick={(v) => edit((b) => ({ ...b, stage: +v }))} />
          </label>
          {side === 'character' && <>
            <label>장비 등급<Select value={set.grade.armor} options={options(DROP_GRADES)} onPick={(v) => edit((b) => ({ ...b, armor: v }))} /></label>
            <label>장신구 등급<Select value={set.grade.accessory} options={options(DROP_GRADES)} onPick={(v) => edit((b) => ({ ...b, accessory: v }))} /></label>
          </>}
          <label className="check">
            <input type="checkbox" checked={blessing} onChange={(e) => {
              const on = e.target.checked;
              const n = SLOT_COUNT[side] + (on ? 2 : 0);
              edit((b) => ({ ...b, blessing: on, slots: on ? [...b.slots, ...emptySlots(Math.max(0, n - b.slots.length))] : [...b.slots.slice(0, n), ...b.slots.slice(n).filter((x) => x.reward)] }));
            }} />
            {BLESSING[side]} <small>2개 선택</small>
          </label>
        </div>
        <p className="note">단계와 등급은 지난주 마지막에 낀 장비로 정해집니다. 그 뒤로 장비가 바뀌었으면 고쳐 주세요.</p>

        <div className="got">
          <h3>나온 보상</h3>
          {filled > 0 && <button type="button" onClick={() => { edit(() => emptyBoard(side)); setNote({ text: '', bad: false }); }}>비우기</button>}
        </div>
        <div className="slots">
          {slots.map((slot, i) => {
            const r = slot.reward;
            const n = r && amountOf(r.kind, set.stage, r.special);
            const picked = picks.some((x) => x.slot === i);
            const ask = !!slot.image && (slot.ask || !r);
            return (
              <div key={i} className={`cell${picked ? ' edited' : ''}${ask ? ' ask' : ''}`}>
                <div className="h"><Picture slot={slot} /><span>{ask ? '확인 필요' : picked ? '추천' : `${i + 1}번 칸`}</span></div>
                <Select
                  aria-label={`${i + 1}번 칸 보상`} value={r?.kind ?? ''} options={[['', '고르기'], ...options(KINDS[side])]}
                  onPick={(kind) => {
                    if (kind && slot.look) learn(slot.look, kind);
                    setSlot(i, kind ? { kind, special: r?.special ?? false } : null);
                  }}
                />
                {ask && r && <button type="button" className="ok" onClick={() => { if (slot.look) learn(slot.look, r.kind); setSlot(i, r); }}>{r.kind} 맞음</button>}
                <b className="amt">{n ? <>{nf.format(n.count)}{r.kind !== '귀속 골드' && r.kind !== '실링' && '개'}{n.type && <small> {n.type}</small>}</> : ' '}</b>
                <div className="ns" role="group" aria-label={`${i + 1}번 칸 등급`}>
                  {[false, true].map((special) => (
                    <button key={+special} type="button" disabled={!r} aria-pressed={!!r && r.special === special} onClick={() => r && setSlot(i, { ...r, special })}>{special ? '스페셜' : '노말'}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {filled > 0 && (
          <div className="answer">
            {picks.length > 0 && (
              <div className="pick">
                {picks.map((x) => <Picture key={x.slot} slot={slots[x.slot]} />)}
                <p className="big">{picks.map((x, i) => <span key={x.slot}>{i > 0 && ' + '}<b>{x.title}</b></span>)}</p>
              </div>
            )}
            {unknown > 0 && <p className="tell">값을 모르는 보상이 {unknown}개 있어 추천에서 빠졌습니다. 1개 값을 넣으면 함께 비교합니다.</p>}
            <table>
              <thead><tr><th>보상</th><th>전투력</th><th>골드 가치</th></tr></thead>
              <tbody>{list.map((x) => <Row key={x.slot} x={x} slot={slots[x.slot]} onPrice={(key, v) => setPrices((p) => ({ ...p, [key]: v }))} />)}</tbody>
            </table>
            <p className="note">
              {gear && `장비는 같은 등급이면 연마 재료로, 더 좋은 등급이면 바꿔 낀 것으로 계산합니다. ${each ? `전투력 1점은 ${gold((each * 100) / st.h.cp)} 골드로 칩니다. 추천 탭의 쓸 골드(${gold(st.budget)})로 싼 스펙업부터 한 뒤, 1점을 더 올리는 비용입니다. ` : ''}`}
              골드 가치는 추정치입니다. 넣은 보상은 {side === 'roster' ? '' : '캐릭터마다 '}이 브라우저에 저장하고, 수요일 06시에 비웁니다.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ x, slot, onPrice }: { x: Ranked; slot: Slot; onPrice: (key: string, v: number) => void }) {
  return (
    <tr className={x.pick ? 'on' : undefined}>
      <td><div className="item"><Picture slot={slot} /><span><b>{x.title}</b><br /><span className="note">{x.detail}</span></span></div></td>
      <td>{x.points > 0 ? `+${round(x.points)}` : '–'}</td>
      <td>
        {x.gold === null ? <span className="note">모름</span> : <b>{gold(x.gold)}</b>}
        {x.price && <label className="each">1개 값<NumberField on="blur" value={x.gold === null ? null : x.gold / x.price.count} aria-label={`${x.price.key} 1개 값`} onCommit={(v) => onPrice(x.price!.key, v)} /></label>}
      </td>
    </tr>
  );
}
