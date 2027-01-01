import { useMemo, useState } from 'react';
import { REFINE_PARTS } from '../../lib/data';
import { gold, nf } from '../../lib/format';
import { MATERIALS, baseRate, boostLabel, boosterName, isPlenty, refineRange, type BoostMode, type RefinePlan } from '../../lib/refine';
import type { AppState } from '../../lib/types';
import type { Update } from '../../useApp';
import { NumberField, Section, Select } from '../fields';

const MODES: BoostMode[] = ['best', 'none', 'always'];
const FIRST = 15;
const percent = (p: number) => `${+(p * 100).toFixed(1)}%`;
const levels = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, `+${from + i}`] as const);

function advice(part: number, plan: RefinePlan) {
  const label = boostLabel(part, plan).slice(boosterName(part).length + 1);
  const object = part < 2 ? '불씨를' : '바늘을';
  if (label === '없이') return `${object} 넣지 마세요.`;
  if (label === '매번') return `${object} 매번 넣으세요.`;
  if (label.endsWith('까지')) return `${object} ${label}만 넣으세요.`;
  return `${object} 아래 시도별 표에서 넣기로 표시된 때만 넣으세요.`;
}

/** 부위와 목표 단계를 고르면 선택 재료를 언제 넣을지와 평균 비용을 보여준다 */
export function RefineDetail({ st, input, update }: { st: AppState; input: AppState; update: Update }) {
  const [part, setPart] = useState(0);
  const mine = Math.min(24, st.h.ref[part] ?? 0);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [mode, setMode] = useState<BoostMode>('best');
  const [shown, setShown] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [from, to] = range ?? [mine, mine + 1];
  const artisan = from === mine ? (st.h.art[part] ?? 0) : 0;
  const all = useMemo(() => MODES.map((m) => refineRange(part, from, to, artisan, st.mat, m)), [part, from, to, artisan, st.mat]);
  const r = all[MODES.indexOf(mode)];
  const name = boosterName(part);
  const labels: Record<BoostMode, string> = { best: '가장 싸게', none: `${name} 안 넣기`, always: `${name} 매번 넣기` };

  const level = shown !== null && shown >= from && shown < to ? shown : from;
  const plan = r.rows.find((x) => x.level === level)!.plan;
  const attempts = open ? plan.attempts : plan.attempts.slice(0, FIRST);
  let sum = 0;

  return (
    <Section title="재련" note={`시도마다 ${name}${part < 2 ? '를' : '을'} 넣을지 말지를 모두 비교해 평균 비용이 가장 싼 방법을 찾습니다. 넣으면 성공률이 두 배가 되고, 실패했을 때 장인의 기운도 두 배로 쌓입니다.`}>
      <div className="grid">
        <label>부위<Select id="rf-part" value={part} options={REFINE_PARTS.map((x, i) => [i, `${x}${st.h.ref[i] == null ? '' : ` +${st.h.ref[i]}`}`] as const)} onPick={(v) => { setPart(+v); setRange(null); }} /></label>
        <label>지금 단계<Select id="rf-from" value={from} options={levels(0, 24)} onPick={(v) => setRange([+v, Math.max(to, +v + 1)])} /></label>
        <label>목표 단계<Select id="rf-to" value={to} options={levels(from + 1, 25)} onPick={(v) => setRange([from, +v])} /></label>
        <label>장인의 기운 (%)
          <NumberField
            id="rf-art" max={100} disabled={from !== mine} value={from === mine ? input.h.art[part] : 0}
            onCommit={(v) => update((s) => ({ ...s, h: { ...s.h, art: s.h.art.map((x, i) => (i === part ? Math.min(100, v) : x)) } }))}
          />
        </label>
      </div>

      <p className="answer" id="rf-answer">
        {REFINE_PARTS[part]} +{from} → +{to}: 평균 <b>{gold(all[0].cost)}</b> 골드, 장기백 {gold(all[0].worst)}
        {to === from + 1 && <><br />{advice(part, all[0].rows[0].plan)}</>}
      </p>

      <h3>{name} 넣는 방법 비교</h3>
      <table>
        <thead><tr><th>방법</th><th>평균 비용</th><th>장기백 비용</th><th>평균 시도</th></tr></thead>
        <tbody id="rf-modes">
          {MODES.map((m, i) => (
            <tr key={m}>
              <td><label className="check"><input type="radio" name="rf-mode" checked={mode === m} onChange={() => setMode(m)} />{labels[m]}</label></td>
              <td><b>{gold(all[i].cost)}</b>{i > 0 && all[i].cost - all[0].cost > 1 && <><br /><span className="note">+{gold(all[i].cost - all[0].cost)}</span></>}</td>
              <td>{gold(all[i].worst)}</td>
              <td>{all[i].mean.toFixed(1)}번</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">아래 표는 고른 방법으로 계산합니다.</p>

      <h3>단계별 비용</h3>
      <div className="scroll">
        <table>
          <thead><tr><th>단계</th><th>성공률</th><th>{name}</th><th>평균 시도</th><th>평균 비용</th><th>누적</th><th>장기백</th></tr></thead>
          <tbody id="rf-levels">
            {r.rows.map((x) => (
              <tr key={x.level}>
                <td className="name">+{x.level + 1}</td>
                <td>{percent(baseRate(part, x.level))}</td>
                <td>{boostLabel(part, x.plan).slice(name.length + 1)}</td>
                <td>{x.plan.mean.toFixed(1)}번</td>
                <td><b>{gold(x.plan.cost)}</b></td>
                <td>{gold((sum += x.plan.cost))}</td>
                <td>{gold(x.plan.worst)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>평균 재료</h3>
      <table>
        <thead><tr><th>재료</th><th>필요</th><th>가진 수량</th><th>더 살 것</th></tr></thead>
        <tbody id="rf-mats">
          {MATERIALS.map((x, i) => r.used[i] > 0 && (
            <tr key={x}><td>{x}</td><td><b>{nf.format(Math.ceil(r.used[i]))}</b></td><td>{isPlenty(st.mat, i) ? '넉넉' : nf.format(st.mat.own[i])}</td><td>{nf.format(isPlenty(st.mat, i) ? 0 : Math.max(0, Math.ceil(r.used[i] - st.mat.own[i])))}</td></tr>
          ))}
        </tbody>
      </table>

      <h3>시도별로 넣을지 말지</h3>
      {to > from + 1 && (
        <div className="grid narrow"><label>단계<Select id="rf-shown" value={level} options={r.rows.map((x) => [x.level, `+${x.level} → +${x.level + 1}`] as const)} onPick={(v) => setShown(+v)} /></label></div>
      )}
      <p className="note">
        +{level} → +{level + 1}. 열 번 중 아홉 번은 {gold(plan.unlucky)} 골드 안에 끝납니다.
      </p>
      <div className="scroll">
        <table className="attempts">
          <thead><tr><th>시도</th><th>장인의 기운</th><th>{name}</th><th>성공률</th><th>여기까지 성공</th><th>쓴 골드</th></tr></thead>
          <tbody id="rf-attempts">
            {attempts.map((x, i) => (
              <tr key={i} className={x.boost ? 'on' : undefined}>
                <td>{i + 1}번째</td><td>{x.artisan.toFixed(2)}%</td><td>{x.rate >= 1 ? '필요 없음' : x.boost ? <b>넣기</b> : '안 넣기'}</td><td>{percent(x.rate)}</td><td>{percent(x.done)}</td><td>{gold(x.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.attempts.length > FIRST && (
        <div className="btns"><button type="button" id="rf-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : `장기백(${plan.attempts.length}번째)까지 보기`}</button></div>
      )}
    </Section>
  );
}
