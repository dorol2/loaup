import * as store from './store';

/** 불러온 적이 있는 캐릭터. 이 브라우저에만 저장한다 */
export interface Person { name: string; fav: boolean }

const RECENT = 5;

/** 즐겨찾기를 앞에 두고, 즐겨찾기가 아닌 것은 최근 다섯 명만 남긴다 */
const tidy = (list: Person[]) => [...list.filter((x) => x.fav), ...list.filter((x) => !x.fav).slice(0, RECENT)];

/** 방금 불러온 캐릭터를 최근 목록 맨 앞에 둔다. 즐겨찾기는 순서를 그대로 둔다 */
export const visit = (list: Person[], name: string) =>
  list.some((x) => x.name === name && x.fav) ? list : tidy([{ name, fav: false }, ...list.filter((x) => x.name !== name)]);

export const toggleFavorite = (list: Person[], name: string) => {
  const was = list.find((x) => x.name === name)?.fav;
  const rest = list.filter((x) => x.name !== name);
  return was
    ? tidy([{ name, fav: false }, ...rest])
    : [...rest.filter((x) => x.fav), { name, fav: true }, ...rest.filter((x) => !x.fav)];
};

export const loadPeople = (): Person[] => store.get<Person[]>(store.KEY.people) ?? [];
export const savePeople = (list: Person[]) => void store.set(store.KEY.people, list);
