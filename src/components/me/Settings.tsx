import { ENV_FIELDS } from '../../lib/data';
import type { Env } from '../../lib/types';
import type { AppModel } from '../../useApp';
import { ApiKey } from './ApiKey';
import { NumberField, Section, Select } from '../fields';

export function Settings({ app }: { app: AppModel }) {
  const { update, state: { e: env } } = app;
  const set = (key: keyof Env, v: number) =>
    update((st) => ({ ...st, e: { ...st.e, [key]: key === 'atk' || key === 'stat' ? Math.max(1, v) : v } }));
  return (
    <Section
      tint title="시세와 캐릭터"
      note="API로 불러오면 마력핵 최저가와 묶음 수량, 기본 공격력이 채워집니다. 불러오기 전 값은 예시입니다. 힘·민첩·지능은 API에 없어 어림값을 넣어 둡니다. 게임에서 보고 고치면 더 정확합니다."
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
      {app.canLoad && (
        <>
          <div className="btns"><button type="button" disabled={app.busy} onClick={() => void app.loadPrices()}>시세만 갱신</button></div>
          <details>
            <summary>내 API 키로 조회하기</summary>
            <ApiKey app={app} />
          </details>
        </>
      )}
    </Section>
  );
}
