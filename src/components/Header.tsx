import { useEffect, useRef } from 'react';
import { expectedPower } from '../lib/recommend';
import { isEdited } from '../lib/state';
import type { AppModel } from '../useApp';
import { CharacterSearch, LoadMessage, People } from './CharacterSearch';
import { JobMark, PowerGain, round } from './fields';

export const TABS = [['me', '내 캐릭터'], ['up', '추천'], ['infuse', '마력 주입'], ['refine', '재련'], ['table', '수치표'], ['roster', '원정대'], ['market', '거래소 검색']] as const;
export type Tab = (typeof TABS)[number][0];

/** 모든 탭에서 보이는 이름, 전투력, 캐릭터 조회, 탭 */
export function Header({ app, tab }: { app: AppModel; tab: Tab }) {
  const { state } = app;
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
    </header>
  );
}

/** 화면 메뉴. 넓은 화면에서는 왼쪽에, 좁은 화면에서는 이름 아래 가로로 놓인다 */
export function Menu({ tab, planned }: { tab: Tab; planned: number }) {
  const list = useRef<HTMLDivElement>(null);
  // 좁은 화면에서 고른 메뉴가 가려지지 않게 한다
  useEffect(() => {
    const box = list.current;
    const a = box?.querySelector<HTMLElement>('[aria-current]');
    if (box && a) box.scrollLeft = a.offsetLeft - box.offsetLeft - 40;
  }, [tab]);
  return (
    <nav className="tabs" aria-label="화면">
      <p className="site">로아 스펙업 추천</p>
      <div className="in" ref={list}>
        {TABS.map(([id, name]) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>
            {name}{id === 'up' && planned > 0 && <small> {planned}</small>}
          </a>
        ))}
      </div>
    </nav>
  );
}
