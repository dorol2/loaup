import { JOB_EMBLEM } from '../lib/data';
import { nf } from '../lib/format';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';

type NumberProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | null;
  onCommit: (v: number) => void;
  /** blur: 입력을 마쳤을 때만 반영한다. 순서가 바뀌는 표에서 쓴다 */
  on?: 'change' | 'blur';
};

/** 입력 중인 글자(빈 칸, "0." 등)를 그대로 두는 숫자 칸 */
export function NumberField({ value, onCommit, on = 'change', min = 0, ...rest }: NumberProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => onCommit(Math.max(+min, +text || 0));
  return (
    <input
      type="number"
      inputMode="decimal"
      step="any"
      min={min}
      {...rest}
      value={draft ?? value ?? ''}
      onChange={(e) => {
        setDraft(e.target.value);
        if (on === 'change') commit(e.target.value);
      }}
      onBlur={() => {
        if (on === 'blur' && draft !== null) commit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (on === 'blur' && e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function Select({ value, options, onPick, ...rest }: {
  value: number | string;
  options: readonly (readonly [number | string, string])[];
  onPick: (v: string) => void;
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <select {...rest} value={value} onChange={(e) => onPick(e.target.value)}>
      {options.map(([v, name]) => (
        <option key={v} value={v}>{name}</option>
      ))}
    </select>
  );
}

/** 직업 문양과 이름. 문양은 저장소에 두지 않고 공식 서버의 그림을 그대로 불러온다 */
export function JobMark({ job }: { job: string }) {
  const [failed, setFailed] = useState(false);
  const file = JOB_EMBLEM[job];
  return (
    <span className="job">
      {file && !failed && (
        <img src={`https://cdn-lostark.game.onstove.com/2018/obt/assets/images/common/thumb/emblem_${file}.png`} alt="" width={26} height={26} onError={() => setFailed(true)} />
      )}
      {job}
    </span>
  );
}

/** 확정, 천장, 확률, 드롭 표시 */
export const TagMark = ({ tag }: { tag: string }) => <span className="tag" data-t={tag}>{tag}</span>;

export function Section({ title, note, tint, children }: { title: string; note?: ReactNode; tint?: boolean; children: ReactNode }) {
  return (
    <section className={tint ? 'band tint' : 'band'}>
      <div className="in">
        <h2>{title}</h2>
        {note && <p className="note">{note}</p>}
        {children}
      </div>
    </section>
  );
}

export const round = (n: number) => nf.format(+n.toFixed(2));

/** 예상 전투력과 지금보다 오르내린 점수 */
export function PowerGain({ label, from, to }: { label: string; from: number; to: number }) {
  const diff = +(to - from).toFixed(2);
  return <>{label} <b>{round(to)}</b>{diff !== 0 && ` (${diff > 0 ? '+' : ''}${round(diff)})`}</>;
}
