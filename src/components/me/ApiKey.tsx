import { useState } from 'react';
import type { AppModel } from '../../useApp';

/** 공용 서버 대신 쓸 자기 키 */
export function ApiKey({ app }: { app: AppModel }) {
  const [keyText, setKeyText] = useState('');
  return (
    <div className="loader note" id="ownkey">
      {app.hasKey ? (
        <>
          <p>이 브라우저에 저장된 내 키로 조회하고 있습니다.</p>
          <div className="btns"><button type="button" id="forget" onClick={app.forgetKey}>키 삭제</button></div>
        </>
      ) : (
        <>
          {app.canLoad && <p>키가 없어도 조회할 수 있지만, 여러 사람이 한도를 나눠 쓰기 때문에 막힐 때가 있습니다. 자기 키를 넣으면 공용 서버를 거치지 않고 공식 API로 바로 조회합니다.</p>}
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
        </>
      )}
      <p className="prose">
        키는 이 브라우저의 localStorage에만 저장되고, 로스트아크 공식 API로만 전송됩니다. 다른 기기나 브라우저에서는 다시 등록해야 합니다.
        공용 PC에서는 쓴 뒤 키를 삭제하세요. 키는{' '}
        <a href="https://developer-lostark.game.onstove.com/" target="_blank" rel="noopener noreferrer">로스트아크 개발자 포털</a>에서 발급받습니다.
      </p>
    </div>
  );
}
