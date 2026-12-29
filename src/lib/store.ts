// localStorage 접근. 시크릿 모드 등에서 막혀도 화면은 동작해야 한다
const PREFIX = 'loa-infuse:';

export function get<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export function set(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
}

/** prefix로 시작하는 항목을 keep만 남기고 지운다 */
export function prune(prefix: string, keep: string) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX + prefix) && k !== PREFIX + keep) localStorage.removeItem(k);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
}
