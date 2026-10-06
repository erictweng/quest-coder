# Runner capacity (S2)

How many Submits the runner can grade at once, measured instead of guessed.

## The setup being measured

- Since B1, the runner only grades **Submit**. Run basic happens in the browser.
- Each runner instance grades `RUN_SLOTS` Submits at once (default 2). Cloud Run's `--concurrency` is set to the same number. Cloud Run never sends an instance more than it can grade, so a full instance makes Cloud Run start another one instead of the runner answering "busy" (429).
- Up to `MAX_INSTANCES` instances (default 12). Worst case with a 30 s Submit cooldown: 1,000 players ÷ 30 s ≈ 33 Submits/s. At about 0.5 s per Submit that is ≈ 17 Submits in flight, so at least 9 instances at 2 slots each. The other 3 are headroom.
- When every instance is full anyway, the app waits about 1 s and retries once before showing "busy".

## Targets

At 1,000 simulated players: p95 under 2 s, under 0.5 % "busy" replies, and no 5xx, timeouts, network failures or wrong verdicts. The load test prints `ok` / `OUT` for each step against these.

## How to run it

1. Deploy the staging twin from Cloud Shell. Use the **same settings as production**, or the numbers won't describe production:

   ```bash
   STAGING=1 scripts/deploy_runner_cloud_run.sh
   ```

   It deploys `quest-coder-runner-staging` with its own token, so a load-test token can never reach production.

2. Run the load test (Cloud Shell or any machine with Node 24+). The deploy script prints the exact command:

   ```bash
   RUNNER_URL=<staging url> RUNNER_TOKEN="$(gcloud secrets versions access latest --secret quest-coder-runner-staging-token)" \
     OUT=load-test.json node scripts/load_test_runner.ts
   ```

   Defaults: 50 → 200 → 500 → 1,000 → 1,500 players, 3 minutes per step, each player Submits every 30–60 s, 70 % correct code (the rest is starter code that fails), spread across every quest. The script refuses any target that isn't localhost or a `staging` service.

3. While it runs, open Cloud Run → `quest-coder-runner-staging` → Metrics. Watch **Container instance count**, **Container CPU utilization** and **Request latencies**:
   - **busy rises:** every instance was full. Raise `MAX_INSTANCES`.
   - **slow but not busy, CPU near 100 %:** Submits are sharing a CPU. Try `CPU=2`, or fewer `RUN_SLOTS` per instance.
   - **slow but not busy, new instances appearing:** cold starts. A new instance has to start Python first. `MIN_INSTANCES=1` keeps one warm (the launch decision).

4. Delete the staging service afterwards: `gcloud run services delete quest-coder-runner-staging --region us-west1`.

## Results

### Local dry run (2026-10-06, one local runner, `RUN_SLOTS=2`, no Cloud Run scaling)

This only proves that the script and the runner setting work. One process can't add instances, so "busy" climbs as soon as more than 2 Submits overlap:

| Players | Submits/s | p95 | Busy | Instances |
|---|---|---|---|---|
| 2 | 1.25 | 878 ms | 0 % | 1 |
| 6 | 4.63 | 730 ms | 51 % | 1 |
| 14 | 11.38 | 781 ms | 77 % | 1 |

(Players Submit every 0.5–1.5 s here so a short run produces load.)

### Staging (pending)

To be filled in from the staging run: the table per step, the first step outside the targets, the peak instance count, and a monthly cost estimate.
