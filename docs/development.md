# 개발 문서

화면은 React + TypeScript + Vite로 만든 정적 파일이고, 키 없이 조회하려면 [중계 서버](../server/README.md)를 함께 띄웁니다. 사이트 사용법은 [README](../README.md)에 있습니다.

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm test         # 계산, 응답 해석 테스트
npm run build    # 타입 검사 후 dist/ 생성
```

## 배포

`main`에 푸시하면 GitHub Actions가 테스트와 빌드를 거쳐 Pages에 배포합니다. 저장소의 **Settings > Pages > Source**가 **GitHub Actions**로 되어 있어야 합니다.

## 구조

| 위치 | 내용 |
|---|---|
| `src/lib/data.ts` | 확률, 옵션 수치, 비용 등 패치 때 바뀌는 값 |
| `src/lib/infusion.ts` | 마력 주입 확률 계산 |
| `src/lib/power.ts` | 마력 주입과 재련이 전투력에 들어가는 식(시뮬레이터 측정값에 맞춤) |
| `src/lib/refine.ts` | 재련 재료표, 선택 재료 최적화, 평균 비용 |
| `src/lib/recommend.ts` | 스펙업 후보와 순위, 적용과 되돌리기, 목표 전투력까지의 순서 |
| `src/lib/grid.ts` | 아크 그리드 코어·젬 읽기와 젬 교체 계산 |
| `src/lib/polish.ts` | 연마 단계와 장비 등급이 올리는 전투력 |
| `src/lib/effects.ts` | 장비·보석·아크 그리드 효과 합계 |
| `src/lib/api.ts` | 로스트아크 오픈 API 호출, 캐시 |
| `src/lib/history.ts` | 저장한 시세를 날짜별, 시간별 표로 정리 |
| `src/lib/parse.ts` | 마력 주입, 보석 응답 해석 |
| `src/lib/state.ts` | 상태 저장, 직접 고치기, 되돌리기 |
| `src/components/` | 화면 |

## 오픈 API 키

- 중계 서버를 연결하면(`deploy.yml`의 `VITE_API_PROXY`) 키 없이 조회할 수 있습니다. 서버의 키는 Secret Manager에만 둡니다.
- 연결하지 않았거나 한도에 걸리면 사용자가 각자 [개발자 포털](https://developer-lostark.game.onstove.com/)에서 발급받은 키를 넣습니다.
- 키는 사용자 브라우저의 localStorage에만 저장되고 공식 API로만 전송됩니다. **코드에 적거나 커밋하지 마세요.**
- 같은 `<아이디>.github.io` 아래의 다른 페이지는 localStorage를 공유합니다. 그곳에 신뢰할 수 없는 스크립트를 올리지 마세요.

캐릭터는 3분, 시세는 10분 동안 캐시합니다.
