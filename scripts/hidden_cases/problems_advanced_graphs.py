"""Hidden Submit cases for the Advanced Graphs problem set (problems-advanced-graphs). GENERATED: do not edit.

Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at
c8ed347: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an
independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are
pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.
Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""
from __future__ import annotations

CASES = {
    "lc-743-network-delay-time": [
        # start is not machine 1
        ({'times': [[2, 1, 3], [2, 3, 7]], 'n': 3, 'k': 2}, 7),
        # zero delay links
        ({'times': [[1, 2, 0], [2, 3, 0]], 'n': 3, 'k': 1}, 0),
        # the answer is the slowest arrival, not the sum
        ({'times': [[1, 2, 9], [1, 3, 4], [1, 4, 2]], 'n': 4, 'k': 1}, 9),
        # a loop back to the start
        ({'times': [[1, 2, 1], [2, 1, 1], [2, 3, 1]], 'n': 3, 'k': 1}, 2),
        # 40 machines with many routes
        ({"times": [[i, j, (j - i) * 2 - 1] for i in range(1, 41) for j in range(40, i, -1)], "n": 40, "k": 1}, 39),
    ],
    "lc-787-cheapest-flights-within-k-stops": [
        # too many stops needed
        ({'n': 4, 'flights': [[0, 1, 1], [1, 2, 1], [2, 3, 1]], 'src': 0, 'dst': 3, 'k': 1}, -1),
        # flights are one way
        ({'n': 2, 'flights': [[1, 0, 5]], 'src': 0, 'dst': 1, 'k': 1}, -1),
        # flights listed in route order still count one at a time
        ({'n': 4, 'flights': [[0, 1, 1], [1, 2, 1], [2, 3, 1]], 'src': 0, 'dst': 3, 'k': 0}, -1),
        # the cheapest way to a middle city uses too many stops
        ({'n': 4, 'flights': [[0, 1, 1], [1, 2, 1], [0, 2, 5], [2, 3, 2]], 'src': 0, 'dst': 3, 'k': 1}, 7),
        # 40 cities with many routes
        ({"n": 40, "flights": [[i, j, (j - i) ** 2] for i in range(40) for j in range(39, i, -1)], "src": 0, "dst": 39, "k": 39}, 39),
    ],
    "lc-1584-min-cost-to-connect-all-points": [
        # five points
        ({'points': [[0, 0], [2, 2], [3, 10], [5, 2], [7, 0]]}, 20),
        # a chain in input order is not cheapest
        ({'points': [[0, 0], [10, 0], [1, 0], [9, 0]]}, 10),
        # a star from the first point is not cheapest
        ({'points': [[0, 0], [2, 0], [4, 0], [6, 0]]}, 6),
        # two close pairs far apart
        ({'points': [[0, 0], [0, 1], [99, 0], [99, 1]]}, 101),
        # 300 points on a line, shuffled
        ({"points": [[(i * 7) % 300, 0] for i in range(300)]}, 299),
    ],
    "lc-332-reconstruct-itinerary": [
        # the first choice alphabetically is a dead end
        ({'tickets': [['JFK', 'KUL'], ['JFK', 'NRT'], ['NRT', 'JFK']]}, ['JFK', 'NRT', 'JFK', 'KUL']),
        # the same ticket twice
        ({'tickets': [['JFK', 'AAA'], ['JFK', 'AAA'], ['AAA', 'JFK']]}, ['JFK', 'AAA', 'JFK', 'AAA']),
        # an early wrong turn followed by many loops
        ({'tickets': [['JFK', 'KKK'], ['KKK', 'JFK'], ['JFK', 'AAA'], ['AAA', 'HUB'], ['HUB', 'LAA'], ['LAA', 'HUB'], ['HUB', 'LBA'], ['LBA', 'HUB'], ['HUB', 'LCA'], ['LCA', 'HUB'], ['HUB', 'LDA'], ['LDA', 'HUB'], ['HUB', 'LEA'], ['LEA', 'HUB'], ['HUB', 'LFA'], ['LFA', 'HUB'], ['HUB', 'LGA'], ['LGA', 'HUB'], ['HUB', 'LHA'], ['LHA', 'HUB'], ['HUB', 'LIA'], ['LIA', 'HUB'], ['HUB', 'LJA'], ['LJA', 'HUB'], ['HUB', 'LKA'], ['LKA', 'HUB'], ['HUB', 'LLA'], ['LLA', 'HUB']]}, ['JFK', 'KKK', 'JFK', 'AAA', 'HUB', 'LAA', 'HUB', 'LBA', 'HUB', 'LCA', 'HUB', 'LDA', 'HUB', 'LEA', 'HUB', 'LFA', 'HUB', 'LGA', 'HUB', 'LHA', 'HUB', 'LIA', 'HUB', 'LJA', 'HUB', 'LKA', 'HUB', 'LLA', 'HUB']),
    ],
    "lc-778-swim-in-rising-water": [
        # the start is the highest cell
        ({'grid': [[3, 2], [0, 1]]}, 3),
        # the best route goes around
        ({'grid': [[0, 1, 2], [7, 8, 3], [6, 5, 4]]}, 4),
        # a winding path that turns back on itself
        ({'grid': [[0, 1, 2, 3, 4], [20, 21, 22, 23, 5], [10, 9, 8, 7, 6], [11, 24, 19, 18, 17], [12, 13, 14, 15, 16]]}, 16),
        # 50 by 50 with the answer at the highest value
        ({"grid": [[r * 50 + c for c in range(50)] for r in range(50)]}, 2499),
    ],
}


def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:
    if challenge_id not in CASES:
        raise ValueError(f"unknown problems-advanced-graphs challenge {challenge_id}")
    return [(dict(case), expected) for case, expected in CASES[challenge_id]]
