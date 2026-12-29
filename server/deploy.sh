#!/usr/bin/env bash
# Google Cloud Shell에서 실행한다: bash deploy.sh <프로젝트 ID>
# 여러 번 실행해도 된다. 키를 바꾸려면 bash deploy.sh <프로젝트 ID> --new-key
set -euo pipefail

PROJECT="${1:?사용법: bash deploy.sh <프로젝트 ID> [--new-key]}"
REGION=asia-northeast3
SERVICE=loaup-api
SECRET=lostark-api-key
ACCOUNT="$SERVICE@$PROJECT.iam.gserviceaccount.com"
ORIGINS="${ALLOWED_ORIGINS:-https://dorol2.github.io}"
cd "$(dirname "$0")"
g() { gcloud --project "$PROJECT" --quiet "$@"; }

echo "1/4 필요한 기능 켜기"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
g projects add-iam-policy-binding "$PROJECT" --condition=None --role=roles/run.builder \
  --member="serviceAccount:$NUMBER-compute@developer.gserviceaccount.com" >/dev/null

echo "2/4 API 키 저장"
if ! g secrets describe "$SECRET" >/dev/null 2>&1; then
  g secrets create "$SECRET" --replication-policy=automatic
  NEW_KEY=1
fi
if [[ -n "${NEW_KEY:-}" || "${2:-}" == "--new-key" ]] || ! g secrets versions describe latest --secret "$SECRET" >/dev/null 2>&1; then
  read -rsp "로스트아크 API 키를 붙여넣고 Enter (화면에 보이지 않습니다): " KEY; echo
  KEY="${KEY#[Bb]earer }"; KEY="${KEY//[[:space:]]/}"
  [[ "$KEY" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]] || { echo "키 형식이 아닙니다."; exit 1; }
  printf %s "$KEY" | g secrets versions add "$SECRET" --data-file=-
  unset KEY
fi

echo "3/4 서버 전용 계정 만들기 (이 키를 읽는 권한만 준다)"
g iam service-accounts describe "$ACCOUNT" >/dev/null 2>&1 || g iam service-accounts create "$SERVICE" --display-name="loaup API 중계"
for i in 1 2 3 4 5 6; do # 새 계정이 퍼지는 데 시간이 걸린다
  g secrets add-iam-policy-binding "$SECRET" --role=roles/secretmanager.secretAccessor --member="serviceAccount:$ACCOUNT" >/dev/null 2>&1 && break
  [[ $i == 6 ]] && { echo "키 읽기 권한을 주지 못했습니다. 잠시 뒤 다시 실행하세요."; exit 1; }
  sleep 10
done

echo "4/4 배포"
g run deploy "$SERVICE" --source . --region "$REGION" --allow-unauthenticated --service-account "$ACCOUNT" \
  --min-instances 0 --max-instances 1 --concurrency 80 --cpu 1 --memory 256Mi --timeout 30 \
  --set-secrets "LOSTARK_API_KEY=$SECRET:latest" --set-env-vars "^@^ALLOWED_ORIGINS=$ORIGINS"

URL=$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
echo
echo "서버 주소: $URL"
curl -s -o /dev/null -w "시세 분류 조회 확인: HTTP %{http_code} (200이면 정상)\n" -H "Origin: ${ORIGINS%%,*}" "$URL/markets/options"
