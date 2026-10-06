# Private runner pack

**Production:** one gzipped `quest-private-pack.v1` file per region (`<slug>.json.gz`), generated **inside Cloud Build** and baked into the private runner image at `/app/packs` (read-only, root-owned). The runner points at it with `QUEST_CODER_PACK_DIR`, and each run's grader only gets its own region's file. The files never exist in git, in Cloud Shell, or in the uploaded build source, and every deploy draws a fresh set. Anyone who can pull images from the project's Artifact Registry can read them (today: the project owner only), the same people who could read the old Secret Manager secret.

Why not Secret Manager or a bucket: a secret is capped at 64 KiB (two regions already needed 38 KB compressed), and a bucket would need Private Google Access on the runner's network, which would let code that escaped the sandbox reach Google APIs. Baking the files in keeps the runner with no outbound network at all.

**Local, CI and Compose:** one file holding every region, a `quest-private-packs.v2` bundle (`{"schemaVersion": "quest-private-packs.v2", "packs": [<quest-private-pack.v1>, ...]}`), via `QUEST_CODER_PRIVATE_PACK_PATH`. A bare v1 file loads as a bundle of one region. Recommended local location: `.private/runner-packs/` (ignored by git and the Docker build context). CI builds its image from the public-only fixture with `scripts/private_pack.py split-bundle`.

The previous authoritative pack was committed historically. Treat every old hidden case and expected value as disclosed; production must use newly rotated/replaced cases.

## Generate a production pack (recommended)

```bash
python3 scripts/private_pack.py generate-cases /path/outside/git/pack.json
```

Writes one pack per region in `content/server` (each region needs a hidden-case generator in `HIDDEN_CASE_GENERATORS`). Keeps the public Run cases (also used for the replay animation) and adds 8 freshly drawn private Submit cases per challenge, within each quest's stated constraints and always including the edges. Expected values come from an independent oracle, not from the reference solutions. The file is written owner-only (0600), validated, and never printed. Production uses `generate-cases-dir <dir>` instead (same cases, one gzipped file per region), run by `runner/service/cloudbuild.yaml` inside the build.

## Case-free template workflow

```bash
npm run private-pack:generate -- .private/runner-packs/forest-of-patience-climbing-stairs.json
# Add new private cases out of band. Do not print or stage the completed file.
npm run private-pack:validate -- .private/runner-packs/forest-of-patience-climbing-stairs.json
```

The generator reads tracked `content/server` only for pack/challenge IDs, entrypoints, budgets, and runtime limits. It writes empty `run`/`submit` arrays and no inputs, outputs, or solutions.

**After adding a region, redeploy the runner** (`scripts/deploy_runner_cloud_run.sh`). In folder mode the runner refuses to start unless every registered region has its file, so a missing region fails the deploy instead of failing players. `GET /ready` (with the token) lists the regions the runner can grade.

## Schema (one region inside the bundle)

```json
{
  "schemaVersion": "quest-private-pack.v1",
  "slug": "forest-of-patience-climbing-stairs",
  "runtime": {
    "timeLimitMs": 2000,
    "timelineEventCap": 3000
  },
  "challenges": [
    {
      "id": "<allowed challenge id>",
      "entrypoint": "<server-owned Python entrypoint>",
      "budget": { "enabled": false },
      "tests": {
        "run": [
          { "id": "<public replay id>", "input": {}, "expected": "<public expected value>" }
        ],
        "submit": [
          { "id": "<same public replay id>", "input": {}, "expected": "<same public expected value>" }
        ],
        "replayCaseId": "<same public replay id>"
      }
    }
  ]
}
```

The validator requires all four allowed challenges exactly once, non-empty Run and Submit suites, unique case IDs, object inputs, and tests containing only `id`, `input`, and `expected`. `replayCaseId` must identify an identical case in both suites because replay details are returned for animation. Submit may contain additional private cases.

## Runtime configuration

- Direct service: set absolute `QUEST_CODER_PRIVATE_PACK_PATH`.
- Compose: set host-side `QUEST_CODER_PRIVATE_PACK_FILE`; Compose mounts it read-only and sets the in-container path.
- CI/E2E only: `runner/tests/fixtures/non-production-private-pack.json` contains only already-public Run examples and is excluded from the production image.

The service validates the pack before listening, and each CLI invocation validates it again. Missing, relative, unreadable, oversized, malformed, incomplete, or wrong-slug packs fail closed.

## Size

There is no hard limit any more (nothing goes into Secret Manager). Packs are still minified and gzipped (forest ≈ 1 KB, vault ≈ 38 KB), and a test keeps each region under 64 KiB so runs stay quick to load. The runner reads gzip or plain JSON.
