import { useRef, useState, type KeyboardEvent } from 'react';

/** 이름 칸. 누르면 아래에 최근 검색을 보여 준다 */
export function RecentSearch({ name, recent, onName, onPick, onForget }: {
  name: string; recent: string[]; onName: (v: string) => void; onPick: (v: string) => void; onForget: (v?: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // 연 뒤에 글자를 고쳤으면 그 글자가 든 것만 보여 준다
  const show = () => { setTyped(false); setOpen(true); };
  const list = typed && name.trim() ? recent.filter((x) => x.includes(name.trim())) : recent;
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      input.current?.focus();
      setOpen(false);
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) return show();
    const stops = [input.current!, ...box.current!.querySelectorAll<HTMLElement>('.word')];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    stops[Math.min(stops.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  };
  return (
    <div className="recent" ref={box} onKeyDown={key} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <label>이름
        <input
          id="m-name" ref={input} value={name} maxLength={30} autoComplete="off" enterKeyHint="search" placeholder="예: 원한, 10레벨, 주문서"
          onFocus={() => { if (!open) show(); }} onClick={() => { if (!open) show(); }}
          onChange={(e) => { onName(e.target.value); setTyped(true); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Enter') setOpen(false); }}
        />
      </label>
      {open && list.length > 0 && (
        // 목록을 눌러도 이름 칸의 포커스가 남아, 누르기 전에 닫히지 않는다
        <div id="m-recent" role="group" aria-label="최근 검색" onMouseDown={(e) => e.preventDefault()}>
          <div className="top"><span>최근 검색</span><button type="button" onClick={() => onForget()}>모두 지우기</button></div>
          <ul>
            {list.map((x) => (
              <li key={x}>
                <button type="button" className="word" onClick={() => { setOpen(false); input.current?.blur(); onPick(x); }}>{x}</button>
                <button type="button" className="drop" aria-label={`${x} 지우기`} onClick={() => { input.current?.focus(); onForget(x); }}>×</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
