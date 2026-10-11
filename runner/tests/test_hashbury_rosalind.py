"""Hashbury errand 8, Rosalind (hashbury-rosalind): the reference passes Run and Submit on the real runner, plausible
wrong answers fail, and every case stays within the scene cards' inputs. Harness: runner/tests/hashbury_grading.py."""
from __future__ import annotations

import unittest

from runner.tests import hashbury_grading as H

WRONG_ANSWER = {"wrong_answer"}
BIG = 10**9


def grid(values, low, high, max_rows, max_cols, max_cells=None):
    assert type(values) is list and 1 <= len(values) <= max_rows
    width = len(values[0])
    assert 1 <= width <= max_cols and all(type(row) is list and len(row) == width for row in values)
    assert max_cells is None or len(values) * width <= max_cells
    assert all(type(x) is int and low <= x <= high for row in values for x in row)


def transpose_inputs(case):
    assert set(case) == {"matrix"}
    grid(case["matrix"], -BIG, BIG, 1000, 1000, 100_000)


def reshape_inputs(case):
    assert set(case) == {"mat", "r", "c"}
    grid(case["mat"], -1000, 1000, 100, 100)
    assert all(type(case[k]) is int and 1 <= case[k] <= 300 for k in ("r", "c"))


def collection_inputs(case):
    assert set(case) == {"matrix"}
    n = len(case["matrix"])
    grid(case["matrix"], 1, n, 100, 100)
    assert all(len(row) == n for row in case["matrix"]), "square"


def garden_inputs(case):
    assert set(case) == {"board"}
    board = case["board"]
    assert type(board) is list and len(board) == 9 and all(type(row) is list and len(row) == 9 for row in board)
    assert all(cell in {".", "1", "2", "3", "4", "5", "6", "7", "8", "9"} for row in board for cell in row)


T = "class Solution:\n    def transpose(self, matrix):\n"
R = "class Solution:\n    def matrixReshape(self, mat, r, c):\n"
C = "class Solution:\n    def checkValid(self, matrix):\n"
S = "class Solution:\n    def isValidSudoku(self, board):\n"
SETS = ("        rows = [set() for _ in range(9)]\n        cols = [set() for _ in range(9)]\n        beds = [set() for _ in range(9)]\n"
        "        for r in range(9):\n            for c in range(9):\n                d = board[r][c]\n")


class RosalindErrandTests(H.ErrandGradingTests):
    SLUG = "hashbury-rosalind"
    INPUTS = {"hashbury-rosalind-867": transpose_inputs, "hashbury-rosalind-566": reshape_inputs, "hashbury-rosalind-2133": collection_inputs, "boss-rosalind-36": garden_inputs}
    WRONG = {
        "hashbury-rosalind-867": {
            "zip_tuples": (T + "        return list(zip(*matrix))\n", WRONG_ANSWER),
            "assumes_square": (T + "        n = len(matrix)\n        return [[matrix[r][c] for r in range(n)] for c in range(n)]\n", WRONG_ANSWER | {"runtime_error"}),
            "rotates": (T + "        return [list(reversed(col)) for col in zip(*matrix)]\n", WRONG_ANSWER),
        },
        "hashbury-rosalind-566": {
            "column_order": (R + "        rows, cols = len(mat), len(mat[0])\n        if rows * cols != r * c:\n            return mat\n        cells = [mat[i][j] for j in range(cols) for i in range(rows)]\n        return [cells[i * c:(i + 1) * c] for i in range(r)]\n", WRONG_ANSWER),
            "empty_when_it_does_not_fit": (R + "        rows, cols = len(mat), len(mat[0])\n        if rows * cols != r * c:\n            return []\n        cells = [x for row in mat for x in row]\n        return [cells[i * c:(i + 1) * c] for i in range(r)]\n", WRONG_ANSWER),
            "allows_spare_spaces": (R + "        cells = [x for row in mat for x in row]\n        if r * c < len(cells):\n            return mat\n        return [cells[i * c:(i + 1) * c] for i in range(r)]\n", WRONG_ANSWER),
        },
        "hashbury-rosalind-2133": {
            "rows_only": (C + "        n = len(matrix)\n        return all(len(set(row)) == n for row in matrix)\n", WRONG_ANSWER),
            "sums_only": (C + "        n = len(matrix)\n        want = n * (n + 1) // 2\n        return all(sum(row) == want for row in matrix) and all(sum(matrix[r][c] for r in range(n)) == want for c in range(n))\n", WRONG_ANSWER),
        },
        "boss-rosalind-36": {
            "no_beds": (S + SETS + "                if d == '.':\n                    continue\n                if d in rows[r] or d in cols[c]:\n                    return False\n                rows[r].add(d)\n                cols[c].add(d)\n        return True\n", WRONG_ANSWER),
            "every_overlapping_square": (S + "        for r in range(9):\n            for c in range(9):\n                d = board[r][c]\n                if d == '.':\n                    continue\n                for rr in range(9):\n                    for cc in range(9):\n                        if (rr, cc) != (r, c) and board[rr][cc] == d and (rr == r or cc == c or (abs(rr - r) <= 2 and abs(cc - c) <= 2)):\n                            return False\n        return True\n", WRONG_ANSWER),
            "soil_counts_as_a_flower": (S + SETS + "                bed = (r // 3) * 3 + c // 3\n                if d in rows[r] or d in cols[c] or d in beds[bed]:\n                    return False\n                rows[r].add(d)\n                cols[c].add(d)\n                beds[bed].add(d)\n        return True\n", WRONG_ANSWER),
        },
    }


if __name__ == "__main__":
    unittest.main()
