import { useState } from 'react';
import { points, toPoints } from '../../lib/format';
import { CORE_GRADES, CORE_NAMES, CORE_WILL, GEMS_PER_CORE, GEM_TYPES, gemEffects, gemSwap, gemTypesOf } from '../../lib/grid';
import type { AppState, GridCore, GridGem } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section, Select } from '../fields';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, String(from + i)] as const);
const LEVELS = range(0, 5);
const POINTS = range(1, 5);
const WILLS = range(3, 10);

const blankGem = (core: number): GridGem => ({ t: gemTypesOf(core)[0], w: 4, p: 4, lv: [1, 1] });
const blankCore = (k: number): GridCore => ({ k, g: '유물', p: 17, w: CORE_WILL['유물'], gems: [] });
const gemLabel = (g: GridGem, sup?: boolean) =>
  `${GEM_TYPES[g.t]} · 의지력 ${g.w} · ${g.p}P · ${gemEffects(g.t, sup).map((n, i) => `${n} ${g.lv[i]}`).join(', ')}`;

function GemFields({ id, title, gem, core, sup, onChange }: {
  id: string; title: string; gem: GridGem; core: number; sup?: boolean; onChange: (g: GridGem) => void;
}) {
  const names = gemEffects(gem.t, sup);
  return (
    <fieldset className="gemset" id={id}>
      <legend>{title}</legend>
      <div className="grid">
        <label>종류<Select value={gem.t} options={gemTypesOf(core).map((t) => [t, GEM_TYPES[t]] as const)} onPick={(v) => onChange({ ...gem, t: +v })} /></label>
        <label>필요 의지력<Select value={gem.w} options={WILLS} onPick={(v) => onChange({ ...gem, w: +v })} /></label>
        <label>포인트<Select value={gem.p} options={POINTS} onPick={(v) => onChange({ ...gem, p: +v })} /></label>
        {names.map((n, i) => (
          <label key={n}>{n} Lv.<Select value={gem.lv[i]} options={LEVELS} onPick={(v) => onChange({ ...gem, lv: i ? [gem.lv[0], +v] : [+v, gem.lv[1]] })} /></label>
        ))}
      </div>
    </fieldset>
  );
}

export function GemCompare({ st, update }: { st: AppState; update: Update }) {
  const { grid, sup, cp } = st.h;
  // 캐릭터를 다시 불러오면 고르고 있던 젬을 비운다
  return <Compare key={JSON.stringify([grid, sup])} st={st} grid={grid} sup={sup} cp={cp} update={update} />;
}

function Compare({ st, grid, sup, cp, update }: { st: AppState; grid: GridCore[]; sup?: boolean; cp: number; update: Update }) {
  const coreOf = (k: number) => grid.find((x) => x.k === k) ?? blankCore(k);
  const start = grid[0]?.k ?? 0;
  const [core, setCore] = useState(() => coreOf(start));
  const [slot, setSlot] = useState(0);
  const [edited, setEdited] = useState<GridGem | null>(null);
  const [next, setNext] = useState<GridGem>(() => coreOf(start).gems[0] ?? blankGem(start));
  const [typedUse, setTypedUse] = useState<number | null>(null);
  const [price, setPrice] = useState(0);
  const [added, setAdded] = useState('');

  const read = core.gems[slot] ?? null;
  const from = edited ?? read ?? blankGem(core.k);
  // 네 칸을 다 읽었을 때만 쓰는 의지력을 안다
  const known = core.gems.length > 0 && core.gems.every(Boolean) ? core.gems.reduce((n, g) => n + g!.w, 0) : null;
  const used = typedUse ?? known ?? core.w;
  const r = gemSwap({ core: core.k, grade: core.g, point: core.p, will: core.w, used, from, to: next }, st.h.fx, sup);
  const gain = toPoints(cp, r.gain);
  const name = CORE_NAMES[core.k];

  const pickCore = (k: number) => {
    const c = coreOf(k);
    setCore(c);
    setSlot(0);
    setEdited(null);
    setTypedUse(null);
    setNext(c.gems[0] ?? blankGem(k));
    setAdded('');
  };
  const pickGem = (i: number) => {
    setSlot(i);
    setEdited(null);
    setNext(core.gems[i] ?? blankGem(core.k));
    setAdded('');
  };
  const editNext = (g: GridGem) => { setNext(g); setAdded(''); };

  return (
    <Section
      title="젬 비교"
      note={grid.length ? '지금 낀 젬을 고르고 새 젬의 수치를 넣으면 전투력이 몇 점 바뀌는지 봅니다.' : '젬을 읽지 못했습니다. 코어와 지금 낀 젬을 직접 넣으면 계산합니다.'}
    >
      <div className="grid" id="gemcore">
        <label>코어<Select id="g-core" value={core.k} options={CORE_NAMES.map((n, i) => [i, n] as const)} onPick={(v) => pickCore(+v)} /></label>
        {core.gems.length > 0 && (
          <label>바꿀 젬<Select id="g-slot" value={slot} options={core.gems.slice(0, GEMS_PER_CORE).map((g, i) => [i, `${i + 1}. ${g ? gemLabel(g, sup) : '못 읽음'}`] as const)} onPick={(v) => pickGem(+v)} /></label>
        )}
      </div>
      <details open={!read}>
        <summary>코어와 지금 젬 고치기</summary>
        <div className="grid">
          <label>코어 등급<Select id="g-grade" value={core.g} options={CORE_GRADES.map((g) => [g, g] as const)} onPick={(g) => setCore({ ...core, g, w: CORE_WILL[g] ?? core.w })} /></label>
          <label>지금 포인트<NumberField id="g-point" value={core.p} onCommit={(p) => setCore({ ...core, p })} /></label>
          <label>코어 의지력<NumberField id="g-will" value={core.w} onCommit={(w) => setCore({ ...core, w })} /></label>
          <label>쓰고 있는 의지력<NumberField id="g-used" value={used} onCommit={setTypedUse} /></label>
        </div>
        <GemFields id="g-from" title="지금 젬" gem={from} core={core.k} sup={sup} onChange={setEdited} />
      </details>
      <GemFields id="g-to" title="새 젬" gem={next} core={core.k} sup={sup} onChange={editNext} />
      <p className="verdict" id="gemverdict" aria-live="polite">
        {!r.fits ? `의지력이 ${r.used - core.w} 모자라 낄 수 없습니다` : `전투력 ${gain >= 0 ? '+' : ''}${points(cp, r.gain)}`}
      </p>
      <p id="gemwhy">
        {name} {core.p}P → {r.point}P, 의지력 {r.used}/{core.w}.
        {r.effects.length > 0 && ` ${r.effects.map((e) => `${e.name} ${e.diff > 0 ? '+' : ''}${e.diff}레벨`).join(', ')}.`}
        {!r.fits && ` 다른 젬으로 의지력을 맞추면 전투력은 ${gain >= 0 ? '+' : ''}${points(cp, r.gain)}입니다.`}
        {known == null && typedUse == null && ' 다른 젬을 못 읽어 의지력을 다 쓰고 있다고 보았습니다.'}
        {r.crossed && core.k > 2 && ' 혼돈 코어의 10, 14, 17P 효과는 코어 종류에 따라 이 값보다 작을 수 있습니다.'}
      </p>
      <form
        className="grid" id="gemform"
        onSubmit={(e) => {
          e.preventDefault();
          if (!(gain > 0) || !r.fits || !(price > 0)) return;
          const item = { k: '아크 그리드', n: `${name} ${GEM_TYPES[next.t]} 젬 (의지력 ${next.w}, ${next.p}P)`, p: +gain.toFixed(2), c: price, t: '확정' as const };
          update((s) => ({ ...s, h: { ...s.h, my: [...s.h.my, item] } }));
          setAdded('전체 후보에 추가했습니다.');
        }}
      >
        <label>새 젬 가격 (골드)<NumberField id="g-price" value={price || null} onCommit={setPrice} /></label>
        <div className="btns end"><button disabled={!(gain > 0) || !r.fits || !(price > 0)}>추천 순위에 넣기</button></div>
      </form>
      <p className="note" role="status">{added}</p>
    </Section>
  );
}
