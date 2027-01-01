import { useEffect, useRef, useState } from 'react';
import { expectedPower } from '../../lib/recommend';
import { isEdited } from '../../lib/state';
import type { AppModel } from '../../useApp';
import { CharacterSearch, LoadMessage, People } from './CharacterSearch';
import { JobMark, PowerGain, round } from '../fields';

export const TABS = [['me', '내 캐릭터'], ['up', '추천'], ['infuse', '마력 주입'], ['refine', '재련'], ['table', '수치표'], ['roster', '원정대']] as const;
/** 캐릭터 메뉴와 따로 있는 화면 */
export const SCREENS = [['market', '거래소 검색'], ['compass', '황금 나침반']] as const;
export type Tab = (typeof TABS)[number][0] | (typeof SCREENS)[number][0];
export const isScreen = (tab: Tab) => SCREENS.some(([id]) => id === tab);

/** 캐릭터 화면의 모든 탭에서 보이는 이름, 전투력, 캐릭터 조회, 탭 */
export function Header({ app, tab }: { app: AppModel; tab: Tab }) {
  const { state } = app;
  const tabs = useRef<HTMLDivElement>(null);
  // 좁은 화면에서 고른 탭이 가려지지 않게 한다
  useEffect(() => {
    const box = tabs.current;
    const a = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && a) box.scrollLeft = a.offsetLeft - box.offsetLeft - 40;
  }, [tab]);
  const plan = state.h.plan;
  const power = expectedPower(state);
  const job = !state.h.demo && app.roster.find((x) => x.name === app.loadedName)?.job;
  return (
    <header className="top">
      <div className="in">
        <div className="id">
          <h1>{job && <JobMark job={job} />}<span id="who">{state.h.demo ? '예시 캐릭터' : app.loadedName || '내 캐릭터'}</span></h1>
          <p className="power">
            전투력 <b>{round(power.from)}</b>
            <span id="gain" role="status">
              {(plan.length > 0 || isEdited(state)) && Math.abs(power.to - power.from) >= 0.01 && (
                <PowerGain label={plan.length ? '적용 후 예상' : '고친 뒤 예상'} {...power} />
              )}
            </span>
          </p>
        </div>
        {app.canLoad && <CharacterSearch app={app} />}
        {app.canLoad && <People app={app} />}
        <LoadMessage app={app} detail={tab === 'me'} />
      </div>
      <nav className="tabs" aria-label="캐릭터 메뉴">
        <div className="in" ref={tabs}>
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

/** 맨 위 화면 탭. 캐릭터는 마지막에 보던 탭으로 돌아간다 */
export function Screens({ tab }: { tab: Tab }) {
  const [last, setLast] = useState<Tab>('me');
  if (!isScreen(tab) && tab !== last) setLast(tab);
  const links = [[last, '캐릭터 확인', !isScreen(tab)] as const, ...SCREENS.map(([id, name]) => [id, name, tab === id] as const)];
  return (
    <nav className="screens" aria-label="화면">
      <div className="in">
        {links.map(([id, name, on]) => <a key={name} href={`#${id}`} aria-current={on ? 'page' : undefined}>{name}</a>)}
      </div>
    </nav>
  );
}
