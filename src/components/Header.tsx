import { useEffect, useRef, useState } from 'react';
import { expectedPower } from '../lib/recommend';
import { isEdited } from '../lib/state';
import type { AppModel } from '../useApp';
import { CharacterSearch, LoadMessage, People } from './CharacterSearch';
import { JobMark, PowerGain, round } from './fields';

export const TABS = [['me', '내 캐릭터'], ['up', '추천'], ['infuse', '마력 주입'], ['refine', '재련'], ['table', '수치표'], ['roster', '원정대']] as const;
export type Tab = (typeof TABS)[number][0] | 'market';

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

/** 맨 위 메뉴 버튼과 왼쪽에서 열리는 메뉴. 캐릭터는 마지막에 보던 탭으로 돌아간다 */
export function Side({ tab }: { tab: Tab }) {
  const [last, setLast] = useState<Tab>('me');
  const box = useRef<HTMLDialogElement>(null);
  if (tab !== 'market' && tab !== last) setLast(tab);
  const links = [[last, '캐릭터 확인', tab !== 'market'], ['market', '거래소 검색', tab === 'market']] as const;
  const close = () => box.current?.close();
  return (
    <div className="topbar">
      <button type="button" className="menu" aria-haspopup="dialog" onClick={() => box.current?.showModal()}>
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        메뉴
      </button>
      {/* 바깥(배경)을 누르면 dialog 자신이 눌린 것으로 온다 */}
      <dialog ref={box} className="side" aria-label="메뉴" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <nav>
          <button type="button" className="menu" onClick={close}>닫기</button>
          {links.map(([id, name, on]) => <a key={name} href={`#${id}`} aria-current={on ? 'page' : undefined} onClick={close}>{name}</a>)}
        </nav>
      </dialog>
    </div>
  );
}
