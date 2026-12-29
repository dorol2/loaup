import { useState } from 'react';
import type { AppModel } from '../useApp';

export function Loader({ app }: { app: AppModel }) {
  const [keyText, setKeyText] = useState('');
  const [name, setName] = useState(app.loadedName);
  const { message, busy } = app;
  const keyForm = (
    <form
      id="keyform"
      onSubmit={(e) => {
        e.preventDefault();
        if (app.saveKey(keyText)) setKeyText('');
      }}
    >
      <label>
        내 오픈 API 키
        <input
          id="key" type="password" autoComplete="off" spellCheck={false} placeholder="발급받은 JWT 붙여넣기"
          value={keyText} onChange={(e) => setKeyText(e.target.value)}
        />
      </label>
      <div className="btns"><button>이 브라우저에 저장</button></div>
    </form>
  );
  return (
    <div className="loader">
      {app.canLoad ? (
        <form
          id="charform"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void app.loadCharacter(name.trim());
            else app.setMessage({ text: '캐릭터 이름을 입력하세요.', error: true });
          }}
        >
          <label>
            캐릭터 이름
            <input id="char" autoComplete="off" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="btns">
            <button id="load" disabled={busy}>불러오기</button>
            <button type="button" disabled={busy} onClick={() => void app.loadPrices()}>시세만 갱신</button>
            {app.hasKey && <button type="button" id="forget" onClick={app.forgetKey}>키 삭제</button>}
          </div>
        </form>
      ) : (
        keyForm
      )}
      <div id="msg" role="status">
        {message.text && <p className={message.error ? 'error' : ''}>{message.text}</p>}
        {message.warning && <p className="warn">{message.warning}</p>}
      </div>
      {app.unread.length > 0 && (
        <div className="btns"><button type="button" id="raw" onClick={() => void app.copyUnread()}>못 읽은 응답 복사</button></div>
      )}
      {app.canLoad && !app.hasKey && (
        <details className="note" id="ownkey">
          <summary>내 API 키로 조회하기</summary>
          <p>키가 없어도 조회할 수 있지만, 여러 사람이 한도를 나눠 쓰기 때문에 막힐 때가 있습니다. 자기 키를 넣으면 공용 서버를 거치지 않고 공식 API로 바로 조회합니다.</p>
          {keyForm}
        </details>
      )}
      <details className="note">
        <summary>키는 어디에 저장되나요?</summary>
        <p>
          이 브라우저의 localStorage에만 저장되고, 로스트아크 공식 API로만 전송됩니다. 다른 기기나 브라우저에서는 다시 등록해야 합니다.
          공용 PC에서는 쓴 뒤 키를 삭제하세요. 키는{' '}
          <a href="https://developer-lostark.game.onstove.com/" target="_blank" rel="noopener noreferrer">로스트아크 개발자 포털</a>에서 발급받습니다.
        </p>
      </details>
    </div>
  );
}
