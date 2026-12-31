import { Fragment, useEffect, useRef, useState } from 'react';
import { fetchTracked, MARKET_SORTS, type MarketCategory, type MarketRow, type MarketSort } from '../lib/api';
import { nf } from '../lib/format';
import type { AppModel } from '../useApp';
import { Section, Select } from './fields';
import { PriceHistory } from './PriceHistory';

interface Query { codes: number[]; name: string; sort: MarketSort; page: number }
interface Result { q: Query; rows: MarketRow[]; total: number; more: boolean }

const price = (n: number) => (n > 0 ? nf.format(n) : '–');
const errorText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 났습니다.');

/** 거래소 시세 검색 */
export function MarketSearch({ app, active }: { app: AppModel; active: boolean }) {
  const { canLoad, marketCategories } = app;
  const [cats, setCats] = useState<MarketCategory[]>([]);
  const [code, setCode] = useState(0); // 0은 전체
  const [name, setName] = useState('');
  const [sort, setSort] = useState<MarketSort>('CURRENT_MIN_PRICE ASC');
  const [result, setResult] = useState<Result | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tracked, setTracked] = useState<string[]>([]);
  const [open, setOpen] = useState(''); // 기록을 펼친 물건
  const turn = useRef(0); // 늦게 온 앞 검색이 새 결과를 덮지 않게 한다

  useEffect(() => {
    if (!active || !canLoad || cats.length) return;
    let alive = true;
    marketCategories().then((c) => alive && setCats(c), (e: unknown) => alive && setNote(errorText(e)));
    return () => { alive = false; };
  }, [active, canLoad, cats.length, marketCategories]);

  useEffect(() => {
    if (active) void fetchTracked().then(setTracked);
  }, [active]);

  const run = async (q: Query) => {
    const mine = ++turn.current;
    setBusy(true);
    setNote('찾는 중…');
    try {
      const r = await app.searchMarket(q.codes, q.name, q.sort, q.page);
      if (mine !== turn.current) return;
      setResult({ q, ...r });
      setOpen('');
      setNote('');
    } catch (e) {
      if (mine === turn.current) setNote(errorText(e));
    }
    if (mine === turn.current) setBusy(false);
  };
  const search = (over: { code?: number; sort?: MarketSort } = {}) => {
    const c = over.code ?? code;
    const text = name.trim();
    if (!c && !text) { setNote('이름을 넣거나 분류를 고르세요.'); return; }
    void run({ codes: c ? [c] : cats.map((x) => x.code), name: text, sort: over.sort ?? sort, page: 1 });
  };

  if (!canLoad) return <Section title="거래소 검색"><p>내 캐릭터 탭에서 API 키를 넣으면 검색할 수 있습니다.</p></Section>;
  const one = result && result.q.codes.length === 1;
  const last = result ? Math.min(10, Math.ceil(result.total / 10)) : 1;
  return (
    <Section title="거래소 검색" note="지금 거래소에 올라온 최저가를 찾습니다. 시세는 최대 10분 늦을 수 있습니다. 경매장은 2부에서 없어져 보석도 거래소에서 거래합니다.">
      <form className="market" role="search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <label>이름<input id="m-name" value={name} maxLength={30} autoComplete="off" enterKeyHint="search" placeholder="예: 원한, 10레벨, 주문서" onChange={(e) => setName(e.target.value)} /></label>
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
      <p className="note" role="status" id="m-note">{note || (result && (result.total ? `${nf.format(result.total)}개 찾음${!one && result.more ? '. 전체에서는 분류마다 10개까지만 보여 줍니다. 분류를 고르면 더 볼 수 있습니다.' : ''}` : '찾은 물건이 없습니다. 이름을 줄이거나 분류를 바꿔 보세요.'))}</p>
      {result?.rows.some((x) => tracked.includes(x.name)) && <p className="note">밑줄이 있는 물건을 누르면 그동안의 시세가 그래프와 표로 나옵니다.</p>}
      {result && result.rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>물건</th><th>최저가</th><th>최근 거래</th><th>전일 평균</th></tr></thead>
            <tbody id="m-rows" aria-busy={busy}>
              {result.rows.map((x) => {
                const has = tracked.includes(x.name);
                const on = open === x.id;
                const flip = () => setOpen(on ? '' : x.id);
                return (
                <Fragment key={x.id}>
                <tr className={has ? 'can' : undefined} onClick={has ? flip : undefined}>
                  <td className="name">
                    <div className="item">
                      {x.icon && <img src={x.icon} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" data-g={x.grade} />}
                      <span>{has ? <button type="button" className="open" aria-expanded={on} onClick={(e) => { e.stopPropagation(); flip(); }}>{x.name}</button> : <b>{x.name}</b>}<br /><span className="note">{[x.grade, x.bundle > 1 && `${x.bundle}개 묶음`, x.left != null && x.left >= 0 && `거래 ${x.left}회 남음`].filter(Boolean).join(' · ')}</span></span>
                    </div>
                  </td>
                  <td>{x.min > 0 ? <b>{nf.format(x.min)}</b> : <span className="note">매물 없음</span>}</td>
                  <td>{price(x.recent)}</td>
                  <td>{price(x.yesterday)}</td>
                </tr>
                {on && <tr className="detail"><td colSpan={4}><PriceHistory name={x.name} now={x.min} /></td></tr>}
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {one && last > 1 && (
        <div className="btns pager">
          <button type="button" disabled={busy || result.q.page <= 1} onClick={() => void run({ ...result.q, page: result.q.page - 1 })}>이전</button>
          <span>{result.q.page} / {last}</span>
          <button type="button" disabled={busy || !result.more} onClick={() => void run({ ...result.q, page: result.q.page + 1 })}>다음</button>
        </div>
      )}
    </Section>
  );
}
