import { useState } from 'react';
import { gold, points, toPoints } from '../../lib/format';
import { BONUS, GEAR, MAX_POLISH, gearGain, gradesOf, itemLevel, polishCost, stageOf } from '../../lib/polish';
import type { AppState } from '../../lib/types';
import { NumberField, Section, Select } from '../fields';

/** 장비 연마 한 단계와 5단계까지의 전투력 증가 */
export function PolishTable({ st }: { st: AppState }) {
  const { gear, cp } = st.h;
  const rows = GEAR.flatMap(([name], i) => {
    const now = gear[i];
    if (!now) return [];
    const stage = stageOf(now);
    const cost = polishCost(i, now.g);
    const one = stage < MAX_POLISH ? gearGain(gear, i, now.lv, now.lv + 5) : 0;
    return [{ name, now, stage, one, cost, all: stage < MAX_POLISH ? gearGain(gear, i, now.lv, itemLevel(now.g, MAX_POLISH)) : 0, left: MAX_POLISH - stage }];
  }).sort((a, b) => b.one - a.one);
  const missing = GEAR.filter((_, i) => !gear[i]).map(([name]) => name);
  return (
    <Section
      title="연마"
      note="연마 한 단계마다 아이템 레벨이 5 오릅니다. 골드는 적게 들지만 같은 부위, 같은 등급의 연마하지 않은 장비가 한 개씩 필요합니다. 장비가 없으면 위의 전체 후보에서 연마를 빼고 보세요. 5단계는 윗등급 0단계와 전투력이 같습니다."
    >
      {rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>부위</th><th>1단계 더</th><th>5단계까지</th><th>1단계 골드</th></tr></thead>
            <tbody id="polish">
              {rows.map((x) => (
                <tr key={x.name}>
                  <td className="name"><b>{x.name}</b><br /><span className="note">{x.now.g} {x.stage}단계, {x.now.lv}레벨{!!x.now.b && `, 기본 효과 +${x.now.b}%`}</span></td>
                  <td>{x.left ? <b>+{points(cp, x.one)}</b> : '끝'}</td>
                  <td>{x.left ? <>+{points(cp, x.all)}<br /><span className="note">장비 {x.left}개</span></> : '–'}</td>
                  <td>{x.left ? (x.cost ? gold(x.cost) : '모름') : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {missing.length > 0 && <p className="note" id="polishmissing">{rows.length ? `읽지 못한 부위: ${missing.join(', ')}. ` : '장비 등급과 아이템 레벨을 읽지 못했습니다. '}아래에서 지금 아이템 레벨을 넣으면 계산합니다.</p>}
      <GearSwap key={JSON.stringify(gear)} st={st} />
      <p className="note">고대 장비는 연마할 때마다 효과가 한 줄씩 붙어서 표보다 더 오릅니다. 한 줄이 몇 점인지는 수치표 탭의 연마 효과 한 줄에 있습니다.</p>
    </Section>
  );
}

/** 새로 얻은 장비로 바꿨을 때 */
function GearSwap({ st }: { st: AppState }) {
  const { gear, cp } = st.h;
  const [part, setPart] = useState(0);
  const [typed, setTyped] = useState<number | null>(null);
  const [grade, setGrade] = useState('유물');
  const [stage, setStage] = useState(0);
  const [bonus, setBonus] = useState(0);
  const from = typed ?? gear[part]?.lv ?? 1750;
  const to = itemLevel(grade, stage);
  const gain = from >= 1600 ? gearGain(gear, part, from, to, bonus) : 0;
  return (
    <>
      <h3>장비를 바꾸면</h3>
      <div className="grid">
        <label>부위<Select id="p-part" value={part} options={GEAR.map(([n], i) => [i, n] as const)} onPick={(v) => { setPart(+v); setTyped(null); if (!gradesOf(+v).includes(grade)) setGrade('고대'); }} /></label>
        <label>지금 아이템 레벨<NumberField id="p-from" value={from} onCommit={setTyped} /></label>
        <label>새 장비 등급<Select id="p-grade" value={grade} options={gradesOf(part).map((g) => [g, g] as const)} onPick={setGrade} /></label>
        <label>새 장비 연마 단계<Select id="p-stage" value={stage} options={[0, 1, 2, 3, 4, 5].map((n) => [n, `${n}단계`] as const)} onPick={(v) => setStage(+v)} /></label>
        <label>새 장비 추가 효과<Select id="p-bonus" value={bonus} options={BONUS.map((b) => [b, b ? `기본 효과 +${b}%` : '없음'] as const)} onPick={(v) => setBonus(+v)} /></label>
      </div>
      <p className="verdict" id="polishverdict" aria-live="polite">전투력 {toPoints(cp, gain) >= 0 ? '+' : ''}{points(cp, gain)}</p>
      <p>{GEAR[part][0]} {from}레벨 → {to}레벨</p>
    </>
  );
}
