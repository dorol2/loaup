// 공식 API와 중계 서버 호출, 받은 값 잠깐 저장하기
import * as store from '../store';

const API = 'https://developer-lostark.game.onstove.com';
/** 키 없이 조회할 때 쓰는 중계 서버(server/). 배포할 때 정하고, 없으면 각자 키를 써야 한다 */
export const PROXY = ((import.meta.env.VITE_API_PROXY as string | undefined) ?? '').trim().replace(/\/+$/, '');
export const PRICE_TTL = 10 * 60_000;

export class HttpError extends Error {}

/** key가 비어 있으면 중계 서버로 보낸다 */
export async function call<T>(key: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch((key ? API : PROXY) + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { accept: 'application/json', ...(key ? { authorization: 'bearer ' + key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('API에 연결하지 못했습니다. 네트워크나 광고 차단 확장 프로그램을 확인하세요.');
  }
  // 502는 항목 하나만 실패한 것일 수 있어 나머지는 보여준다
  if (!key && [401, 403, 502].includes(r.status)) throw new (r.status === 502 ? HttpError : Error)('조회 서버에 문제가 있습니다. 잠시 뒤 다시 시도하거나 내 API 키로 조회하세요.');
  if (!key && r.status === 429) throw new Error('지금 조회가 많습니다. 1분 뒤 다시 시도하거나 내 API 키로 조회하세요.');
  if (r.status === 401 || r.status === 403) throw new Error('API 키가 거부됐습니다. 키를 삭제하고 다시 등록하세요.');
  if (r.status === 429) throw new Error('분당 호출 한도를 넘었습니다. 1분 뒤 다시 시도하세요.');
  if (r.status === 503) throw new Error('로스트아크 API가 점검 중입니다.');
  if (!r.ok) throw new HttpError(`API 오류입니다. (HTTP ${r.status})`);
  return r.json();
}

export interface Cached<T> { at: number; data: T }

export async function cached<T>(name: store.Key, ttl: number, force: boolean, load: () => Promise<T>): Promise<Cached<T>> {
  const hit = store.get<Cached<T>>(name);
  if (!force && hit && Date.now() - hit.at < ttl) return hit;
  const fresh = { at: Date.now(), data: await load() };
  store.set(name, fresh);
  return fresh;
}
