import { Fragment, useEffect, useRef, useState } from 'react';
import { fetchTracked, itemId, MARKET_SORTS, SEARCH_ROWS, type MarketCategory, type MarketRow, type MarketSort, type SearchResult } from '../../lib/api/market';
import { addSearch, loadItems, loadSearches, loadShown, MAX_ITEMS, refreshed, saveItems, saveSearches, saveShown, toggleItem } from '../../lib/market';
import { nf } from '../../lib/format';
import type { AppModel } from '../../useApp';
import { Section, Select } from '../fields';
import { ItemIcon } from '../ItemIcon';
import { PriceHistory } from './PriceHistory';
import { RecentSearch } from './RecentSearch';

interface Query { codes: number[]; name: string; sort: MarketSort; page: number }
type Result = SearchResult & { q: Query }

const price = (n: number) => (n > 0 ? nf.format(n) : '–');
const FRESH = 10 * 60_000; // 중계 서버가 거래소 결과를 다시 쓰는 시간
const errorText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.');

function ItemRow({ row: x, fav, tracked, open, onOpen, onStar }: {
  row: MarketRow; fav: boolean; tracked: boolean; open: boolean; onOpen: () => void; onStar: () => void;
}) {
  return (
    <Fragment>
      <tr className={tracked ? 'can' : undefined} onClick={tracked ? onOpen : undefined}>
        <td className="name">
          <div className="item">
            <button type="button" className="star" aria-pressed={fav} aria-label={`${x.name} 즐겨찾기`} onClick={(e) => { e.stopPropagation(); onStar(); }}>{fav ? '★' : '☆'}</button>
            <ItemIcon src={x.icon} item={itemId(x)} name={x.name} grade={x.grade} />
            <span>{tracked ? <button type="button" className="open" aria-expanded={open} onClick={(e) => { e.stopPropagation(); onOpen(); }}>{x.name}</button> : <b>{x.name}</b>}<br /><span className="note">{[x.grade, x.bundle > 1 && `${x.bundle}개 묶음`, x.left != null && x.left >= 0 && `거래 ${x.left}회 남음`].filter(Boolean).join(' · ')}</span></span>
          </div>
        </td>
        <td>{x.min > 0 ? <b>{nf.format(x.min)}</b> : <span className="note">매물 없음</span>}</td>
        <td>{price(x.recent)}</td>
        <td>{price(x.yesterday)}</td>
      </tr>
      {open && <tr className="detail"><td colSpan={4}><PriceHistory name={x.name} now={x.min} /></td></tr>}
    </Fragment>
  );
}

/** "1,234개 찾음, 101~200번째" */
function found({ q, rows, total, pages, missing }: Result): string {
  const from = (q.page - 1) * SEARCH_ROWS;
  return `${nf.format(total)}개 찾음` + (pages > 1 && rows.length ? `, ${nf.format(from + 1)}~${nf.format(from + rows.length)}번째` : '')
    + (missing ? '. 조회가 많아 일부만 불러왔습니다. 1분 뒤 다시 검색하세요.' : '');
}

const HEAD = <thead><tr><th>물건</th><th>최저가</th><th>최근 거래</th><th>전일 평균</th></tr></thead>;

/** 거래소 시세 검색 */
export function MarketSearch({ app, active }: { app: AppModel; active: boolean }) {
  const { canLoad, marketCategories, searchMarket } = app;
  const [cats, setCats] = useState<MarketCategory[]>([]);
  const [code, setCode] = useState(0); // 0은 전체
  const [name, setName] = useState('');
  const [sort, setSort] = useState<MarketSort>('CURRENT_MIN_PRICE ASC');
  const [result, setResult] = useState<Result | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracked, setTracked] = useState<string[]>([]);
  const [open, setOpen] = useState(''); // 기록을 펼친 물건
  const [items, setItems] = useState(loadItems); // 즐겨찾는 물건
  const [recent, setRecent] = useState(loadSearches); // 최근 검색
  const [shown, setShown] = useState(loadShown); // 즐겨찾기를 펼칠지 직접 고른 것
  const [itemNote, setItemNote] = useState('');
  const [reading, setReading] = useState(false);
  const itemsAt = useRef(0); // 즐겨찾기 시세를 마지막으로 다시 찾은 때
  const top = useRef<HTMLParagraphElement>(null); // 쪽을 넘기면 결과의 처음으로 간다
  const turn = useRef(0); // 늦게 온 앞 검색이 새 결과를 덮지 않게 한다

  useEffect(() => {
    if (!active || !canLoad || cats.length) return;
    let alive = true;
    marketCategories().then((c) => alive && setCats(c), (e: unknown) => alive && setNote(errorText(e)));
    return () => { alive = false; };
  }, [active, canLoad, cats.length, marketCategories]);

  useEffect(() => {
    if (active) void fetchTracked().then((list) => setTracked(list.map((x) => x.name)));
  }, [active]);

  useEffect(() => saveItems(items), [items]);
  useEffect(() => saveSearches(recent), [recent]);

  useEffect(() => {
    if (!active || !canLoad || !items.length || Date.now() - itemsAt.current < FRESH) return;
    itemsAt.current = Date.now();
    setReading(true);
    void Promise.allSettled(items.map(async (x) => refreshed(x, (await searchMarket([x.code], x.name, 'CURRENT_MIN_PRICE ASC', 1, 10)).rows))).then((all) => {
      const now = new Map(all.flatMap((r) => (r.status === 'fulfilled' ? [[r.value.id, r.value] as const] : [])));
      setItems((list) => list.map((x) => now.get(x.id) ?? x)); // 그사이 넣거나 뺀 것은 그대로 둔다
      const failed = all.length - now.size;
      if (failed) itemsAt.current = 0; // 탭에 다시 오면 또 찾는다
      setItemNote(failed ? `${failed}개는 시세를 새로 불러오지 못해 마지막으로 본 값입니다.` : '');
      setReading(false);
    });
  }, [active, canLoad, items, searchMarket]);

  const star = (x: MarketRow) => {
    const next = toggleItem(items, x);
    setItemNote(next === items ? `즐겨찾기는 ${MAX_ITEMS}개까지 넣을 수 있습니다.` : '');
    if (!items.length) itemsAt.current = Date.now(); // 방금 찾은 시세라 다시 찾지 않는다
    setItems(next);
  };
  const rowIn = (table: string) => (x: MarketRow) => {
    const id = table + x.id;
    return (
      <ItemRow
        key={x.id} row={x} fav={items.some((y) => y.id === x.id)} tracked={tracked.includes(x.name)}
        open={open === id} onOpen={() => setOpen(open === id ? '' : id)} onStar={() => star(x)}
      />
    );
  };
  const row = rowIn('');
  const showItems = shown ?? !result; // 고른 적이 없으면 검색 결과가 바로 보이게 접는다

  const run = async (q: Query) => {
    const mine = ++turn.current;
    setBusy(true);
    setNote('찾는 중…');
    try {
      const r = await searchMarket(q.codes, q.name, q.sort, q.page);
      if (mine !== turn.current) return;
      setResult({ q, ...r });
      if (q.name && r.total) setRecent((list) => addSearch(list, q.name)); // 없는 이름은 남기지 않는다
      setOpen('');
      setNote('');
      if (result && q.page !== result.q.page && q.page + result.q.page > 2) top.current?.scrollIntoView({ block: 'start' });
    } catch (e) {
      if (mine === turn.current) setNote(errorText(e));
    }
    if (mine === turn.current) setBusy(false);
  };
  const search = (over: { code?: number; sort?: MarketSort; name?: string } = {}) => {
    const c = over.code ?? code;
    const text = (over.name ?? name).trim();
    if (!c && !text) { setNote('이름을 넣거나 분류를 고르세요.'); return; }
    void run({ codes: c ? [c] : cats.map((x) => x.code), name: text, sort: over.sort ?? sort, page: 1 });
  };

  if (!canLoad) return <Section title="거래소 검색"><p>내 캐릭터 탭에서 API 키를 넣으면 검색할 수 있습니다.</p></Section>;
  return (
    <Section title="거래소 검색" note="지금 거래소에 올라온 최저가를 찾습니다. 시세는 최대 10분 늦을 수 있습니다. 경매장은 2부에서 없어져 보석도 거래소에서 거래합니다. 별을 누르면 즐겨찾기에 넣어 다음에 바로 볼 수 있습니다. 그림에 마우스를 올리거나 누르면 물건 설명이 나옵니다.">
      <form className="market" role="search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <RecentSearch
          name={name} recent={recent} onName={setName}
          onPick={(x) => { setName(x); setCode(0); search({ name: x, code: 0 }); }}
          onForget={(x) => setRecent((list) => (x == null ? [] : list.filter((y) => y !== x)))}
        />
        <label>분류
          <select id="m-cat" value={code} onChange={(e) => { setCode(+e.target.value); if (+e.target.value) search({ code: +e.target.value }); }}>
            <option value={0}>전체</option>
            {cats.map((c) => (c.subs.length ? (
              <optgroup key={c.code} label={c.name}>
                <option value={c.code}>{c.name} 전체</option>
                {c.subs.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </optgroup>
            ) : <option key={c.code} value={c.code}>{c.name}</option>))}
          </select>
        </label>
        <label>정렬<Select id="m-sort" value={sort} options={MARKET_SORTS} onPick={(v) => { setSort(v as MarketSort); if (result) search({ sort: v as MarketSort }); }} /></label>
        <button className="primary" disabled={busy || !cats.length}>검색</button>
      </form>
      {items.length > 0 && (
        <div id="m-fav">
          <h3><button type="button" aria-expanded={showItems} onClick={() => { setShown(!showItems); saveShown(!showItems); }}>즐겨찾기 {items.length}개 <i>{showItems ? '접기' : '펼치기'}</i></button></h3>
          {showItems && <div className="scroll"><table>{HEAD}<tbody aria-busy={reading}>{items.map(rowIn('fav:'))}</tbody></table></div>}
        </div>
      )}
      {itemNote && <p className="note" role="status" id="m-favnote">{itemNote}</p>}
      <p className="note" role="status" id="m-note" ref={top}>{note || (result && (result.total ? found(result) : '찾은 물건이 없습니다. 이름을 줄이거나 분류를 바꿔 보세요.'))}</p>
      {result?.rows.some((x) => tracked.includes(x.name)) && <p className="note">밑줄이 있는 물건을 누르면 그동안의 시세가 그래프와 표로 나옵니다.</p>}
      {result && result.rows.length > 0 && (
        <div className="scroll">
          <table>
            {HEAD}
            <tbody id="m-rows" aria-busy={busy}>
              {result.rows.map(row)}
            </tbody>
          </table>
        </div>
      )}
      {result && result.pages > 1 && (
        <div className="btns pager">
          <button type="button" disabled={busy || result.q.page <= 1} onClick={() => void run({ ...result.q, page: result.q.page - 1 })}>이전</button>
          <span>{result.q.page} / {result.pages}</span>
          <button type="button" disabled={busy || result.q.page >= result.pages} onClick={() => void run({ ...result.q, page: result.q.page + 1 })}>다음</button>
        </div>
      )}
    </Section>
  );
}
