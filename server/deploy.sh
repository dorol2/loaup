#!/usr/bin/env bash
# Google Cloud Shell에서 실행한다: bash deploy.sh <프로젝트 ID>
# 여러 번 실행해도 된다.
#   --new-key      방문자 조회에 쓰는 API 키를 바꾼다
#   --collect-key  시세 수집에만 쓰는 API 키를 넣거나 바꾼다. 없으면 방문자용 키를 함께 쓴다
set -euo pipefail

PROJECT="${1:?사용법: bash deploy.sh <프로젝트 ID> [--new-key|--collect-key]}"
REGION=asia-northeast3
SERVICE=loaup-api
SECRET=lostark-api-key
COLLECT_SECRET=loaup-collect-token
DB=loaup-db
COLLECT_KEY=lostark-api-key-collect
ACCOUNT="$SERVICE@$PROJECT.iam.gserviceaccount.com"
ORIGINS="${ALLOWED_ORIGINS:-https://dorol2.github.io}"
cd "$(dirname "$0")"
g() { gcloud --project "$PROJECT" --quiet "$@"; }
has() { g secrets versions describe latest --secret "$1" >/dev/null 2>&1; }
ask_key() { # ask_key <비밀 이름> <무슨 키인지>
  local KEY
  read -rsp "$2 로스트아크 API 키를 붙여넣고 Enter (화면에 보이지 않습니다): " KEY; echo
  KEY="${KEY#[Bb]earer }"; KEY="${KEY//[[:space:]]/}"
  [[ "$KEY" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]] || { echo "키 형식이 아닙니다."; exit 1; }
  g secrets describe "$1" >/dev/null 2>&1 || g secrets create "$1" --replication-policy=automatic
  printf %s "$KEY" | g secrets versions add "$1" --data-file=-
}

echo "1/6 필요한 기능 켜기"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  firestore.googleapis.com cloudscheduler.googleapis.com
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
g projects add-iam-policy-binding "$PROJECT" --condition=None --role=roles/run.builder \
  --member="serviceAccount:$NUMBER-compute@developer.gserviceaccount.com" >/dev/null

echo "2/6 API 키 저장"
if [[ "${2:-}" == "--new-key" ]] || ! has "$SECRET"; then ask_key "$SECRET" "방문자 조회용"; fi
if [[ "${2:-}" == "--collect-key" ]]; then ask_key "$COLLECT_KEY" "시세 수집용"; fi

echo "3/6 시세 저장소(Firestore $DB) 만들기"
if ! g firestore databases describe --database="$DB" >/dev/null 2>&1; then
  g firestore databases create --database="$DB" --location="$REGION" --type=firestore-native
fi
# 값으로 검색하지 않으므로 색인을 꺼 저장 용량을 아낀다
for f in market_prices:min market_prices:recent market_daily:avg; do
  g firestore indexes fields update "${f#*:}" --collection-group="${f%%:*}" --database="$DB" --disable-indexes --async >/dev/null \
    || echo "  ${f} 색인을 끄지 못했습니다. 저장에는 문제가 없고, 다음 배포 때 다시 시도합니다."
done
# 스케줄러만 수집을 부르게 하는 임의의 암호. 처음 한 번만 만든다
g secrets describe "$COLLECT_SECRET" >/dev/null 2>&1 || g secrets create "$COLLECT_SECRET" --replication-policy=automatic
has "$COLLECT_SECRET" || openssl rand -hex 32 | tr -d '\n' | g secrets versions add "$COLLECT_SECRET" --data-file=-

echo "4/6 서버 전용 계정 만들기 (키 읽기와 시세 저장 권한만 준다)"
g iam service-accounts describe "$ACCOUNT" >/dev/null 2>&1 || g iam service-accounts create "$SERVICE" --display-name="loaup API 중계"
for i in 1 2 3 4 5 6; do # 새 계정이 퍼지는 데 시간이 걸린다
  g secrets add-iam-policy-binding "$SECRET" --role=roles/secretmanager.secretAccessor --member="serviceAccount:$ACCOUNT" >/dev/null 2>&1 \
    && g secrets add-iam-policy-binding "$COLLECT_SECRET" --role=roles/secretmanager.secretAccessor --member="serviceAccount:$ACCOUNT" >/dev/null 2>&1 \
    && g projects add-iam-policy-binding "$PROJECT" --condition=None --role=roles/datastore.user --member="serviceAccount:$ACCOUNT" >/dev/null 2>&1 && break
  [[ $i == 6 ]] && { echo "권한을 주지 못했습니다. 잠시 뒤 다시 실행하세요."; exit 1; }
  sleep 10
done

SECRETS="LOSTARK_API_KEY=$SECRET:latest,COLLECT_TOKEN=$COLLECT_SECRET:latest"
if has "$COLLECT_KEY"; then
  g secrets add-iam-policy-binding "$COLLECT_KEY" --role=roles/secretmanager.secretAccessor --member="serviceAccount:$ACCOUNT" >/dev/null
  SECRETS="$SECRETS,COLLECT_API_KEY=$COLLECT_KEY:latest"
fi

echo "5/6 배포"
g run deploy "$SERVICE" --source . --region "$REGION" --allow-unauthenticated --service-account "$ACCOUNT" \
  --min-instances 0 --max-instances 1 --concurrency 80 --cpu 1 --memory 256Mi --timeout 30 \
  --set-secrets "$SECRETS" \
  --set-env-vars "^@^ALLOWED_ORIGINS=$ORIGINS@GCP_PROJECT=$PROJECT@FIRESTORE_DB=$DB"

URL=$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')

echo "6/6 10분마다 시세를 모으는 예약 만들기"
TOKEN=$(g secrets versions access latest --secret "$COLLECT_SECRET")
JOB=(loaup-collect --location "$REGION" --schedule "*/10 * * * *" --time-zone Asia/Seoul --uri "$URL/collect" --http-method POST
  --attempt-deadline 60s --max-retry-attempts 2 --min-backoff 30s)
if g scheduler jobs describe loaup-collect --location "$REGION" >/dev/null 2>&1; then
  g scheduler jobs update http "${JOB[@]}" --update-headers "X-Collect-Token=$TOKEN" >/dev/null
else
  g scheduler jobs create http "${JOB[@]}" --headers "X-Collect-Token=$TOKEN" >/dev/null
fi

echo
echo "서버 주소: $URL"
curl -s -o /dev/null -w "시세 분류 조회 확인: HTTP %{http_code} (200이면 정상)\n" -H "Origin: ${ORIGINS%%,*}" "$URL/markets/options"
printf "첫 시세 수집: "
curl -s -X POST -H "X-Collect-Token: $TOKEN" "$URL/collect"; echo
echo "(saved가 저장한 물건 수입니다. 이제 10분마다 자동으로 모읍니다)"
