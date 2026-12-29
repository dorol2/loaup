# 로아 스펙업 추천

로스트아크 2부의 재련, 마력 주입, 각인, 보석, 연마, 젬을 **전투력 1점당 골드**로 비교하는 웹페이지입니다. 화면은 React + TypeScript + Vite로 만든 정적 파일이고, 키 없이 조회하려면 [중계 서버](server/README.md)를 함께 띄웁니다.

## 실행

```bash
npm install
npm run dev      # 개발 서버
npm test         # 계산, 응답 해석 테스트
npm run build    # 타입 검사 후 dist/ 생성
```

## 화면

- **내 캐릭터**: 불러오기, 직접 고치기, 효과 합계, 시세
- **추천**: 후보 순위(확정·천장·확률·드롭), 적용과 되돌리기, 목표 전투력까지의 순서, 실제 전투력으로 맞추기
- **마력 주입**: 슬롯 순위, 예산, 목표 옵션, 주문서 비교
- **재련**: 시도별 불씨·바늘 넣기 최적화, 단계별 평균·장기백 비용, 필요한 재료
- **수치표**: 옵션별 전투력, 계산 기준
- **원정대**: 캐릭터별 아이템 레벨과 전투력

## 배포

`main`에 푸시하면 GitHub Actions가 테스트와 빌드를 거쳐 Pages에 배포합니다. 저장소의 **Settings > Pages > Source**가 **GitHub Actions**로 되어 있어야 합니다.

## 구조

| 위치 | 내용 |
|---|---|
| `src/lib/data.ts` | 확률, 옵션 수치, 비용 등 패치 때 바뀌는 값 |
| `src/lib/infusion.ts` | 마력 주입 확률 계산 |
| `src/lib/refine.ts` | 재련 재료표, 선택 재료 최적화, 평균 비용 |
| `src/lib/recommend.ts` | 스펙업 후보와 순위, 적용과 되돌리기, 목표 전투력까지의 순서 |
| `src/lib/effects.ts` | 장비·보석·아크 그리드 효과 합계 |
| `src/lib/api.ts` | 로스트아크 오픈 API 호출, 캐시 |
| `src/lib/parse.ts` | 마력 주입, 보석 응답 해석 |
| `src/lib/state.ts` | 상태 저장, 직접 고치기, 되돌리기 |
| `src/components/` | 화면 |

## 오픈 API 키

- 중계 서버를 연결하면(`deploy.yml`의 `VITE_API_PROXY`) 키 없이 조회할 수 있습니다. 서버의 키는 Secret Manager에만 둡니다.
- 연결하지 않았거나 한도에 걸리면 사용자가 각자 [개발자 포털](https://developer-lostark.game.onstove.com/)에서 발급받은 키를 넣습니다.
- 키는 사용자 브라우저의 localStorage에만 저장되고 공식 API로만 전송됩니다. **코드에 적거나 커밋하지 마세요.**
- 같은 `<아이디>.github.io` 아래의 다른 페이지는 localStorage를 공유합니다. 그곳에 신뢰할 수 없는 스크립트를 올리지 마세요.

캐릭터는 3분, 시세는 10분 동안 캐시합니다.

스마일게이트와 관계없는 팬 제작 도구입니다.
