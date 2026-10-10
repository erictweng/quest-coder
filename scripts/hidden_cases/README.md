# Hidden-case generators, one file per region

`scripts/private_pack.py` draws fresh private Submit cases for every region in `content/server` (Cloud Build does it
inside the build; see `docs/PRIVATE_RUNNER_PACK.md`). The older regions have their generators in
`HIDDEN_CASE_GENERATORS`; new regions (every Hashbury errand) add a file here instead and edit nothing else.

File name: the pack slug with `-` → `_`, e.g. `hashbury-bramble` → `hashbury_bramble.py`.

```python
def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    """(input, expected) pairs for one challenge of the pack, edges first, within the stated constraints.
    Expected values come from an independent oracle (a plain loop / brute force), never the reference solution."""
```

- Raise for an unknown `challenge_id`, so a renamed id fails generation instead of shipping no hidden cases.
- `rng` is a `secrets.SystemRandom` in production; use only its `random.Random` methods.
- Inputs equal to a public Run case, and repeats, are dropped; each case gets a fresh `p-…` id. A challenge that ends up
  with no private case fails generation.
- Keep each region's gzipped pack under 48 KiB (`check_region_size`).
- Expected values must be valid under the challenge's `grading` contract (the runner validator checks them).
