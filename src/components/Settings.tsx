import { ENV_FIELDS } from '../lib/data';
import type { Env } from '../lib/types';
import type { Update } from '../useApp';
import { NumberField, Section, Select } from './fields';

export function Settings({ env, update }: { env: Env; update: Update }) {
  const set = (key: keyof Env, v: number) =>
    update((st) => ({ ...st, e: { ...st.e, [key]: key === 'atk' || key === 'stat' ? Math.max(1, v) : v } }));
  return (
    <Section
      tint title="시세와 캐릭터"
      note="API로 불러오면 마력핵 최저가와 묶음 수량, 기본 공격력이 채워집니다. 불러오기 전 값은 예시입니다. 힘·민첩·지능은 게임에서 보고 직접 넣으세요."
    >
      <div className="grid" id="env">
        {ENV_FIELDS.map(({ key, label, options }) => (
          <label key={key}>
            {label}
            {options ? (
              <Select id={`e-${key}`} value={env[key]} options={options} onPick={(v) => set(key, +v)} />
            ) : (
              <NumberField id={`e-${key}`} value={env[key]} onCommit={(v) => set(key, v)} />
            )}
          </label>
        ))}
      </div>
    </Section>
  );
}
