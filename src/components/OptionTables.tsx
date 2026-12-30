import { useState } from 'react';
import { PHASES, POLISH, optionName, shownBase, type PolishKey } from '../lib/data';
import { nf, points } from '../lib/format';
import { lineValue, phaseMultiplier } from '../lib/infusion';
import { SPECIAL_GAIN } from '../lib/polish';
import type { Env, SlotKind } from '../lib/types';
import { Section, Select } from './fields';

const PARTS: [PolishKey, string][] = [
  ['w12', '무기·완갑·성물·인장 1·2·4번째'], ['w35', '무기·완갑·성물·인장 3·5번째'],
  ['a12', '방어구·장신구 1·2·4번째'], ['a35', '방어구·장신구 3·5번째'],
];
/** 게임처럼 소수 둘째 자리(%가 아니면 정수) 아래를 버린다 */
const shown = (n: number, pct: boolean) => (pct ? nf.format(Math.floor(n * 100 + 1e-6) / 100) + '%' : nf.format(Math.floor(n + 1e-6)));
const short = (n: number) => nf.format(+n.toFixed(2));

const Value = ({ cp, power, raw }: { cp: number; power: number; raw: string }) => (
  <td><b>+{points(cp, power)}</b><br /><span className="note">{raw}</span></td>
);

export function OptionTables({ env, cp, sup }: { env: Env; cp: number; sup?: boolean }) {
  const [kind, setKind] = useState<SlotKind>('b');
  const [phase, setPhase] = useState(11);
  const [part, setPart] = useState<PolishKey>('w12');
  const polish = (name: string, v: number) => (name.startsWith('특수') ? v * SPECIAL_GAIN : name.startsWith('무기') ? v / 2 : name.startsWith('기본') ? (v / env.atk) * 100 : (v / env.stat) * 50);
  return (
    <Section
      title="옵션별 전투력 표"
      note="큰 숫자는 지금 내 전투력에서 한 줄이 올려 주는 점수(추정), 작은 숫자는 게임에 표시되는 옵션 수치입니다. 기본 공격력과 힘·민첩·지능은 내 캐릭터 탭에 넣은 내 수치에 따라 달라집니다."
    >
      <h3>마력 주입 한 줄</h3>
      <div className="grid">
        <label>부위<Select id="ot" value={kind} options={[['b', '성물·인장'], ['a', '장신구']]} onPick={(v) => setKind(v as SlotKind)} /></label>
        <label>위상<Select id="op" value={phase} options={PHASES.map((p) => [p, `${p}위상`] as const)} onPick={(v) => setPhase(+v)} /></label>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>옵션</th><th>최하급</th><th>하급</th><th>중급</th><th>상급</th><th>최상급</th></tr></thead>
          <tbody id="ti">
            {[0, 1, 2, 3].map((k) => (
              <tr key={k}>
                <td className="name">{k === 3 ? '힘·민첩·지능' : optionName(k, sup)}</td>
                {[0, 1, 2, 3, 4].map((g) => (
                  <Value key={g} cp={cp} power={lineValue(env, kind, k * 5 + g, phase)} raw={shown(shownBase(kind, k, sup)[g] * phaseMultiplier(phase), k < 2)} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>연마 효과 한 줄</h3>
      <div className="grid"><label>부위와 줄<Select id="pt" value={part} options={PARTS} onPick={(v) => setPart(v as PolishKey)} /></label></div>
      <div className="scroll">
        <table>
          <thead><tr><th>옵션</th><th>최저</th><th>중간</th><th>최고</th><th>번뜩임</th></tr></thead>
          <tbody id="tp">
            {POLISH[part].map(([name, prob, v]) => (
              <tr key={name}>
                <td className="name">{name}<br /><span className="note">확률 {prob}%</span></td>
                {[0, 2, 5, 6].map((i) => <Value key={i} cp={cp} power={polish(name, v[i])} raw={short(v[i])} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">고대 장비에만 붙습니다. 특수 효과는 무기·완갑·방어구에서 극대화(서포터 가호), 성물·인장·장신구에서 숙련도(서포터 성흔)입니다. 생명력, 마나, 무력화는 0으로 봅니다.</p>
    </Section>
  );
}
