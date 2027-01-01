import { expect, it } from 'vitest';
import { FRAME_SIZE, readCapture, type Pixels } from './capture';
import { FRAME, ICONS } from './captureData';

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 견본으로 그린 보상 화면. 실제 캡처는 다른 사람의 이름이 찍혀 있어 저장소에 두지 않는다 */
function draw(kinds: string[], scale = 1): Pixels {
  const [width, height] = [Math.round(1920 * scale), Math.round(1080 * scale)];
  const img: Pixels = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(20) };
  const box = (x: number, y: number, size: number, [r, g, b]: ArrayLike<number> & Iterable<number>) => {
    for (let j = Math.round(y * scale); j < Math.round((y + size) * scale); j++) for (let i = Math.round(x * scale); i < Math.round((x + size) * scale); i++) img.data.set([r, g, b, 255], (j * width + i) * 4);
  };
  const frame = bytes(FRAME);
  kinds.forEach((kind, n) => {
    const [x, y] = [425 + n * 150, n % 2 ? 635 : 547];
    frame.forEach((v, i) => v && box(x - 60 + (i % FRAME_SIZE) * 5, y - 60 + Math.floor(i / FRAME_SIZE) * 5, 5, [v, v, v]));
    const look = bytes(ICONS.find((t) => t.kind === kind)!.look);
    for (let i = 0; i < 324; i++) if (Math.abs((i % 18) - 8.5) + Math.abs(Math.floor(i / 18) - 8.5) <= 9) box(x - 36 + (i % 18) * 4, y - 36 + Math.floor(i / 18) * 4, 4, look.slice(i * 3, i * 3 + 3));
    box(x - 8, y + 66, 16, n % 2 ? [240, 200, 110] : [240, 240, 240]);
  });
  return img;
}

it.each([1, 4 / 3])('보상 칸과 노말·스페셜을 읽는다 (%f배)', (scale) => {
  const kinds = ['하의', '귀속 골드', '장신구 마력핵', '목걸이'];
  expect(readCapture(draw(kinds, scale), []).slots.map((x) => [x.kind, x.special])).toEqual(kinds.map((k, i) => [k, i % 2 === 1]));
});

it('나침반 화면이 아니면 아무것도 찾지 않는다', () => {
  const noise: Pixels = { width: 480, height: 270, data: Uint8ClampedArray.from({ length: 480 * 270 * 4 }, (_, i) => (i * 7919) % 251) };
  expect(readCapture(noise, []).slots).toEqual([]);
});
