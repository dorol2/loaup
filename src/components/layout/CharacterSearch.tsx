import { useEffect, useState } from 'react';
import type { AppModel } from '../../useApp';

/** 모든 탭 위에 있는 캐릭터 조회 칸 */
export function CharacterSearch({ app }: { app: AppModel }) {
  const { busy, loadedName } = app;
  const [name, setName] = useState(loadedName);
  useEffect(() => setName(loadedName), [loadedName]); // 원정대에서 바꿔도 따라간다
  return (
    <form
      id="charform" role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (name.trim()) void app.loadCharacter(name.trim());
        else app.setMessage({ text: '캐릭터 이름을 입력하세요.', error: true });
      }}
    >
      <input
        id="char" aria-label="캐릭터 이름" placeholder="캐릭터 이름" autoComplete="off" enterKeyHint="search" maxLength={20}
        value={name} onChange={(e) => setName(e.target.value)}
      />
      <button id="load" className="primary" disabled={busy}>불러오기</button>
    </form>
  );
}

/** 즐겨찾기와 최근에 본 캐릭터. 별을 누르면 즐겨찾기에 넣거나 뺀다 */
export function People({ app }: { app: AppModel }) {
  const { people, busy, loadedName, state } = app;
  if (!people.length) return null;
  return (
    <ul id="people" aria-label="즐겨찾기와 최근에 본 캐릭터">
      {people.map((x) => (
        <li key={x.name} aria-current={(x.name === loadedName && !state.h.demo) || undefined}>
          <button type="button" className="star" aria-pressed={x.fav} aria-label={`${x.name} 즐겨찾기`} onClick={() => app.toggleFavorite(x.name)}>{x.fav ? '★' : '☆'}</button>
          <button type="button" className="who" disabled={busy} onClick={() => void app.loadCharacter(x.name)}>{x.name}</button>
        </li>
      ))}
    </ul>
  );
}

/** 불러오기 결과. 조회 칸 바로 아래에 둔다. detail은 못 읽은 응답 복사까지 보일 때 */
export function LoadMessage({ app, detail }: { app: AppModel; detail: boolean }) {
  const { message, state } = app;
  const text = message.text || (state.h.demo && app.canLoad ? '지금은 예시입니다. 캐릭터 이름을 넣고 불러오세요.' : '');
  return (
    <div id="msg" role="status">
      {text && <p className={message.error ? 'error' : ''}>{text}</p>}
      {message.warning && <p>{message.warning}</p>}
      {detail && app.unread.length > 0 && <button type="button" id="raw" onClick={() => void app.copyUnread()}>못 읽은 응답 복사</button>}
    </div>
  );
}
