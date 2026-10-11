"""Hidden Submit cases for Hashbury errand 8, Rosalind's Queen's Garden (hashbury-rosalind).

Edges first, then random cases, all within each scene card's `inputs`. Expected values come from the plain-loop
oracles below (ORACLES: cell-by-cell copies, pairwise conflict checks), never from the pack's reference solution.
See scripts/hidden_cases/README.md.
"""
from __future__ import annotations

BIG = 1_000_000_000


def transpose(case: dict) -> list[list[int]]:
    matrix = case["matrix"]
    rows, cols = len(matrix), len(matrix[0])
    out = [[0] * rows for _ in range(cols)]
    for r in range(rows):
        for c in range(cols):
            out[c][r] = matrix[r][c]
    return out


def reshape(case: dict) -> list[list[int]]:
    mat, r, c = case["mat"], case["r"], case["c"]
    cells = [value for row in mat for value in row]
    if r * c != len(cells):
        return [list(row) for row in mat]
    return [[cells[i * c + j] for j in range(c)] for i in range(r)]


def complete_collection(case: dict) -> bool:
    matrix = case["matrix"]
    n = len(matrix)
    want = list(range(1, n + 1))
    rows_ok = all(sorted(row) == want for row in matrix)
    cols_ok = all(sorted(matrix[r][c] for r in range(n)) == want for c in range(n))
    return rows_ok and cols_ok


def garden_ok(case: dict) -> bool:
    board = case["board"]
    flowers = [(r, c, board[r][c]) for r in range(9) for c in range(9) if board[r][c] != "."]
    for i, (r1, c1, d1) in enumerate(flowers):
        for r2, c2, d2 in flowers[i + 1:]:
            if d1 == d2 and (r1 == r2 or c1 == c2 or (r1 // 3, c1 // 3) == (r2 // 3, c2 // 3)):
                return False
    return True


ORACLES = {
    "hashbury-rosalind-867": transpose,
    "hashbury-rosalind-566": reshape,
    "hashbury-rosalind-2133": complete_collection,
    "boss-rosalind-36": garden_ok,
}


def _grids(rng) -> list[dict]:
    cases = [
        {"matrix": [[-BIG]]},
        {"matrix": [[1, 2, 3, 4]]},                           # one row becomes one column
        {"matrix": [[1], [2], [3]]},
        {"matrix": [[1, 2], [3, 4]]},                         # square: not a rotation
        {"matrix": [[BIG, -BIG, 0], [0, BIG, -BIG]]},
        {"matrix": [list(range(1000))]},                      # 1,000 columns
        {"matrix": [[i] for i in range(1000)]},               # 1,000 rows
        {"matrix": [[(r + c) % 10 for c in range(50)] for r in range(200)]},    # 10,000 cells (kept under the runner's 1 MB result cap)
    ]
    for _ in range(3):
        rows, cols = rng.randint(1, 8), rng.randint(1, 8)
        cases.append({"matrix": [[rng.randint(-BIG, BIG) for _ in range(cols)] for _ in range(rows)]})
    return cases


def _trays(rng) -> list[dict]:
    forty = [[(r * 40 + c) % 2001 - 1000 for c in range(40)] for r in range(40)]   # short rows: a traced replay records each row read
    cases = [
        {"mat": [[5]], "r": 1, "c": 1},
        {"mat": [[5]], "r": 1, "c": 2},                       # too many spaces: the original comes back
        {"mat": [[1, 2, 3, 4]], "r": 2, "c": 2},
        {"mat": [[1, 2], [3, 4], [5, 6]], "r": 1, "c": 5},    # too few spaces
        {"mat": [[1, 2], [3, 4], [5, 6]], "r": 6, "c": 1},
        {"mat": [[-1000, 1000]], "r": 2, "c": 1},
        {"mat": forty, "r": 8, "c": 200},                     # 1,600 seedlings in new rows
        {"mat": [[1, 2], [3, 4]], "r": 300, "c": 300},         # the largest request: does not fit
    ]
    for _ in range(3):
        rows, cols = rng.randint(1, 6), rng.randint(1, 6)
        mat = [[rng.randint(-1000, 1000) for _ in range(cols)] for _ in range(rows)]
        cells = rows * cols
        options = [(r, cells // r) for r in range(1, cells + 1) if cells % r == 0 and cells // r <= 300]
        r, c = rng.choice(options) if rng.random() < 0.7 else (rng.randint(1, 300), rng.randint(1, 300))
        cases.append({"mat": mat, "r": r, "c": c})
    return cases


def _latin(n: int, shift: int = 1) -> list[list[int]]:
    return [[(r * shift + c) % n + 1 for c in range(n)] for r in range(n)]


def _collections(rng) -> list[dict]:
    cases = [
        {"matrix": [[1]]},
        {"matrix": [[1, 2], [1, 2]]},                         # tidy rows, untidy columns
        {"matrix": [[1, 1], [2, 2]]},                         # tidy columns, untidy rows
        {"matrix": [[1, 4, 1, 4], [4, 1, 4, 1], [1, 4, 1, 4], [4, 1, 4, 1]]},   # every row and column sums to 10
        {"matrix": [[2, 2], [2, 2]]},
        {"matrix": _latin(40)},                               # 40 × 40, valid (short rows: a traced replay records each row read)
        {"matrix": _latin(40)[:-1] + [[1] * 40]},             # the last row breaks it
        {"matrix": _latin(9, 3)},                             # columns repeat: shift 3 shares a factor with 9
    ]
    for _ in range(3):
        n = rng.randint(2, 7)
        grid = _latin(n)
        rng.shuffle(grid)
        if rng.random() < 0.5:
            grid[rng.randrange(n)][rng.randrange(n)] = rng.randint(1, n)
        cases.append({"matrix": grid})
    return cases


def _solved() -> list[list[str]]:
    return [[str((r * 3 + r // 3 + c) % 9 + 1) for c in range(9)] for r in range(9)]


def _blank(board: list[list[str]], keep: set[tuple[int, int]]) -> list[list[str]]:
    return [[board[r][c] if (r, c) in keep else "." for c in range(9)] for r in range(9)]


def _gardens(rng) -> list[dict]:
    empty = [["."] * 9 for _ in range(9)]
    def place(*cells):
        board = [row[:] for row in empty]
        for r, c, d in cells:
            board[r][c] = d
        return {"board": board}
    cases = [
        {"board": empty},                                     # an empty plan is fine
        {"board": _solved()},                                 # a full, valid plan
        place((0, 0, "5"), (0, 8, "5")),                      # same row
        place((0, 4, "9"), (8, 4, "9")),                      # same column
        place((3, 3, "2"), (5, 5, "2")),                      # same bed only
        place((0, 2, "1"), (1, 3, "1")),                      # overlapping square, but different beds: fine
        place((2, 2, "7"), (3, 3, "7"), (6, 6, "7")),         # diagonal across beds: fine
        place((0, 0, "1"), (0, 1, "2"), (1, 0, "3")),
    ]
    for _ in range(3):
        keep = {(r, c) for r in range(9) for c in range(9) if rng.random() < 0.4}
        board = _blank(_solved(), keep)
        if rng.random() < 0.6:
            r, c = rng.randrange(9), rng.randrange(9)
            board[r][c] = str(rng.randint(1, 9))
        cases.append({"board": board})
    return cases


GENERATORS = {
    "hashbury-rosalind-867": _grids,
    "hashbury-rosalind-566": _trays,
    "hashbury-rosalind-2133": _collections,
    "boss-rosalind-36": _gardens,
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in GENERATORS:
        raise ValueError(f"no hidden cases for {challenge_id}")
    oracle = ORACLES[challenge_id]
    return [(case, oracle(case)) for case in GENERATORS[challenge_id](rng)]
