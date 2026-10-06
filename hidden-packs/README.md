# hidden-packs (build-time only)

Cloud Build fills this folder with one gzipped hidden-test pack per region (`<slug>.json.gz`) right before
building the runner image (`runner/service/cloudbuild.yaml`), and the Dockerfile bakes it in at `/app/packs`.

Never commit pack files here (`.gitignore`); they are never uploaded from your machine (`.gcloudignore`).
CI fills it from the public-only fixture:
`python3 scripts/private_pack.py split-bundle runner/tests/fixtures/non-production-private-pack.json hidden-packs`
