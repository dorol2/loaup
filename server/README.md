# API 중계 서버

사이트 방문자가 API 키 없이 캐릭터를 조회하도록, 키를 가진 이 서버가 로스트아크 오픈 API를 대신 부릅니다. Go 표준 라이브러리만 씁니다.

- 사이트가 쓰는 주소만 받습니다: 장비·프로필·각인·스킬·아크 그리드, 원정대, 거래소
- `ALLOWED_ORIGINS`에 적은 사이트에서 온 요청만 받습니다. 브라우저 밖에서는 이 값을 꾸밀 수 있어서 아래 한도도 함께 둡니다.
- 전체 1분 90회(공식 한도 100회), 방문자마다 1분 60회. 캐시에 있는 값은 세지 않습니다.
- 캐시: 캐릭터 3분, 거래소 10분, 원정대 30분, 거래소 분류 하루. 공식 API가 점검 중이면 남아 있는 예전 값을 줍니다.
- 캐시와 횟수를 메모리에 두기 때문에 **서버는 1대만** 띄웁니다(`--max-instances 1`).
- 캐릭터 이름과 IP는 직접 로그에 남기지 않습니다. 다만 Cloud Run의 기본 요청 로그에는 주소와 IP가 남습니다.

## 실행과 테스트

```bash
go test -race ./...
LOSTARK_API_KEY=... ALLOWED_ORIGINS=http://localhost:5173 go run .
```

## 배포

1. [Google Cloud 콘솔](https://console.cloud.google.com/)에서 프로젝트를 만들고 결제 계정을 연결합니다.
2. **결제 > 예산 및 알림**에서 예산을 만듭니다(예: 월 1,000원). 예산은 알림만 보내고 사용을 막지는 않습니다.
3. 콘솔 오른쪽 위의 **Cloud Shell**을 열고 실행합니다.

   ```bash
   git clone https://github.com/dorol2/loaup.git
   bash loaup/server/deploy.sh <프로젝트 ID>
   ```

   API 키를 물으면 붙여넣습니다. 키는 Secret Manager에만 저장됩니다.
4. 마지막에 나오는 서버 주소가 `.github/workflows/deploy.yml`의 `VITE_API_PROXY`와 다르면 고쳐서 푸시합니다. 저장소 변수 `API_PROXY_URL`로 덮어쓸 수도 있습니다. 값을 비우고 배포하면 각자 키를 쓰는 방식으로 돌아갑니다.
5. 비용이 걱정되면 **결제 > 예산 및 알림**에서 Cloud Run에 지출 한도(Spend cap)를 겁니다. 한도에 걸려도 사이트는 각자 키로 동작합니다.
