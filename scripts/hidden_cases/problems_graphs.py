"""Hidden Submit cases for the Graphs problem set (problems-graphs): LeetCode 200, Number of Islands.

Edges first (1x1 land/water, all water, all land, a 300-wide single row, a single column, a checkerboard, two snakes
(a serpentine and a spiral), a ring around a lake with an island in it), then one random medium grid and one large
150x150 grid. Each case runs in its own worker process, so the set stays at 12 (15 with the public Run cases). Every grid stays inside LeetCode's constraints
(1 <= m, n <= 300, cells are the strings "1" and "0").

Recursion fairness (decision for the PR): Python's default recursion limit is 1000, and a recursive DFS can go as deep
as the island it walks. LeetCode accepts recursive solutions, so no hidden island here has more than MAX_ISLAND cells:
the large grid is wide (many cells, a real O(m * n) test) but its islands stay small. The pack's reference is
iterative anyway, and runner/tests/test_problems_graphs.py proves a plain recursive DFS passes every hidden case.

Expected values come from ORACLE below, a union-find over land cells (not the pack's stack walk). See
scripts/hidden_cases/README.md.
"""
from __future__ import annotations

MAX_ISLAND = 500
LARGE = (150, 150)


def count_islands(grid: list[list[str]]) -> int:
    """Union-find: join each land cell with its land neighbour to the right and below, then count the roots."""
    rows, cols = len(grid), len(grid[0])
    parent = {(r, c): (r, c) for r in range(rows) for c in range(cols) if grid[r][c] == "1"}

    def find(cell):
        while parent[cell] != cell:
            parent[cell] = parent[parent[cell]]
            cell = parent[cell]
        return cell

    for (r, c) in list(parent):
        for other in ((r + 1, c), (r, c + 1)):
            if other in parent:
                a, b = find((r, c)), find(other)
                if a != b:
                    parent[a] = b
    return len({find(cell) for cell in parent})


def largest_island(grid: list[list[str]]) -> int:
    rows, cols = len(grid), len(grid[0])
    parent = {(r, c): (r, c) for r in range(rows) for c in range(cols) if grid[r][c] == "1"}

    def find(cell):
        while parent[cell] != cell:
            parent[cell] = parent[parent[cell]]
            cell = parent[cell]
        return cell

    for (r, c) in list(parent):
        for other in ((r + 1, c), (r, c + 1)):
            if other in parent:
                a, b = find((r, c)), find(other)
                if a != b:
                    parent[a] = b
    sizes: dict = {}
    for cell in parent:
        root = find(cell)
        sizes[root] = sizes.get(root, 0) + 1
    return max(sizes.values(), default=0)


def _filled(m: int, n: int, cell: str) -> list[list[str]]:
    return [[cell] * n for _ in range(m)]


def _checkerboard(m: int, n: int) -> list[list[str]]:
    return [["1" if (r + c) % 2 == 0 else "0" for c in range(n)] for r in range(m)]


def _serpentine(m: int, n: int) -> list[list[str]]:
    """One winding island: every other row is land, joined by one cell at alternating ends."""
    grid = _filled(m, n, "0")
    for r in range(0, m, 2):
        grid[r] = ["1"] * n
        if r + 2 < m:
            grid[r + 1][n - 1 if (r // 2) % 2 == 0 else 0] = "1"
    return grid


def _spiral(size: int) -> list[list[str]]:
    """A one-cell-wide spiral path walled by water: one long island that turns every way."""
    grid = _filled(size, size, "0")
    steps = ((0, 1), (1, 0), (0, -1), (-1, 0))

    def free(r: int, c: int, came: tuple[int, int]) -> bool:
        if not (0 <= r < size and 0 <= c < size) or grid[r][c] == "1":
            return False
        return all(not (0 <= r + dr < size and 0 <= c + dc < size) or (r + dr, c + dc) == came or grid[r + dr][c + dc] == "0" for dr, dc in steps)

    r = c = d = 0
    grid[0][0] = "1"
    while True:
        for turn in range(2):
            dr, dc = steps[(d + turn) % 4]
            if free(r + dr, c + dc, (r, c)):
                d = (d + turn) % 4
                r, c = r + dr, c + dc
                grid[r][c] = "1"
                break
        else:
            return grid


def _ring_with_island(size: int) -> list[list[str]]:
    """A ring of land around a lake, and an island in the lake (two islands: the ring doesn't swallow it)."""
    grid = _filled(size, size, "0")
    for i in range(1, size - 1):
        grid[1][i] = grid[size - 2][i] = grid[i][1] = grid[i][size - 2] = "1"
    grid[size // 2][size // 2] = "1"
    return grid


def _random(rng, m: int, n: int, land: float, cap: int = MAX_ISLAND) -> list[list[str]]:
    for _ in range(50):
        grid = [["1" if rng.random() < land else "0" for _ in range(n)] for _ in range(m)]
        if largest_island(grid) <= cap:
            return grid
    raise ValueError(f"could not draw a {m}x{n} grid with islands of at most {cap} cells")


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id != "lc-200-number-of-islands":
        raise ValueError(f"unknown problems-graphs challenge {challenge_id}")
    row = ("1101110111000101111100001110101" * 10)[:300]
    # 12 hidden cases (15 with the public ones): every case is its own worker process, so fewer, richer grids.
    grids = [
        [["1"]],
        [["0"]],
        _filled(6, 8, "0"),
        _filled(20, 20, "1"),
        [list(row)],
        [[cell] for cell in row[:62]],
        _checkerboard(9, 7),
        _serpentine(15, 15),
        _spiral(21),
        _ring_with_island(9),
        _random(rng, rng.randint(20, 30), rng.randint(30, 45), 0.45),
        _random(rng, *LARGE, 0.42),
    ]
    out = []
    for grid in grids:
        assert 1 <= len(grid) <= 300 and all(1 <= len(r) <= 300 and len(r) == len(grid[0]) for r in grid)
        assert largest_island(grid) <= MAX_ISLAND, "recursion fairness: keep islands small"
        out.append(({"grid": grid}, count_islands(grid)))
    return out


ORACLE = count_islands
