import { nf, points } from '../lib/format';
import { powerChange } from '../lib/recommend';
import { characterOf, isEdited } from '../lib/state';
import type { AppModel } from '../useApp';

export const TABS = [['me', '내 캐릭터'], ['up', '추천'], ['infuse', '마력 주입'], ['table', '수치표'], ['roster', '원정대']] as const;
export type Tab = (typeof TABS)[number][0];

const round = (n: number) => nf.format(+n.toFixed(2));

/** 모든 탭에서 보이는 이름, 전투력, 탭 */
export function Header({ app, tab }: { app: AppModel; tab: Tab }) {
  const { state } = app;
  const origin = state.base ?? characterOf(state);
  const plan = state.h.plan;
  // 추천에서 적용한 것은 적용할 때 계산한 증가분을, 직접 고친 것은 상태 차이를 쓴다
  const change = plan.length ? state.h.cp / origin.cp - 1 : isEdited(state) ? powerChange(state, characterOf(state), origin) : 0;
  return (
    <header className="top">
      <div className="in">
        <h1 id="who">{state.h.demo ? '예시 캐릭터' : app.loadedName || '내 캐릭터'}</h1>
        <p className="power">
          전투력 <b>{round(plan.length ? origin.cp : state.h.cp)}</b>
          <span id="gain" role="status">
            {Math.abs(change) > 5e-5 &&
              `${plan.length ? '적용 후' : '고친 상태'} 예상 ${round(origin.cp * (1 + change))} (${change > 0 ? '+' : ''}${points(origin.cp, change * 100)})`}
          </span>
        </p>
      </div>
      <nav className="tabs" aria-label="화면">
        <div className="in">
          {TABS.map(([id, name]) => (
            <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>
              {name}{id === 'up' && plan.length > 0 && <small> {plan.length}</small>}
            </a>
          ))}
        </div>
      </nav>
    </header>
  );
}
