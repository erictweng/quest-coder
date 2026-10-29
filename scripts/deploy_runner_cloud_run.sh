#!/usr/bin/env bash
# Deploys the Quest Coder Python runner to Google Cloud Run.
# Run from the repository root in Google Cloud Shell (gcloud is preinstalled and logged in):
#
#   gcloud projects list                        # copy the PROJECT_ID column (not the name)
#   gcloud config set project <project-id>
#   scripts/deploy_runner_cloud_run.sh
#
# Safe to re-run: it reuses the token, and redeploys the current commit.
# Every deploy draws a fresh set of hidden test cases inside Cloud Build and bakes them into the runner image
# (one file per region at /app/packs), so there is nothing to rotate by hand and no size limit.
#   ROTATE_TOKEN=1  issue a new runner token (then update QUEST_CODER_RUNNER_TOKEN in Vercel)
#   REGION=...      defaults to us-west1 (close to Vercel's sfo1)
#   STAGING=1       deploy the load-test twin (quest-coder-runner-staging, its own token) instead of production
#   RUN_SLOTS=2     Submits each instance grades at once; Cloud Run's --concurrency is set to the same number
#   MAX_INSTANCES=12, MIN_INSTANCES=0, CPU=1, MEMORY=512Mi   capacity settings (staging must match production)
#
# The token goes straight into Secret Manager. Neither it nor the hidden tests are printed or committed.
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-us-west1}"
if [ "${STAGING:-0}" = "1" ]; then
  SERVICE="quest-coder-runner-staging"
else
  SERVICE="quest-coder-runner"
fi
REPOSITORY="quest-coder"
# Staging gets its own token, so a load-test token can never reach the production runner.
TOKEN_SECRET="${SERVICE}-token"
RUN_SLOTS="${RUN_SLOTS:-2}"
MAX_INSTANCES="${MAX_INSTANCES:-12}"
MIN_INSTANCES="${MIN_INSTANCES:-0}"
CPU="${CPU:-1}"
MEMORY="${MEMORY:-512Mi}"
case "$RUN_SLOTS" in [1-8]) ;; *) echo "RUN_SLOTS must be a whole number from 1 to 8." >&2; exit 1 ;; esac
case "$MAX_INSTANCES" in ''|*[!0-9]*) echo "MAX_INSTANCES must be a whole number." >&2; exit 1 ;; esac
case "$MIN_INSTANCES" in ''|*[!0-9]*) echo "MIN_INSTANCES must be a whole number." >&2; exit 1 ;; esac
RUNNER_SA_NAME="quest-coder-runner"
BUILD_SA_NAME="quest-coder-builder"

[ -n "$PROJECT_ID" ] || { echo "Set a project first: gcloud config set project <project-id>" >&2; exit 1; }
[ -f runner/service/Dockerfile ] || { echo "Run this from the quest-coder repository root." >&2; exit 1; }
if ! gcloud projects describe "$PROJECT_ID" --format 'value(projectId)' >/dev/null 2>&1; then
  echo "Project '${PROJECT_ID}' was not found or you cannot access it." >&2
  echo "Find the PROJECT_ID column with: gcloud projects list" >&2
  echo "Then run: gcloud config set project <project-id> && $0" >&2
  exit 1
fi
billing_enabled="$(gcloud billing projects describe "$PROJECT_ID" --format 'value(billingEnabled)' 2>/dev/null || true)"
if [ "$billing_enabled" = "False" ]; then
  echo "Billing is not enabled on '${PROJECT_ID}'. Cloud Run requires a billing account (usage here should stay in the free tier)." >&2
  echo "Enable it at https://console.cloud.google.com/billing/linkedaccount?project=${PROJECT_ID} and re-run." >&2
  exit 1
elif [ "$billing_enabled" != "True" ]; then
  echo "Could not confirm billing on '${PROJECT_ID}'; continuing. If enabling APIs fails, link a billing account first." >&2
fi

RUNNER_SA="${RUNNER_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPOSITORY}/runner:$(git rev-parse --short HEAD)"
step() { printf '\n==> %s\n' "$*"; }
# Newly created service accounts take up to a minute to become visible to IAM, so grants
# right after creation fail with "does not exist". Retry for up to ~2 minutes.
retry_iam() {
  local attempt output
  for attempt in $(seq 1 12); do
    if output="$("$@" 2>&1 >/dev/null)"; then return 0; fi
    if ! printf '%s' "$output" | grep -qiE 'does not exist|not found'; then printf '%s\n' "$output" >&2; return 1; fi
    echo "Waiting for the new service account to propagate (attempt ${attempt}/12)..." >&2
    sleep 10
  done
  printf '%s\n' "$output" >&2; return 1
}

step "Project ${PROJECT_ID}, region ${REGION}"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com compute.googleapis.com --project "$PROJECT_ID"

step "Artifact Registry repository"
gcloud artifacts repositories describe "$REPOSITORY" --location "$REGION" --project "$PROJECT_ID" >/dev/null 2>&1 \
  || gcloud artifacts repositories create "$REPOSITORY" --repository-format docker --location "$REGION" --project "$PROJECT_ID"

step "Runner service account (no project roles; can read only its token secret)"
gcloud iam service-accounts describe "$RUNNER_SA" --project "$PROJECT_ID" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "$RUNNER_SA_NAME" --display-name "Quest Coder runner" --project "$PROJECT_ID"

ensure_secret() { gcloud secrets describe "$1" --project "$PROJECT_ID" >/dev/null 2>&1 || gcloud secrets create "$1" --replication-policy automatic --project "$PROJECT_ID" >/dev/null; }
has_version() { [ -n "$(gcloud secrets versions list "$1" --project "$PROJECT_ID" --filter state=enabled --limit 1 --format 'value(name)' 2>/dev/null)" ]; }

if [ -n "${ROTATE_PACK:-}" ]; then
  echo "Note: ROTATE_PACK is no longer needed; every deploy builds fresh hidden tests into the runner image."
fi

step "Runner token"
ensure_secret "$TOKEN_SECRET"
if [ "${ROTATE_TOKEN:-0}" = "1" ] || ! has_version "$TOKEN_SECRET"; then
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add "$TOKEN_SECRET" --data-file - --project "$PROJECT_ID" >/dev/null
  echo "Stored a new token in Secret Manager (${TOKEN_SECRET}). Update QUEST_CODER_RUNNER_TOKEN in Vercel."
else
  echo "Reusing the existing token (set ROTATE_TOKEN=1 to rotate)."
fi
retry_iam gcloud secrets add-iam-policy-binding "$TOKEN_SECRET" --member "serviceAccount:${RUNNER_SA}" \
  --role roles/secretmanager.secretAccessor --project "$PROJECT_ID"

step "Outbound-network deny (Direct VPC egress through a network with no NAT)"
if ! gcloud compute networks subnets describe default --region "$REGION" --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "No 'default' subnet in ${REGION}. Create the default VPC (gcloud compute networks create default --subnet-mode auto) and re-run." >&2
  exit 1
fi
if gcloud compute routers list --project "$PROJECT_ID" --filter "region:${REGION}" --format 'value(nats)' 2>/dev/null | grep -q .; then
  echo "A Cloud NAT exists in ${REGION}; the runner would be able to reach the internet. Remove it or use another region." >&2
  exit 1
fi

step "Build image ${IMAGE} (draws fresh hidden tests inside the build)"
# New projects run Cloud Build as the Compute Engine default account, which has no roles and
# cannot read the uploaded source. Use a dedicated build account with only the builder role.
BUILD_SA="${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$BUILD_SA" --project "$PROJECT_ID" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "$BUILD_SA_NAME" --display-name "Quest Coder image builder" --project "$PROJECT_ID"
retry_iam gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:${BUILD_SA}" \
  --role roles/cloudbuild.builds.builder --condition None
built=0
for attempt in 1 2 3; do
  if gcloud builds submit --config runner/service/cloudbuild.yaml --substitutions "_IMAGE=${IMAGE}" \
      --service-account "projects/${PROJECT_ID}/serviceAccounts/${BUILD_SA}" --project "$PROJECT_ID" .; then
    built=1; break
  fi
  # New IAM grants can take a minute to apply.
  [ "$attempt" -lt 3 ] && { echo "Build failed (attempt ${attempt}/3); waiting 45s for permissions to apply..." >&2; sleep 45; }
done
[ "$built" = 1 ] || { echo "Image build failed after 3 attempts." >&2; exit 1; }

step "Deploy ${SERVICE}: ${RUN_SLOTS} Submits per instance (concurrency ${RUN_SLOTS}), ${MIN_INSTANCES}-${MAX_INSTANCES} instances, ${CPU} CPU / ${MEMORY}"
# --concurrency equals RUN_SLOTS: Cloud Run never sends an instance more Submits than it can grade, so a full
# instance makes Cloud Run start another one instead of the runner turning players away with "busy".
gcloud run deploy "$SERVICE" \
  --image "$IMAGE" --region "$REGION" --project "$PROJECT_ID" \
  --service-account "$RUNNER_SA" \
  --execution-environment gen2 --port 8787 \
  --cpu "$CPU" --memory "$MEMORY" --concurrency "$RUN_SLOTS" \
  --min-instances "$MIN_INSTANCES" --max-instances "$MAX_INSTANCES" --timeout 15 --cpu-boost \
  --network default --subnet default --vpc-egress all-traffic \
  --allow-unauthenticated \
  --set-env-vars "QUEST_CODER_RUNNER_HOST=0.0.0.0,QUEST_CODER_PACK_DIR=/app/packs,QUEST_CODER_RUN_SLOTS=${RUN_SLOTS}" \
  --set-secrets "QUEST_CODER_RUNNER_TOKEN=${TOKEN_SECRET}:latest"

URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT_ID" --format 'value(status.url)')"

step "Smoke test ${URL}"
TOKEN="$(gcloud secrets versions access latest --secret "$TOKEN_SECRET" --project "$PROJECT_ID")"
RUNNER_URL="$URL" RUNNER_TOKEN="$TOKEN" RUN_SLOTS="$RUN_SLOTS" python3 - <<'PY'
import json, os, urllib.error, urllib.request
url, token = os.environ["RUNNER_URL"], os.environ["RUNNER_TOKEN"]
def call(path, body=None, auth=True):
    headers = {"content-type": "application/json"}
    if auth: headers["authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url + path, data=None if body is None else json.dumps(body).encode(), headers=headers, method="GET" if body is None else "POST")
    try:
        with urllib.request.urlopen(request, timeout=30) as response: return response.status, json.load(response)
    except urllib.error.HTTPError as error: return error.code, {}
correct = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        a, b = 1, 1\n        for _ in range(2, n + 1):\n            a, b = b, a + b\n        return b\n"
hardcoded = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        return {2: 2, 5: 8}.get(n, 0)\n"
naive = "class Solution:\n    def climbStairs(self, n: int) -> int:\n        if n <= 2:\n            return n\n        return self.climbStairs(n - 1) + self.climbStairs(n - 2)\n"
run = lambda source, mode, auth=True: call("/v1/runs", {"source": source, "packSlug": "forest-of-patience-climbing-stairs", "challengeId": "boss-old-bramblehorn", "mode": mode}, auth)
checks = [
    ("health", call("/health", auth=False)[0] == 200),
    ("ready check accepts the token", call("/ready")[0] == 200),
    ("no token is rejected", run(correct, "run", auth=False)[0] == 401),
    ("correct solution passes Submit", run(correct, "submit")[1].get("passed") is True),
    ("hard-coded examples pass Run", run(hardcoded, "run")[1].get("passed") is True),
    ("hard-coded examples fail Submit", run(hardcoded, "submit")[1].get("passed") is False),
    ("forest boss: naive recursion passes Run", run(naive, "run")[1].get("passed") is True),
    ("forest boss: naive recursion stops early on Submit with repeated_work", run(naive, "submit")[1].get("status") == "repeated_work"),
]
forest = json.load(open("content/server/forest-of-patience-climbing-stairs.json"))
ulla = next(q for q in forest["quests"] if q["id"] == "patience-ulla-moths")
urun = lambda source: call("/v1/runs", {"source": source, "packSlug": forest["slug"], "challengeId": ulla["id"], "mode": "submit"})[1]
forgetful = "class Solution:\n    def tribonacci(self, n):\n        if n == 0:\n            return 0\n        if n <= 2:\n            return 1\n        return self.tribonacci(n - 1) + self.tribonacci(n - 2) + self.tribonacci(n - 3)\n"
checks.append(("forest ulla: the ledger reference passes Submit", urun(ulla["solution"]["code"]).get("passed") is True))
checks.append(("forest ulla: counting without a ledger stops with repeated_work", urun(forgetful).get("status") == "repeated_work"))
vault = json.load(open("content/server/spun-vault-binary-search.json"))
scan = "class Solution:\n    def search(self, nums, target):\n        for i, v in enumerate(nums):\n            if v == target:\n                return i\n        return -1\n"
vrun = lambda source: call("/v1/runs", {"source": source, "packSlug": vault["slug"], "challengeId": vault["boss"]["id"], "mode": "submit"})[1]
checks.append(("vault boss: reference passes Submit", vrun(vault["boss"]["solution"]["code"]).get("passed") is True))
checks.append(("vault boss: a full scan runs out of lockpicks", vrun(scan).get("status") == "over_budget"))
joust = json.load(open("content/server/tutorial-island-royal-joust.json"))
jrun = lambda source: call("/v1/runs", {"source": source, "packSlug": joust["slug"], "challengeId": joust["boss"]["id"], "mode": "submit"})[1]
checks.append(("island joust boss: reference passes Submit", jrun(joust["boss"]["solution"]["code"]).get("passed") is True))
dragon = json.load(open("content/server/tutorial-island-picky-dragon.json"))
drun = lambda source: call("/v1/runs", {"source": source, "packSlug": dragon["slug"], "challengeId": dragon["boss"]["id"], "mode": "submit"})[1]
checks.append(("island dragon boss: reference passes Submit", drun(dragon["boss"]["solution"]["code"]).get("passed") is True))
checks.append(("island dragon boss: a count that never restarts per chest fails Submit", drun(dragon["boss"]["solution"]["code"].replace("    for chest in accounts:\n        total = 0\n", "    total = 0\n    for chest in accounts:\n")).get("passed") is False))
wobble = json.load(open("content/server/tutorial-island-wobblesworth.json"))
wrun = lambda source: call("/v1/runs", {"source": source, "packSlug": wobble["slug"], "challengeId": wobble["boss"]["id"], "mode": "submit"})[1]
checks.append(("island wobblesworth boss: reference passes Submit", wrun(wobble["boss"]["solution"]["code"]).get("passed") is True))
checks.append(("island wobblesworth boss: checking only one axis fails Submit", wrun(wobble["boss"]["solution"]["code"].replace("return x == 0 and y == 0", "return x == 0")).get("passed") is False))
masq = json.load(open("content/server/tutorial-island-masquerade.json"))
mrun = lambda source: call("/v1/runs", {"source": source, "packSlug": masq["slug"], "challengeId": masq["boss"]["id"], "mode": "submit"})[1]
checks.append(("island masquerade boss: reference passes Submit", mrun(masq["boss"]["solution"]["code"]).get("passed") is True))
checks.append(("island masquerade boss: looking only ahead of each guest fails Submit", mrun("def first_uniq_char(s):\n    for i in range(len(s)):\n        if s[i] not in s[i + 1:]:\n            return i\n    return -1\n").get("passed") is False))
goblin = json.load(open("content/server/tutorial-island-numerology-goblin.json"))
grun = lambda source: call("/v1/runs", {"source": source, "packSlug": goblin["slug"], "challengeId": goblin["boss"]["id"], "mode": "submit"})[1]
checks.append(("island goblin boss: reference passes Submit", grun(goblin["boss"]["solution"]["code"]).get("passed") is True))
checks.append(("island goblin boss: adding the digits only once fails Submit", grun(goblin["boss"]["solution"]["code"].replace("    while num >= 10:\n", "    if num >= 10:\n")).get("passed") is False))
checks.append(("island joust boss: a wrong-order combo fails Submit", jrun(joust["boss"]["solution"]["code"].replace("scroll[-1] + scroll[-2]", "scroll[0] + scroll[1]")).get("passed") is False))
graphs = json.load(open("content/server/problems-graphs.json"))
islands = graphs["quests"][0]
irun = lambda source: call("/v1/runs", {"source": source, "packSlug": graphs["slug"], "challengeId": islands["id"], "mode": "submit"})[1]
checks.append(("problem set graphs (LC 200): reference passes Submit", irun(islands["solution"]["code"]).get("passed") is True))
checks.append(("problem set graphs (LC 200): counting land cells fails Submit", irun("class Solution:\n    def numIslands(self, grid: List[List[str]]) -> int:\n        return sum(row.count('1') for row in grid)\n").get("passed") is False))
import glob
regions = sorted(json.load(open(path))["slug"] for path in glob.glob("content/server/*.json"))
loaded = call("/ready")[1].get("regions", [])
missing = [slug for slug in regions if slug not in loaded]
checks.append(("runner grades " + os.environ["RUN_SLOTS"] + " at once (matches Cloud Run concurrency)", call("/ready")[1].get("runSlots") == int(os.environ["RUN_SLOTS"])))
checks.append(("hidden-case pack covers every region" + (f" (missing {', '.join(missing)}: is it registered in runner/private_pack.py and content/server?)" if missing else ""), not missing))
for name, ok in checks: print(("PASS " if ok else "FAIL ") + name)
raise SystemExit(0 if all(ok for _, ok in checks) else 1)
PY
unset TOKEN

if [ "$SERVICE" != "quest-coder-runner" ]; then
  cat <<EOF

Staging runner is live: ${URL}
It is only for load tests; the app never calls it. Run the load test from the repository root:
  RUNNER_URL=${URL} RUNNER_TOKEN="\$(gcloud secrets versions access latest --secret ${TOKEN_SECRET} --project ${PROJECT_ID})" \\
    node scripts/load_test_runner.ts
Delete it afterwards (it costs nothing while idle with MIN_INSTANCES=0):
  gcloud run services delete ${SERVICE} --region ${REGION} --project ${PROJECT_ID}
EOF
  exit 0
fi

cat <<EOF

Runner is live: ${URL}

Next, in Vercel → quest-coder → Settings → Environment Variables (Production):
  QUEST_CODER_RUNNER_URL   = ${URL}
  QUEST_CODER_RUNNER_TOKEN = (mark Sensitive) value from:
      gcloud secrets versions access latest --secret ${TOKEN_SECRET} --project ${PROJECT_ID}
Then redeploy, and check https://quest-coder.vercel.app/api/health shows "runner":{"available":true}.
EOF
