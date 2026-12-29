import { useDeferredValue } from 'react';
import { BudgetPlan } from './components/BudgetPlan';
import { Candidates } from './components/Candidates';
import { CharacterStatus } from './components/CharacterStatus';
import { GoalTable } from './components/GoalTable';
import { InfusionDetail } from './components/InfusionDetail';
import { Loader } from './components/Loader';
import { Notes } from './components/Notes';
import { OptionTables } from './components/OptionTables';
import { ScrollCompare } from './components/ScrollCompare';
import { Settings } from './components/Settings';
import { useApp } from './useApp';

export function App() {
  const app = useApp();
  // 입력은 바로 보여주고, 무거운 계산은 한 박자 늦게 따라간다
  const st = useDeferredValue(app.state);
  return (
    <>
      <CharacterStatus app={app}>
        <Loader app={app} />
      </CharacterStatus>
      <Candidates st={st} update={app.update} />
      <OptionTables env={st.e} />
      <InfusionDetail st={st} input={app.state} update={app.update} />
      <Settings env={app.state.e} update={app.update} />
      <BudgetPlan st={st} input={app.state} update={app.update} />
      <GoalTable st={st} input={app.state} update={app.update} />
      <ScrollCompare st={st} input={app.state} update={app.update} />
      <Notes />
    </>
  );
}
