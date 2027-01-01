import { useCallback, useEffect, useRef, useState } from 'react';
import { applyCharacter, fetchCharacter, fetchPowers, fetchRoster } from './lib/api/character';
import { PROXY } from './lib/api/http';
import { fetchCategories, searchItems, type MarketSort } from './lib/api/market';
import { applyCorePrices, applyMaterials, applyScrolls, fetchCorePrices, fetchMarket, fetchMaterials, fetchScrolls } from './lib/api/prices';
import { clock } from './lib/format';
import { isEdited, loadState, memoOf, withMemo } from './lib/state';
import { loadPeople, savePeople, toggleFavorite, visit } from './lib/people';
import * as store from './lib/store';
import type { AppState, CharacterMemo, RosterMember } from './lib/types';

export type Update = (f: (st: AppState) => AppState) => void;
export interface Message { text: string; warning?: string; error?: boolean }

const errorText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.');

export function useApp() {
  const [state, setState] = useState(loadState);
  const latest = useRef(state); // 비동기 작업이 끝났을 때 최신 상태에 이어 붙이기 위해 둔다
  const [key, setKey] = useState(() => store.get<string>(store.KEY.apiKey) ?? '');
  const [loadedName, setLoadedName] = useState(() => store.get<string>(store.KEY.lastCharacter) ?? '');
  const [message, setMessage] = useState<Message>({ text: '' });
  const [unread, setUnread] = useState<unknown[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>(() => store.get<{ data: RosterMember[] }>(store.KEY.roster)?.data ?? []);
  const [powers, setPowers] = useState<Record<string, number>>({});
  const [powerNote, setPowerNote] = useState('');
  const [people, setPeople] = useState(loadPeople);
  useEffect(() => savePeople(people), [people]);
  const readingPowers = useRef(false);
  const [busy, setBusy] = useState(false);

  const update = useCallback<Update>((f) => {
    latest.current = f(latest.current);
    store.set(store.KEY.state, latest.current);
    setState(latest.current);
  }, []);

  /** name이 있으면 캐릭터와 시세를, 없으면 시세만 불러온다 */
  const load = useCallback(
    async (apiKey: string, name: string | null, force: boolean) => {
      if (!apiKey && !PROXY) return;
      setBusy(true);
      setMessage({ text: '불러오는 중…' });
      const done: string[] = [];
      const errors = new Set<string>();
      let warning = '';
      if (name)
        try {
          const { at, data } = await fetchCharacter(apiKey, name, force);
          const before = latest.current;
          const previous = store.get<string>(store.KEY.lastCharacter);
          const switched = !!previous && previous !== name && !before.h.demo;
          if (switched) store.set(store.KEY_OF.memo(previous), memoOf(before));
          const r = applyCharacter(before, data, previous === name);
          update(() => (switched ? withMemo(r.state, store.get<CharacterMemo>(store.KEY_OF.memo(name))) : r.state));
          store.set(store.KEY.lastCharacter, name);
          store.prune('char', store.KEY_OF.character(name));
          setPeople((list) => visit(list, name));
          setLoadedName(name);
          setUnread(r.unread);
          done.push(`캐릭터 ${clock(at)} 기준.`);
          if (r.missing.length) warning = `못 읽은 항목: ${r.missing.join(', ')}. 직접 고치기로 넣을 수 있습니다.`;
          try {
            setRoster(await fetchRoster(apiKey, name));
          } catch {
            done.push('원정대 목록은 불러오지 못했습니다.');
          }
        } catch (e) {
          errors.add(errorText(e));
        }
      try {
        const { at, data } = await fetchCorePrices(apiKey, force);
        update((st) => applyCorePrices(st, data));
        done.push(`시세 ${clock(at)} 기준.`);
      } catch (e) {
        errors.add(errorText(e));
      }
      try {
        const { data } = await fetchMarket(apiKey, latest.current.h.eng, force);
        update((st) => ({ ...st, h: { ...st.h, m: data } }));
        if (!Object.keys(data.gem).length && !Object.keys(data.book).length) done.push('보석과 각인서 시세는 찾지 못했습니다.');
      } catch (e) {
        errors.add(errorText(e));
      }
      try {
        const { data } = await fetchMaterials(apiKey, force);
        update((st) => applyMaterials(st, data));
        if (data.some((x) => !x)) done.push('재련 재료 일부는 시세를 찾지 못해 넣어 둔 값을 씁니다.');
      } catch (e) {
        errors.add(errorText(e));
      }
      try {
        const { data } = await fetchScrolls(apiKey, force);
        update((st) => applyScrolls(st, data));
      } catch (e) {
        errors.add(errorText(e));
      }
      setMessage({ text: [...done, ...errors].join(' '), warning, error: errors.size > 0 });
      setBusy(false);
    },
    [update],
  );

  const loadPowers = useCallback(
    async (force: boolean) => {
      if (!(key || PROXY) || !roster.length || readingPowers.current) return;
      readingPowers.current = true;
      setPowerNote('전투력을 불러오는 중…');
      try {
        await fetchPowers(key, roster.map((x) => x.name), force, setPowers);
        setPowerNote('');
      } catch (e) {
        setPowerNote(errorText(e));
      }
      readingPowers.current = false;
    },
    [key, roster],
  );

  // 처음 열 때 한 번. 고친 값이 있으면 캐릭터는 덮어쓰지 않고 시세만 갱신한다
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if ((key || PROXY) && loadedName) void load(key, isEdited(latest.current) ? null : loadedName, false);
  }, [key, loadedName, load]);

  const saveKey = (raw: string): boolean => {
    const v = raw.trim().replace(/^bearer\s+/i, '').replace(/\s/g, '');
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(v)) {
      setMessage({ text: '키 형식이 아닙니다. 점(.)으로 나뉜 긴 문자열 전체를 붙여넣으세요.', error: true });
      return false;
    }
    const saved = store.set(store.KEY.apiKey, v);
    setKey(v);
    setMessage({ text: saved ? '키를 저장했습니다. 캐릭터 이름을 넣고 불러오세요.' : '브라우저가 저장을 막아 이 탭에서만 키를 씁니다.' });
    return true;
  };

  const forgetKey = () => {
    store.remove(store.KEY.apiKey);
    setKey('');
    setMessage({ text: '키를 삭제했습니다.' });
  };

  const copyUnread = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(unread, null, 1));
      setMessage({ text: '복사했습니다. API 키는 들어 있지 않습니다.' });
    } catch {
      setMessage({ text: '복사하지 못했습니다.', error: true });
    }
  };

  return {
    state, update, message, setMessage, busy, unread, roster, powers, powerNote, loadPowers, hasKey: !!key, canLoad: !!(key || PROXY), loadedName, saveKey, forgetKey, copyUnread,
    people, toggleFavorite: (name: string) => setPeople((list) => toggleFavorite(list, name)),
    marketCategories: useCallback(() => fetchCategories(key), [key]),
    searchMarket: useCallback((codes: number[], name: string, sort: MarketSort, page: number, size?: number) => searchItems(key, codes, name, sort, page, size), [key]),
    loadCharacter: (name: string) => load(key, name, true),
    loadPrices: (force = true) => load(key, null, force),
  };
}

export type AppModel = ReturnType<typeof useApp>;
