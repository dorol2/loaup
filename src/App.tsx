import { useDeferredValue, useEffect, useState } from 'react';
import { ApiKey } from './components/me/ApiKey';
import { BudgetPlan } from './components/infuse/BudgetPlan';
import { Calibration } from './components/up/Calibration';
import { Candidates } from './components/up/Candidates';
import { CharacterStatus } from './components/me/CharacterStatus';
import { EffectSummary } from './components/me/EffectSummary';
import { GemCompare } from './components/up/GemCompare';
import { GoalTable } from './components/infuse/GoalTable';
import { Compass } from './components/compass/Compass';
import { Header, SCREENS, Screens, TABS, isScreen, type Tab } from './components/layout/Header';
import { InfusionDetail } from './components/infuse/InfusionDetail';
import { MarketSearch } from './components/market/MarketSearch';
import { Notes } from './components/table/Notes';
import { OptionTables } from './components/table/OptionTables';
import { Plan } from './components/up/Plan';
import { PolishTable } from './components/up/PolishTable';
import { RefineDetail } from './components/refine/RefineDetail';
import { RefineSettings } from './components/refine/RefineSettings';
import { Roster } from './components/roster/Roster';
import { ScrollCompare } from './components/infuse/ScrollCompare';
import { SpendPlan } from './components/up/SpendPlan';
import { Settings } from './components/me/Settings';
import { marginal } from './lib/power';
import { useApp } from './useApp';

const currentTab = (): Tab => [...TABS, ...SCREENS].find(([id]) => '#' + id === location.hash)?.[0] ?? 'me';

function useTab(): Tab {
  const [tab, setTab] = useState(currentTab);
  useEffect(() => {
    const change = () => {
      setTab(currentTab());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return tab;
}

export function App() {
  const app = useApp();
  const tab = useTab();
  // 입력은 바로 보여주고, 무거운 계산은 한 박자 늦게 따라간다
  const st = useDeferredValue(app.state);
  const { update } = app;
  return (
    <>
      <Screens tab={tab} />
      {!isScreen(tab) && <Header app={app} tab={tab} />}
      {/* 고치는 중인 내용이 탭을 옮겨도 남도록 숨기기만 한다 */}
      <main hidden={tab !== 'me'}>
        <CharacterStatus app={app}>
          {!app.canLoad && <ApiKey app={app} />}
        </CharacterStatus>
        <EffectSummary st={st} />
        <Settings app={app} />
      </main>
      {tab === 'up' && (
        <main>
          <Plan st={app.state} update={update} />
          <SpendPlan st={st} input={app.state} update={update} />
          <Candidates st={st} input={app.state} update={update} />
          <GemCompare st={st} update={update} />
          <PolishTable st={st} />
          <Calibration st={st} update={update} />
        </main>
      )}
      {tab === 'infuse' && (
        <main>
          <InfusionDetail st={st} input={app.state} update={update} />
          <BudgetPlan st={st} input={app.state} update={update} />
          <GoalTable st={st} input={app.state} update={update} />
          <ScrollCompare st={st} />
        </main>
      )}
      {tab === 'refine' && (
        <main>
          <RefineDetail st={st} input={app.state} update={update} />
          <RefineSettings state={app.state} update={update} />
        </main>
      )}
      {/* 보상은 캐릭터마다 따로라 캐릭터가 바뀌면 새로 연다 */}
      {tab === 'compass' && <main><Compass key={app.loadedName} st={st} name={app.state.h.demo ? '' : app.loadedName} /></main>}
      {tab === 'roster' && <main><Roster app={app} /></main>}
      {/* 다른 탭에 다녀와도 검색 결과가 남는다 */}
      <main hidden={tab !== 'market'}><MarketSearch app={app} active={tab === 'market'} /></main>
      {tab === 'table' && (
        <main>
          <OptionTables env={marginal(st)} cp={st.h.cp} sup={st.h.sup} />
          <Notes />
        </main>
      )}
    </>
  );
}
