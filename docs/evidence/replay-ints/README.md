# Replay records every int local: evidence

Forest boss (Old Bramblehorn, LC 70), replay case n = 10, Run basic in the browser (Pyodide), 1920×1080, reduced
motion so each beat shows its end state. Code:

```python
class Solution:
    def climbStairs(self, n: int) -> int:
        prev2, prev1 = 1, 1
        for _ in range(2, n + 1):
            current = prev1 + prev2
            prev2 = prev1
            prev1 = current
        return prev1
```

- `forest-boss-prev2-prev1-add-1920.png`: loop step 3 of 9, beat 1 (Add): `2 + 3 = 5`, pouch slots named `prev2` / `prev1`.
- `forest-boss-prev2-prev1-store-1920.png`, `forest-boss-prev2-prev1-store-scene.png`: beat 4 (Store): stairs 3 and 4
  held, chips `prev2 2 → 3`, `prev1 3 → 5`, `current 3 → 5`, `n 10 (same)`.

Before this change the same code recorded only `n`, so the scene fell back to "unknown" (knight on step 0, no pouch).

Shots come from `tests/e2e/replay-ints.spec.ts` with `REPLAY_INTS_SHOTS=<dir>`.

## Trace size (run_public, the browser's entry; same engine as the runner)

| Replay | Events | Result JSON before | after | Events JSON before | after |
| --- | --- | --- | --- | --- | --- |
| Forest boss · reference (`a, b = b, a + b`) | 24 | 4,163 B | 4,163 B | 1,752 B | 1,752 B |
| Forest boss · prev2/prev1 temp loop | 42 | 4,858 B | 6,327 B | 2,367 B | 3,612 B |
| Forest boss · memo helper `go(k)` | 107 | 11,305 B | 11,966 B | 7,698 B | 8,195 B |
| Tutorial Island · Wobblesworth boss reference | 42 | 6,148 B | 6,148 B | 2,971 B | 2,971 B |
| Tutorial Island · `wobble-whole-dance` reference | 27 | 4,441 B | 4,441 B | 1,896 B | 1,896 B |
| Tutorial Island · Picky Dragon boss reference | 50 | 8,622 B | 8,622 B | 5,030 B | 5,030 B |
| Worst case: 20 long-named ints, endless loop (3,000-event cap) | 3,000 | 213,197 B | 481,646 B | 177,792 B | 433,755 B |

The worst case stays well under the worker's 2 MB output cap: at most 16 extra ints per event, names ≤ 32 characters,
and a 256,000-character extra-int allowance per replay.
