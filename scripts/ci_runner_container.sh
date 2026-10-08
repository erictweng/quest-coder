#!/usr/bin/env bash
set -euo pipefail

image="quest-coder-runner:ci"
container="quest-coder-runner-ci"
network="quest-coder-runner-ci-net"
token="ci-runner-token-not-a-production-secret"
fixture="$PWD/runner/tests/fixtures/non-production-private-pack.json"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "--- runner container logs ---" >&2
    docker logs "$container" >&2 2>&1 || true
    docker inspect -f 'state={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' "$container" >&2 2>&1 || true
  fi
  docker rm -f "$container" >/dev/null 2>&1 || true
  find hidden-packs -name '*.json.gz' -delete 2>/dev/null || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Bake the public-only fixture into the image the same way Cloud Build bakes real hidden tests.
find hidden-packs -name '*.json.gz' -delete
python3 scripts/private_pack.py split-bundle "$fixture" hidden-packs
docker build -f runner/service/Dockerfile -t "$image" .
docker network create --internal "$network" >/dev/null
# Docker does not publish ports for containers on an --internal network, so every
# HTTP probe below runs inside the container against its own loopback listener.
docker run -d --name "$container" \
  --network "$network" \
  --read-only --tmpfs /tmp:size=16m,noexec,nosuid \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 32 \
  -e QUEST_CODER_RUNNER_TOKEN="$token" \
  -e QUEST_CODER_RUNNER_HOST=0.0.0.0 \
  -e QUEST_CODER_PACK_DIR=/app/packs \
  "$image" >/dev/null

docker exec -i "$container" python3 - <<'PY'
import time, urllib.request
for _ in range(100):
    try:
        with urllib.request.urlopen('http://127.0.0.1:8787/healthz', timeout=.2) as response:
            if response.status == 200:
                break
    except Exception:
        time.sleep(.1)
else:
    raise SystemExit('runner did not become healthy')
PY

test "$(docker exec "$container" python3 -c 'import os; print(os.getuid())')" = "65532"
test "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$container")" = "true"
# The baked-in hidden tests are readable but not writable by the runtime user.
# Every region in content/server is baked in (one file each); the list comes from content, not a hard-coded copy.
expected_packs="$(python3 -c 'import json, pathlib; print(" ".join(sorted(json.loads(p.read_text())["slug"] + ".json.gz" for p in pathlib.Path("content/server").glob("*.json"))))')"
docker exec -e EXPECTED_PACKS="$expected_packs" "$container" python3 -c 'import os; found = sorted(os.listdir("/app/packs")); assert found == os.environ["EXPECTED_PACKS"].split(), found; assert not os.access("/app/packs", os.W_OK); assert not os.access("/app/packs/spun-vault-binary-search.json.gz", os.W_OK); open("/app/packs/spun-vault-binary-search.json.gz", "rb").read(2)' 
test "$(docker network inspect -f '{{.Internal}}' "$network")" = "true"

if docker exec "$container" python3 -c 'import socket; socket.create_connection(("1.1.1.1", 53), .5)' >/dev/null 2>&1; then
  echo "runner unexpectedly reached an external network" >&2
  exit 1
fi

docker exec -i "$container" python3 - <<'PY'
import json, urllib.error, urllib.request
url='http://127.0.0.1:8787/v1/runs'
payload={
  'source':'class Solution:\n    def fib(self, n):\n        return {4: 3, 0: 0, 6: 8}.get(n, -1)',
  'packSlug':'forest-of-patience-climbing-stairs',
  'challengeId':'patience-pip-nests',
  'mode':'run',
}
def post(data, token=None):
    headers={'content-type':'application/json'}
    if token: headers['authorization']=f'Bearer {token}'
    request=urllib.request.Request(url, data=json.dumps(data).encode(), headers=headers, method='POST')
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)

status, body=post(payload)
assert status == 401, (status, body)
vault={'source':'class Solution:\n    def search(self, nums, target):\n        lo, hi = 0, len(nums) - 1\n        while lo <= hi:\n            mid = (lo + hi) // 2\n            if nums[mid] == target:\n                return mid\n            if nums[lo] <= nums[mid]:\n                if nums[lo] <= target < nums[mid]:\n                    hi = mid - 1\n                else:\n                    lo = mid + 1\n            else:\n                if nums[mid] < target <= nums[hi]:\n                    lo = mid + 1\n                else:\n                    hi = mid - 1\n        return -1\n','packSlug':'spun-vault-binary-search','challengeId':'boss-mimic-king','mode':'submit'}
status, body=post(vault, 'ci-runner-token-not-a-production-secret')
assert status == 200 and body.get('passed') is True, (status, body)
status, body=post(payload, 'ci-runner-token-not-a-production-secret')
assert status == 200 and body.get('passed') is True, (status, body)
payload['source']="class Solution:\n    def fib(self, n):\n        return 'x' * 400000"
status, body=post(payload, 'ci-runner-token-not-a-production-secret')
assert status == 502 and body.get('code') == 'response_too_large', (status, body)
PY
