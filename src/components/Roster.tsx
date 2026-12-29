import { useState } from 'react';
import { nf } from '../lib/format';
import type { AppModel } from '../useApp';

const FIRST = 8;

/** 원정대 캐릭터 목록. 누르면 그 캐릭터를 불러온다 */
export function Roster({ app }: { app: AppModel }) {
  const [open, setOpen] = useState(false);
  const { roster, loadedName, busy } = app;
  const me = roster.find((x) => x.name === loadedName);
  if (!app.hasKey || !me || roster.length < 2) return null;

  // 지금 서버를 먼저, 그 안에서는 아이템 레벨 순
  const sorted = [...roster].sort((a, b) => +(b.server === me.server) - +(a.server === me.server) || a.server.localeCompare(b.server) || b.itemLevel - a.itemLevel);
  const shown = open ? sorted : sorted.filter((x, i) => i < FIRST || x === me);
  return (
    <div id="roster">
      <h3>원정대 캐릭터 {roster.length}명</h3>
      <div className="roster">
        {shown.map((x) => (
          <button
            key={x.server + x.name} type="button" disabled={busy} aria-current={x === me || undefined}
            onClick={() => x !== me && void app.loadCharacter(x.name)}
          >
            {x.name}
            <small>{[x.job, nf.format(x.itemLevel), x.server !== me.server && x.server].filter(Boolean).join(' · ')}</small>
          </button>
        ))}
        {sorted.length > FIRST && (
          <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '접기' : `${sorted.length - shown.length}명 더 보기`}
          </button>
        )}
      </div>
    </div>
  );
}
