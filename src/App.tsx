import { useDeferredValue, useEffect, useState } from 'react';
import { ApiKey } from './components/ApiKey';
import { BudgetPlan } from './components/BudgetPlan';
import { Calibration } from './components/Calibration';
import { Candidates } from './components/Candidates';
import { CharacterStatus } from './components/CharacterStatus';
import { EffectSummary } from './components/EffectSummary';
import { GemCompare } from './components/GemCompare';
import { GoalTable } from './components/GoalTable';
import { Header, Screens, TABS, type Tab } from './components/Header';
import { InfusionDetail } from './components/InfusionDetail';
import { MarketSearch } from './components/MarketSearch';
import { Notes } from './components/Notes';
import { OptionTables } from './components/OptionTables';
import { Plan } from './components/Plan';
import { PolishTable } from './components/PolishTable';
import { RefineDetail } from './components/RefineDetail';
import { RefineSettings } from './components/RefineSettings';
import { Roster } from './components/Roster';
import { RoutePlan } from './components/RoutePlan';
import { ScrollCompare } from './components/ScrollCompare';
import { SpendPlan } from './components/SpendPlan';
import { Settings } from './components/Settings';
import { marginal } from './lib/power';
import { useApp } from './useApp';

const currentTab = (): Tab => location.hash === '#market' ? 'market' : TABS.find(([id]) => '#' + id === location.hash)?.[0] ?? 'me';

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
      {tab !== 'market' && <Header app={app} tab={tab} />}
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
          <RoutePlan st={st} update={update} />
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
