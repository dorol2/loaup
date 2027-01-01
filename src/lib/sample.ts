// 테스트에서 함께 쓰는 예시 캐릭터
import { refineGain } from './power';
import { candidates } from './recommend';
import { loadState } from './state';

export const st = loadState(); // 저장소가 없으면 예시 상태
export const STEP = 1 + refineGain(st.h.ref, 0) / 100; // 예시 캐릭터의 무기 18→19단계
export const first = (s: typeof st, k: string) => candidates(s).find((x) => x.id.startsWith(k) && x.cost > 0)!;
