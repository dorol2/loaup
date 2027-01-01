import { useEffect } from 'react';
import { nf } from '../../lib/format';
import type { AppModel } from '../../useApp';
import { JobMark, Section } from '../fields';

/** 원정대 캐릭터의 아이템 레벨과 전투력. 고르면 그 캐릭터를 불러온다 */
export function Roster({ app }: { app: AppModel }) {
  const { roster, powers, powerNote, loadedName, busy, loadPowers } = app;
  useEffect(() => void loadPowers(false), [loadPowers]);

  const me = roster.find((x) => x.name === loadedName);
  if (!app.canLoad || !me)
    return (
      <Section title="원정대">
        <p>내 캐릭터 탭에서 캐릭터를 불러오면 같은 원정대 캐릭터가 여기에 나옵니다.</p>
      </Section>
    );

  // 지금 서버를 먼저, 그 안에서는 아이템 레벨 순
  const servers = [...new Set([me.server, ...roster.map((x) => x.server)])];
  const pick = async (name: string) => {
    location.hash = 'me';
    await app.loadCharacter(name);
  };
  return (
    <Section title={`원정대 ${roster.length}명`} note="아이템 레벨이 높은 순입니다. 전투력은 캐릭터마다 따로 불러와 30분 동안 저장합니다.">
      <div className="btns">
        <button type="button" id="powers" disabled={!!powerNote.endsWith('…')} onClick={() => void loadPowers(true)}>전투력 새로 불러오기</button>
      </div>
      <p className="note" role="status" id="powernote">{powerNote}</p>
      {servers.map((server) => (
        <div key={server}>
          <h3>{server}</h3>
          <table className="members">
            <thead><tr><th>캐릭터</th><th>아이템 레벨</th><th>전투력</th><th><span className="sr">불러오기</span></th></tr></thead>
            <tbody>
              {roster.filter((x) => x.server === server).map((x) => (
                <tr key={x.name} aria-current={x === me || undefined}>
                  <td><JobMark job={x.job} /><b>{x.name}</b></td>
                  <td>{nf.format(x.itemLevel)}</td>
                  <td>{powers[x.name] ? <b>{nf.format(powers[x.name])}</b> : '–'}</td>
                  <td className="act">
                    {x === me ? <span className="note">보는 중</span> : <button type="button" disabled={busy} aria-label={`${x.name} 불러오기`} onClick={() => void pick(x.name)}>보기</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </Section>
  );
}
