import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { fetchItemText } from '../lib/api/market';
import type { ItemText, Line } from '../lib/tooltip';

const OPEN_DELAY = 250; // 목록 위를 훑고 지나갈 때는 부르지 않는다
const CLOSE_DELAY = 150; // 그림에서 설명창으로 옮겨 갈 시간

const Text = ({ line }: { line: Line }) => <>{line.map((p, i) => <span key={i} style={p.color ? { color: p.color } : undefined}>{p.text}</span>)}</>;

function Popup({ id, item, src, name, grade, anchor, onEnter, onLeave }: { id: string; item: number; src: string; name: string; grade?: string; anchor: HTMLElement; onEnter: () => void; onLeave: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<ItemText | null>(null);
  const [error, setError] = useState('');
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });
  useEffect(() => {
    let alive = true;
    fetchItemText(item).then((t) => alive && setText(t), (e: unknown) => alive && setError(e instanceof Error ? e.message : '설명을 불러오지 못했습니다.'));
    return () => { alive = false; };
  }, [item]);
  // 그림 오른쪽에 두고, 자리가 없으면 왼쪽이나 아래로 옮긴다
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box.current!;
    const [vw, vh, gap] = [document.documentElement.clientWidth, innerHeight, 8];
    const side = a.right + gap + w <= vw - gap ? a.right + gap : a.left - gap - w;
    const beside = side >= gap;
    const left = beside ? side : Math.max(gap, Math.min(a.left, vw - w - gap));
    const top = beside ? a.top : a.bottom + gap + h <= vh ? a.bottom + gap : a.top - gap - h;
    setPlace({ left, top: Math.max(gap, Math.min(top, vh - h - gap)) });
  }, [anchor, text, error]);
  return createPortal(
    <div className="itemtip" role="tooltip" id={id} ref={box} style={place} onPointerEnter={onEnter} onPointerLeave={onLeave} onClick={(e) => e.stopPropagation()}>
      <p className="name">{text?.name ? <Text line={text.name} /> : name}</p>
      <div className="head">
        <img src={src} alt="" referrerPolicy="no-referrer" />
        <div>{text?.head.length ? text.head.map((l, i) => <p key={i}><Text line={l} /></p>) : grade && <p>{grade}</p>}</div>
      </div>
      {error ? <p>{error}</p> : !text ? <p>불러오는 중…</p> : text.blocks.map((b, i) => (
        <div key={i}>
          {b.title && <p><b><Text line={b.title} /></b></p>}
          {b.lines.map((l, k) => <p key={k}><Text line={l} /></p>)}
        </div>
      ))}
    </div>,
    document.body,
  );
}

/**
 * 거래소의 물건 그림. 저장소에 두지 않고 공식 서버의 그림을 그대로 불러온다. 없거나 못 불러오면 letter를 대신 적는다.
 * item(거래소 물건 번호)이 있으면 마우스를 올리거나 눌렀을 때 게임의 설명을 보여 준다
 */
export function ItemIcon({ src, letter = '', item, name = '', grade }: { src?: string; letter?: string; item?: number; name?: string; grade?: string }) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef(0);
  const id = useId();
  const later = (v: boolean, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(v), ms); };
  const now = (v: boolean) => { clearTimeout(timer.current); setOpen(v); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const close = () => now(false);
    const outside = (e: Event) => { if (!(e.target instanceof Element) || (!button.current?.contains(e.target) && !e.target.closest('.itemtip'))) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('pointerdown', outside);
    addEventListener('keydown', key);
    addEventListener('scroll', outside, true); // 설명창 안을 내리는 것은 닫지 않는다
    return () => { removeEventListener('pointerdown', outside); removeEventListener('keydown', key); removeEventListener('scroll', outside, true); };
  }, [open]);

  if (!src || failed) return letter ? <span className="icon blank" aria-hidden="true">{letter}</span> : null;
  const img = <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" data-g={grade} onError={() => setFailed(true)} />;
  if (!item) return <span className="icon">{img}</span>;
  return (
    <>
      <button
        type="button" className="icon" ref={button} aria-label={`${name} 설명`} aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && later(true, OPEN_DELAY)} onPointerLeave={(e) => e.pointerType === 'mouse' && later(false, CLOSE_DELAY)}
        onBlur={() => now(false)} onClick={(e) => { e.stopPropagation(); now(e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === 'mouse' ? true : !open); }}
      >{img}</button>
      {open && <Popup id={id} item={item} src={src} name={name} grade={grade} anchor={button.current!} onEnter={() => clearTimeout(timer.current)} onLeave={() => later(false, CLOSE_DELAY)} />}
    </>
  );
}
