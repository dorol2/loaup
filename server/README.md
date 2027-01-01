# API 중계 서버

사이트 방문자가 API 키 없이 캐릭터를 조회하도록, 키를 가진 이 서버가 로스트아크 오픈 API를 대신 부릅니다. Go 표준 라이브러리만 씁니다.

- 사이트가 쓰는 주소만 받습니다: 장비·프로필·각인·스킬·아크 그리드, 원정대, 거래소, 저장한 시세
- `ALLOWED_ORIGINS`에 적은 사이트에서 온 요청만 받습니다. 브라우저 밖에서는 이 값을 꾸밀 수 있어서 아래 한도도 함께 둡니다.
- 전체 1분 90회(공식 한도 100회), 방문자마다 1분 60회. 캐시에 있는 값은 세지 않습니다.
- 캐시: 캐릭터 3분, 거래소 10분, 원정대 30분, 거래소 분류와 물건 설명 하루. 공식 API가 점검 중이면 남아 있는 예전 값을 줍니다.
- 캐시와 횟수를 메모리에 두기 때문에 **서버는 1대만** 띄웁니다(`--max-instances 1`).
- 캐릭터 이름과 IP는 직접 로그에 남기지 않습니다. 다만 Cloud Run의 기본 요청 로그에는 주소와 IP가 남습니다.

## 시세 기록

Cloud Scheduler가 10분마다 `POST /collect`를 부르면 시세를 읽어 Firestore의 `loaup-db`에 저장합니다. 저장할 물건은 `prices.go`의 `watches`에서 정합니다(마력핵, 재련 재료, 에스더의 기운, 마력 주입 주문서, 보석, 5,000골드 이상인 유물 각인서로 50개쯤).

| 주소 | 내용 |
|---|---|
| `GET /prices` | 기록이 있는 물건 목록 |
| `GET /prices/{이름}` | 최근 24시간의 10분별 최저가, 최근 7일의 시간별 최저가(중앙값), 작년부터의 날짜별 평균 거래가 |
| `POST /collect` | 수집. `X-Collect-Token`이 맞아야 하고, 같은 10분 안에 다시 부르면 아무것도 하지 않음 |

| 문서 | 내용 |
|---|---|
| `market_items/tracked` | 10분마다 모으는 물건 목록 |
| `market_items/searched` | 방문자가 검색해서 기록이 남은 물건 목록(500개까지) |
| `market_prices/{이름}_{날짜}` | 10분 단위 최저가 `min.t0930`, 최근 거래가 `recent.t0930` |
| `market_daily/{이름}_{연도}` | 날짜별 평균 거래가 `avg.d0131` |

- 새 물건은 공식 API가 최근 일별 시세를 주면 그만큼 과거를 채웁니다. 10분마다 3개씩 채웁니다.
- Firestore 무료 한도(하루 쓰기 2만 번, 읽기 5만 번) 안에 들도록 10분마다 모으는 물건은 90개까지, 검색 기록은 10분에 30개까지 저장하고, 조회 결과는 10분 동안 다시 씁니다.
- 방문자가 거래소를 검색하면 그 결과도 메모리에 모았다가 다음 수집 때 저장합니다. 이미 10분마다 모으는 물건은 빼고, 캐시에서 준 결과는 다시 기록하지 않습니다. 그 전에 서버가 꺼지면 그만큼은 사라집니다.
- 수집은 한 번에 공식 API를 20번쯤 부르고, 방문자와 같은 1분 90회 한도를 나눠 씁니다. `bash deploy.sh <프로젝트 ID> --collect-key`로 수집용 키를 따로 넣으면 한도도 따로 셉니다.
- DB 이름은 `deploy.sh`의 `DB`에서 정하고, 서버에는 `FIRESTORE_DB`로 전달합니다.
- `GCP_PROJECT`나 `COLLECT_TOKEN`이 없으면 수집 없이 중계만 합니다.
- 멈추려면 `gcloud scheduler jobs pause loaup-collect --location asia-northeast3`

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
   Firestore와 10분 예약도 함께 만듭니다. 코드를 고친 뒤에는 `git pull`을 하고 같은 명령을 다시 실행합니다.
4. 마지막에 나오는 서버 주소가 `.github/workflows/deploy.yml`의 `VITE_API_PROXY`와 다르면 고쳐서 푸시합니다. 저장소 변수 `API_PROXY_URL`로 덮어쓸 수도 있습니다. 값을 비우고 배포하면 각자 키를 쓰는 방식으로 돌아갑니다.
5. 비용이 걱정되면 **결제 > 예산 및 알림**에서 Cloud Run에 지출 한도(Spend cap)를 겁니다. 한도에 걸려도 사이트는 각자 키로 동작합니다.
