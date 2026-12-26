"""Hand-reviewed facts the pylearn importer cannot infer, one entry per LeetCode number.

The importer refuses any pylearn problem of an imported pattern that has no entry here, so nothing is guessed. Every
entry is checked against pylearn itself on each import: the parameter names must match Royce's function, the worked
solution must pass every case under the declared grading, and a shrunk input must still be caught by `too_slow`.

Entry keys:
  sig         LeetCode's method line, e.g. "def maxArea(self, height: List[int]) -> int:". Parameter names must equal
              pylearn's (pylearn uses LeetCode's names; `args` renames them when it does not).
  difficulty  "Easy" | "Medium" | "Hard" (LeetCode's), which sets the rewards (REWARDS below).
  grading     optional runner grading contract (runner/quest_runner.py COMPARATORS), e.g. {"comparator": "unordered_groups"}.
  wrapper     "reviewed" when pylearn's tests wrap `solve` (sorting, list(...)) and the comparator above (or exact)
              grades the raw answer the same way. The importer refuses an unreviewed wrapper.
  replay      the pylearn check (by name) that is the last public Run case and the replay case, or "example-N" to
              replay a statement example. Default: the first non-example check whose input is small. The replay must
              stay under runner/tests/test_replay_watchable.py's event cap.
  shrink      {check name: {"args": {param: expr}, "expected": expr, "why": text}} for an input over the runner's
              size cap (MAX_CASE_BYTES): the case gets this smaller input, built by `expr` (plain Python, builtins only).
  slug        LeetCode's URL slug when it is not the title's (Three Sum is "3sum").
  examples    "checks" to show pylearn's "example: ..." checks as the statement's examples (when the docstring's are
              multi-line or use shorthand names), or a list of {"args", "expected", "why"?}.
  brief       the one-line goal on the Quests page, when the statement's task sentence reads badly.
  too_slow    a correct but too slow answer (LeetCode signature). The tests prove the large case still fails it.
  skip        why this problem is not imported (it stays listed in the importer's output and the PR).
  oracle      {check name: function(*inputs) -> expected} where pylearn checks a property ("all valid and different")
              instead of a value: an independent brute force supplies the expected answer.
  split       {check name: [call indexes]} for a sweep check (one solve call per item, a list of expected values):
              the chosen calls become separate cases with pylearn's expected value for each.
  cast        "float" when LeetCode's answer is a float and pylearn writes whole ones as ints (2 for 2.0).
  rewrite     {old text: (new text, why)} for a worked-solution line the runner refuses (a dunder): an exact equivalent.
  drop        {check name: why} for a pylearn check that cannot be one case (it calls solve many times, or its oracle
              would be too big to store) and is not imported. The other checks must still cover the problem.
"""
from __future__ import annotations

PYLEARN_REPO = "https://github.com/roycekim99/pylearn"
PYLEARN_SHA = "c8ed347"  # roycekim99/pylearn main, reviewed 2026-12-25
CREDIT = {"author": "Royce Kim", "project": "pylearn", "url": PYLEARN_REPO, "license": "MIT"}

# Problem-set rewards by LeetCode difficulty (Medium matches problems-graphs).
REWARDS = {"Easy": {"xp": 25, "gold": 10}, "Medium": {"xp": 40, "gold": 15}, "Hard": {"xp": 60, "gold": 25}}
DIFFICULTY_LEVEL = {"Easy": 1, "Medium": 2, "Hard": 3}

# pylearn `Pattern:` -> the Quest Coder problem set it lands in.
PATTERNS = {
    "Two pointers": {"slug": "problems-two-pointers", "category": "Two Pointers", "concepts": ["two_pointers", "greedy"]},
    "Sliding window": {"slug": "problems-sliding-window", "category": "Sliding Window", "concepts": ["sliding_window", "hashing"]},
    "Stack": {"slug": "problems-stack", "category": "Stack", "concepts": ["stack", "monotonic_stack"]},
    "Binary search": {"slug": "problems-binary-search", "category": "Binary Search", "concepts": ["binary_search"]},
    "Intervals": {"slug": "problems-intervals", "category": "Intervals", "concepts": ["intervals", "sorting"]},
    "Greedy": {"slug": "problems-greedy", "category": "Greedy", "concepts": ["greedy"]},
    "Bit manipulation": {"slug": "problems-bit-manipulation", "category": "Bit Manipulation", "concepts": ["bit_manipulation"]},
    "Math and geometry": {"slug": "problems-math-geometry", "category": "Math & Geometry", "concepts": ["math", "matrix"]},
    "Heap / priority queue": {"slug": "problems-heap", "category": "Heap / Priority Queue", "concepts": ["heap"]},
    "Backtracking": {"slug": "problems-backtracking", "category": "Backtracking", "concepts": ["backtracking", "recursion"]},
    "Tries": {"slug": "problems-tries", "category": "Tries", "concepts": ["trie"]},
    "1-D dynamic programming": {"slug": "problems-1d-dp", "category": "1-D DP", "concepts": ["dynamic_programming"]},
    "2-D dynamic programming": {"slug": "problems-2d-dp", "category": "2-D DP", "concepts": ["dynamic_programming"]},
    # A second pack in the Graphs category: problems-graphs (LC 200, LeetCode's text) is hand-made and stays as it is.
    "Graphs": {"slug": "problems-graphs-pylearn", "category": "Graphs", "concepts": ["graphs", "bfs", "dfs"]},
    "Advanced graphs": {"slug": "problems-advanced-graphs", "category": "Advanced Graphs", "concepts": ["graphs", "shortest_paths"]},
}

# Not imported (Eric, 2026-12-26): pylearn's 9 Arrays and hashing problems are all Hashbury bosses already, and the
# game should not teach a problem twice. Problems other regions already teach are skipped the same way (ALREADY).

# Reasons shared by several skips.
ALREADY = "already taught in {} (the game does not teach a problem twice)"
DESIGN_CLASS = "a design class (several method calls per case); needs the M4 design-class contract"
IN_PLACE = "changes its input in place and returns nothing; needs an in-place contract (grade the input afterwards, M3)"
ANY_ANSWER = "several different answers are right; needs an any-valid-answer check (a runner contract)"
FLOAT = "the answer is a float; needs a tolerance comparator (a runner contract)"
GRAPH_NODE = "takes and returns graph node objects; needs the M4 node contract"


def n_queens_boards(n: int) -> list[list[str]]:
    """Brute-force oracle for N-Queens: every column order (one queen per row and column), kept when no two share a
    diagonal."""
    from itertools import permutations

    boards = []
    for cols in permutations(range(n)):
        if all(abs(cols[i] - cols[j]) != j - i for i in range(n) for j in range(i + 1, n)):
            boards.append(["." * c + "Q" + "." * (n - c - 1) for c in cols])
    return sorted(boards)


def valid_parentheses(n: int) -> list[str]:
    """Brute-force oracle for Generate Parentheses: every string of n "(" and n ")", kept when balanced."""
    found = []
    for bits in range(1 << 2 * n):
        text = "".join("(" if bits >> i & 1 else ")" for i in range(2 * n))
        depth = 0
        for ch in text:
            depth += 1 if ch == "(" else -1
            if depth < 0:
                break
        if depth == 0 and text.count("(") == n:
            found.append(text)
    return sorted(found)

PROBLEMS: dict[int, dict] = {
    # --- Sliding window -------------------------------------------------------------------------------------------
    3: {
        "sig": "def lengthOfLongestSubstring(self, s: str) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        best = 0
        for i in range(len(s)):
            for j in range(i + 1, len(s) + 1):
                if len(set(s[i:j])) == j - i:
                    best = max(best, j - i)
        return best
""",
    },
    76: {
        "sig": "def minWindow(self, s: str, t: str) -> str:",
        "difficulty": "Hard",
        "too_slow": """class Solution:
    def minWindow(self, s: str, t: str) -> str:
        need = {}
        for ch in t:
            need[ch] = need.get(ch, 0) + 1
        best = ""
        for i in range(len(s)):
            have = {}
            for j in range(i, len(s)):
                have[s[j]] = have.get(s[j], 0) + 1
                if all(have.get(ch, 0) >= n for ch, n in need.items()):
                    if not best or j - i + 1 < len(best):
                        best = s[i:j + 1]
                    break
        return best
""",
    },
    121: {
        "sig": "def maxProfit(self, prices: List[int]) -> int:",
        "difficulty": "Easy",
        "shrink": {"largest input": {
            "args": {"prices": "list(range(2_000, 0, -1)) * 10"}, "expected": "1999",
            "why": "pylearn repeats 10,000 falling prices 10 times; 2,000 keeps a failed Submit's replay under the runner's 1 MB output cap",
        }},
        "too_slow": """class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        best = 0
        for i in range(len(prices)):
            for j in range(i + 1, len(prices)):
                best = max(best, prices[j] - prices[i])
        return best
""",
    },
    239: {
        "sig": "def maxSlidingWindow(self, nums: List[int], k: int) -> List[int]:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn wraps the answer in list(...); LeetCode's answer is a list, graded exactly
        "shrink": {"largest input with a wide window": {
            "args": {"nums": "[10_000 - i // 5 for i in range(6_000)]", "k": "3_000"},
            "expected": "[10_000 - i // 5 for i in range(3_001)]",
            "why": "pylearn uses 100,000 numbers and k = 50,000; 6,000 and k = 3,000 keep a failed Submit's reply (input, answer and the player's answer) under the runner's 1 MB output cap",
        }},
        # No too_slow: the natural brute force finishes in 0.05 s (max of each slice runs in C) at the 6,000 numbers the 1 MB reply cap allows at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    424: {
        "sig": "def characterReplacement(self, s: str, k: int) -> int:",
        "difficulty": "Medium",
        "brief": "Return the longest run of one letter you can make by changing at most k letters.",
        "too_slow": """class Solution:
    def characterReplacement(self, s: str, k: int) -> int:
        best = 0
        for i in range(len(s)):
            counts = {}
            for j in range(i, len(s)):
                counts[s[j]] = counts.get(s[j], 0) + 1
                if j - i + 1 - max(counts.values()) <= k:
                    best = max(best, j - i + 1)
        return best
""",
    },
    567: {
        "sig": "def checkInclusion(self, s1: str, s2: str) -> bool:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(s1, s2) just calls solve(s1, s2)
        # No too_slow: the natural brute force finishes in 0.7 s (recounting every window) at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    # --- Stack ----------------------------------------------------------------------------------------------------
    20: {
        "sig": "def isValid(self, s: str) -> bool:",
        "difficulty": "Easy",
    },
    22: {
        "sig": "def generateParenthesis(self, n: int) -> List[str]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the strings or checks they are valid and different; any order is right
        "oracle": {name: valid_parentheses for name in (
            "n = 4: 14 valid and different strings", "n = 5: 42 valid and different strings",
            "largest n = 8: 1430 valid and different strings")},
        "replay": "example-2",  # n = 3 is 138 trace events, over the replay cap; n = 2 is watchable
    },
    84: {
        "sig": "def largestRectangleArea(self, heights: List[int]) -> int:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn's run(heights) just calls solve(heights)
        "shrink": {"large rising histogram": {
            "args": {"heights": "[i // 3 + 1 for i in range(12_000)]"},
            "expected": "max(h * (12_000 - 3 * (h - 1)) for h in range(1, 4_001))",
            "why": "pylearn uses 30,000 bars; 12,000 fits the region's 48 KiB gzipped cap (distinct numbers barely compress)",
        }},
        "too_slow": """class Solution:
    def largestRectangleArea(self, heights: List[int]) -> int:
        best = 0
        for i in range(len(heights)):
            low = heights[i]
            for j in range(i, len(heights)):
                low = min(low, heights[j])
                best = max(best, low * (j - i + 1))
        return best
""",
    },
    150: {
        "sig": "def evalRPN(self, tokens: List[str]) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(text) passes text.split(), the tokens LeetCode gives
    },
    155: {"skip": DESIGN_CLASS},
    739: {
        "sig": "def dailyTemperatures(self, temperatures: List[int]) -> List[int]:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn wraps the answer in list(...); LeetCode's answer is a list, graded exactly
        "shrink": {"largest input, warm day at the very end": {
            "args": {"temperatures": "[50] * 3_999 + [90]"}, "expected": "list(range(3_999, -1, -1))",
            "why": "pylearn uses 100,000 days; 4,000 fits the region's 48 KiB gzipped cap (distinct numbers barely compress): the answer is a list of distinct numbers as long as the input",
        }},
        "too_slow": """class Solution:
    def dailyTemperatures(self, temperatures: List[int]) -> List[int]:
        out = [0] * len(temperatures)
        for i in range(len(temperatures)):
            for j in range(i + 1, len(temperatures)):
                if temperatures[j] > temperatures[i]:
                    out[i] = j - i
                    break
        return out
""",
    },
    853: {
        "sig": "def carFleet(self, target: int, position: List[int], speed: List[int]) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(target, position, speed) just calls solve(...)
        "shrink": {"many cars that never meet": {
            "args": {"target": "1_000_000", "position": "list(range(4_000))", "speed": "list(range(1, 4_001))"},
            "expected": "4_000",
            "why": "pylearn uses 30,000 cars; 4,000 fits the region's 48 KiB gzipped cap (distinct numbers barely compress)",
        }},
        "too_slow": """class Solution:
    def carFleet(self, target: int, position: List[int], speed: List[int]) -> int:
        times = [(target - p) / s for p, s in zip(position, speed)]
        fleets = 0
        for i in range(len(position)):
            # car i leads a fleet when no car ahead of it arrives later
            if all(not (position[j] > position[i] and times[j] >= times[i]) for j in range(len(position))):
                fleets += 1
        return fleets
""",
    },
    # --- Binary search -----------------------------------------------------------------------------------------------
    4: {
        "sig": "def findMedianSortedArrays(self, nums1: List[int], nums2: List[int]) -> float:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn's run(a, b) just calls solve(a, b)
        "drop": {"many small random pairs (shows a failing pair)": "297 random pairs in one check (one Submit case each would be 297); the named edge cases stay"},
        "cast": "float",  # LeetCode returns the median as a float (2.0); pylearn writes 2
    },
    33: {"skip": ALREADY.format("the Spun Vault (its boss, the Mimic King)")},
    74: {
        "sig": "def searchMatrix(self, matrix: List[List[int]], target: int) -> bool:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(matrix, target) just calls solve(matrix, target)
        "split": {"below the smallest and above the largest": [0, 1]},
        "drop": {
            "every value and gap in a 3 x 5 grid": "one all(...) over 31 searches; the named cases cover the same edges",
            "every value and gap in a 5 x 3 grid": "one all(...) over 31 searches; the named cases cover the same edges",
        },
    },
    153: {"skip": ALREADY.format("the Spun Vault (Quest 2, find the seam)")},
    704: {"skip": ALREADY.format("the Spun Vault (Quest 1, the keeper's ledger)")},
    875: {
        "sig": "def minEatingSpeed(self, piles: List[int], h: int) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(piles, h) just calls solve(piles, h)
        "too_slow": """class Solution:
    def minEatingSpeed(self, piles: List[int], h: int) -> int:
        k = 1
        while sum((p + k - 1) // k for p in piles) > h:
            k += 1
        return k
""",
        "shrink": {"huge piles and few hours": {
            "args": {"piles": "[1_000_000_000] * 4_000", "h": "4_000"}, "expected": "1_000_000_000",
            "why": "pylearn uses 10,000 piles; the reference's 30 passes over them took 0.6 s of the 2 s case limit in the runner (which counts every read)",
        }},
    },
    981: {"skip": DESIGN_CLASS},
    # --- Intervals ---------------------------------------------------------------------------------------------------
    56: {
        "sig": "def merge(self, intervals: List[List[int]]) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the merged intervals; any order is right on LeetCode
        # No too_slow: the natural brute force finishes in about 0.9 s (pairwise merging of 10,000 intervals, the 150 KB input cap) at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    57: {
        "sig": "def insert(self, intervals: List[List[int]], newInterval: List[int]) -> List[List[int]]:",
        "difficulty": "Medium",
        "args": {"new_interval": "newInterval"},  # pylearn's names -> LeetCode's
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "brief": "Insert `newInterval` into sorted, non-overlapping intervals and merge where needed.",
    },
    252: {
        "sig": "def canAttendMeetings(self, intervals: List[List[int]]) -> bool:",
        "difficulty": "Easy",
        "too_slow": """class Solution:
    def canAttendMeetings(self, intervals: List[List[int]]) -> bool:
        for i in range(len(intervals)):
            for j in range(i + 1, len(intervals)):
                a, b = intervals[i], intervals[j]
                if a[0] < b[1] and b[0] < a[1]:
                    return False
        return True
""",
    },
    253: {
        "sig": "def minMeetingRooms(self, intervals: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def minMeetingRooms(self, intervals: List[List[int]]) -> int:
        best = 0
        for start, _ in intervals:
            best = max(best, sum(1 for a, b in intervals if a <= start < b))
        return best
""",
    },
    435: {
        "sig": "def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "shrink": {"largest input, a chain that only touches": {
            "args": {"intervals": "[[i, i + 1] for i in range(4_499, -4_501, -1)]"}, "expected": "0",
            "why": "pylearn chains 100,000 intervals; 9,000 fit the runner's 150 KB input cap",
        }},
        "too_slow": """class Solution:
    def eraseOverlapIntervals(self, intervals: List[List[int]]) -> int:
        intervals = sorted(intervals, key=lambda x: x[1])
        keep = [1] * len(intervals)
        for i in range(len(intervals)):
            for j in range(i):
                if intervals[j][1] <= intervals[i][0]:
                    keep[i] = max(keep[i], keep[j] + 1)
        return len(intervals) - max(keep, default=0)
""",
    },
    1851: {
        "sig": "def minInterval(self, intervals: List[List[int]], queries: List[int]) -> List[int]:",
        "difficulty": "Hard",
        "too_slow": """class Solution:
    def minInterval(self, intervals: List[List[int]], queries: List[int]) -> List[int]:
        out = []
        for q in queries:
            best = -1
            for left, right in intervals:
                if left <= q <= right and (best == -1 or right - left + 1 < best):
                    best = right - left + 1
            out.append(best)
        return out
""",
        "brief": "For each query, return the size of the smallest interval that contains it.",
    },
    # --- Greedy ------------------------------------------------------------------------------------------------------
    45: {
        "sig": "def jump(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def jump(self, nums: List[int]) -> int:
        n = len(nums)
        steps = [0] + [n] * (n - 1)
        for j in range(1, n):
            for i in range(j):
                if i + nums[i] >= j and steps[i] + 1 < steps[j]:
                    steps[j] = steps[i] + 1
        return steps[-1]
""",
    },
    53: {
        "sig": "def maxSubArray(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "shrink": {"largest input": {
            "args": {"nums": "[2, -1] * 9_999 + [1, 1]"}, "expected": "10_001",
            "why": "pylearn repeats the pair 49,999 times; 9,999 fit the runner's 150 KB input cap",
        }},
        "too_slow": """class Solution:
    def maxSubArray(self, nums: List[int]) -> int:
        best = nums[0]
        for i in range(len(nums)):
            total = 0
            for j in range(i, len(nums)):
                total += nums[j]
                best = max(best, total)
        return best
""",
    },
    55: {
        "sig": "def canJump(self, nums: List[int]) -> bool:",
        "difficulty": "Medium",
        # No too_slow: the natural brute force finishes in 0.4 s (marking every reachable index) at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    134: {
        "sig": "def canCompleteCircuit(self, gas: List[int], cost: List[int]) -> int:",
        "difficulty": "Medium",
        "shrink": {"100 000 stations": {
            "args": {"gas": "[1] * 14_999 + [2]", "cost": "[1] * 14_998 + [2, 1]"}, "expected": "14_999",
            "why": "pylearn uses 100,000 stations; 15,000 fit the runner's 150 KB input cap",
        }},
        "too_slow": """class Solution:
    def canCompleteCircuit(self, gas: List[int], cost: List[int]) -> int:
        n = len(gas)
        for start in range(n):
            tank = 0
            for step in range(n):
                i = (start + step) % n
                tank += gas[i] - cost[i]
                if tank < 0:
                    break
            else:
                return start
        return -1
""",
    },
    678: {
        "sig": "def checkValidString(self, s: str) -> bool:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def checkValidString(self, s: str) -> bool:
        def ok(i, open_count):
            if open_count < 0:
                return False
            if i == len(s):
                return open_count == 0
            if s[i] == "(":
                return ok(i + 1, open_count + 1)
            if s[i] == ")":
                return ok(i + 1, open_count - 1)
            return ok(i + 1, open_count + 1) or ok(i + 1, open_count - 1) or ok(i + 1, open_count)
        return ok(0, 0)
""",
        "brief": "Return True if `s`, with each `*` as (, ) or nothing, can be balanced.",
    },
    763: {
        "sig": "def partitionLabels(self, s: str) -> List[int]:",
        "difficulty": "Medium",
        "brief": "Cut `s` into as many pieces as possible so each letter is in one piece; return their lengths.",
    },
    846: {
        "sig": "def isNStraightHand(self, hand: List[int], groupSize: int) -> bool:",
        "difficulty": "Medium",
        "args": {"group_size": "groupSize"},  # pylearn's names -> LeetCode's
        "brief": "Return True if `hand` splits into runs of `groupSize` consecutive cards.",
    },
    1899: {
        "sig": "def mergeTriplets(self, triplets: List[List[int]], target: List[int]) -> bool:",
        "difficulty": "Medium",
        "shrink": {"100 000 triplets": {
            "args": {"triplets": "[[1000, 1, 1], *[[1, 1, 1]] * 9_998, [1, 1000, 1000]]", "target": "[1000, 1000, 1000]"},
            "expected": "True",
            "why": "pylearn uses 100,000 triplets; 10,000 fit the runner's 150 KB input cap",
        }},
        "brief": "Return True if merging some triplets with max() can make `target`.",
    },
    # --- Bit manipulation --------------------------------------------------------------------------------------------
    7: {
        "sig": "def reverse(self, x: int) -> int:",
        "difficulty": "Medium",
    },
    136: {
        "sig": "def singleNumber(self, nums: List[int]) -> int:",
        "difficulty": "Easy",
        "shrink": {"29 999 values": {
            "args": {"nums": "list(range(-4_000, 3_999)) * 2 + [30_000]"}, "expected": "30_000",
            "why": "pylearn pairs 14,999 values; 7,999 pairs (15,999 values) fit the runner's 150 KB input cap",
        }},
        "too_slow": """class Solution:
    def singleNumber(self, nums: List[int]) -> int:
        for x in nums:
            count = 0
            for y in nums:
                if y == x:
                    count += 1
            if count == 1:
                return x
        return 0
""",
        "brief": "Every number appears twice except one: return that single number.",
    },
    190: {
        "sig": "def reverseBits(self, n: int) -> int:",
        "difficulty": "Easy",
        "brief": "Return `n` with its 32 bits in reverse order.",
    },
    191: {
        "sig": "def hammingWeight(self, n: int) -> int:",
        "difficulty": "Easy",
    },
    268: {
        "sig": "def missingNumber(self, nums: List[int]) -> int:",
        "difficulty": "Easy",
        "brief": "`nums` holds n distinct numbers from 0..n: return the one that is missing.",
    },
    338: {
        "sig": "def countBits(self, n: int) -> List[int]:",
        "difficulty": "Easy",
        "shrink": {"largest input": {
            "args": {"n": "30_000"}, "expected": '[bin(i).count("1") for i in range(30_001)]',
            "why": "pylearn uses n = 100,000; the answer is n + 1 numbers, and 30,000 keeps the reply under the runner's 1 MB output cap",
        }},
        "brief": "For every i from 0 to `n`, return how many 1 bits i has.",
    },
    371: {
        "sig": "def getSum(self, a: int, b: int) -> int:",
        "difficulty": "Medium",
        "brief": "Return the sum of `a` and `b` without using + or -.",
    },
    # --- Math and geometry -------------------------------------------------------------------------------------------
    43: {
        "sig": "def multiply(self, num1: str, num2: str) -> str:",
        "difficulty": "Medium",
        "brief": "Multiply two non-negative integers given as strings and return the product as a string.",
    },
    48: {"skip": IN_PLACE},
    50: {"skip": FLOAT},
    54: {
        "sig": "def spiralOrder(self, matrix: List[List[int]]) -> List[int]:",
        "difficulty": "Medium",
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
    },
    66: {
        "sig": "def plusOne(self, digits: List[int]) -> List[int]:",
        "difficulty": "Easy",
        "brief": "Add one to a large integer given as a list of digits.",
    },
    73: {"skip": IN_PLACE},
    202: {
        "sig": "def isHappy(self, n: int) -> bool:",
        "difficulty": "Easy",
        "brief": "Return True if repeatedly summing the squares of the digits of `n` reaches 1.",
    },
    2013: {"skip": DESIGN_CLASS},
    # --- Heap / priority queue ---------------------------------------------------------------------------------------
    215: {
        "sig": "def findKthLargest(self, nums: List[int], k: int) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn passes a copy of nums
        "shrink": {"100,000 values with k in the middle": {
            "args": {"nums": "[(i * 7919) % 20001 - 10000 for i in range(20_000)]", "k": "10_000"},
            "expected": "sorted([(i * 7919) % 20001 - 10000 for i in range(20_000)], reverse=True)[9_999]",
            "why": "pylearn uses 100,000 values; 20,000 fit the runner's 150 KB input cap (the answer is sorting's, as in pylearn)",
        }},
        # No too_slow: the natural brute force finishes in about 1.9 s (k selection passes), too close to the 2 s limit to prove at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    295: {"skip": DESIGN_CLASS},
    355: {"skip": DESIGN_CLASS},
    621: {
        "sig": "def leastInterval(self, tasks: List[str], n: int) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn passes list(tasks): the letters as a list, as LeetCode does
    },
    703: {"skip": DESIGN_CLASS},
    973: {
        "sig": "def kClosest(self, points: List[List[int]], k: int) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the points; any order is right on LeetCode
        "drop": {"the same point twice": "duplicate points need an any-order list that allows repeats; unordered_distinct refuses repeats"},
    },
    1046: {
        "sig": "def lastStoneWeight(self, stones: List[int]) -> int:",
        "difficulty": "Easy",
    },
    # --- Backtracking ------------------------------------------------------------------------------------------------
    17: {
        "sig": "def letterCombinations(self, digits: str) -> List[str]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the strings; any order is right
    },
    39: {
        "sig": "def combinationSum(self, candidates: List[int], target: int) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_groups"},
        "wrapper": "reviewed",  # pylearn sorts each combination and the list; any order is right
    },
    40: {
        "sig": "def combinationSum2(self, candidates: List[int], target: int) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_groups"},
        "wrapper": "reviewed",  # pylearn sorts each combination and the list; any order is right
        "too_slow": """class Solution:
    def combinationSum2(self, candidates: List[int], target: int) -> List[List[int]]:
        found = set()
        def go(i, chosen, total):
            if total == target:
                found.add(tuple(sorted(chosen)))
                return
            if i == len(candidates) or total > target:
                return
            go(i + 1, chosen + [candidates[i]], total + candidates[i])
            go(i + 1, chosen, total)
        go(0, [], 0)
        return [list(t) for t in found]
""",
    },
    46: {
        "sig": "def permute(self, nums: List[int]) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the permutations; any order is right
    },
    51: {
        "sig": "def solveNQueens(self, n: int) -> List[List[str]]:",
        "difficulty": "Hard",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the boards or checks them; any order of boards is right
        "oracle": {name: n_queens_boards for name in (
            "n = 5 has 10 valid placements", "n = 6 has 4 valid placements", "n = 9 has 352 valid placements")},
        "brief": "Return every way to place `n` queens on an n x n board so none attack each other.",
    },
    78: {
        "sig": "def subsets(self, nums: List[int]) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_groups"},
        "wrapper": "reviewed",  # pylearn sorts each subset and the list; any order is right
    },
    79: {
        "sig": "def exist(self, board: List[List[str]], word: str) -> bool:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn turns each row string into a list of letters, LeetCode's board
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
    },
    90: {
        "sig": "def subsetsWithDup(self, nums: List[int]) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_groups"},
        "wrapper": "reviewed",  # pylearn sorts each subset and the list; any order is right
    },
    131: {
        "sig": "def partition(self, s: str) -> List[List[str]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn sorts the partitions; any order of partitions is right
        "drop": {"sixteen equal letters": "its answer is 32,768 partitions, far over the runner's size caps"},
        "brief": "Return every way to cut `s` into pieces that are all palindromes.",
    },
    # --- Tries -------------------------------------------------------------------------------------------------------
    208: {"skip": DESIGN_CLASS},
    211: {"skip": DESIGN_CLASS},
    212: {
        "sig": "def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:",
        "difficulty": "Hard",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn turns row strings into letter lists and sorts the words; any order is right
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "too_slow": """class Solution:
    def findWords(self, board: List[List[str]], words: List[str]) -> List[str]:
        rows, cols = len(board), len(board[0])
        def exist(word):
            def dfs(r, c, i, seen):
                if i == len(word):
                    return True
                if not (0 <= r < rows and 0 <= c < cols) or (r, c) in seen or board[r][c] != word[i]:
                    return False
                seen.add((r, c))
                found = any(dfs(r + dr, c + dc, i + 1, seen) for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                seen.discard((r, c))
                return found
            return any(dfs(r, c, 0, set()) for r in range(rows) for c in range(cols))
        return [w for w in dict.fromkeys(words) if exist(w)]
""",
    },
    # --- 1-D dynamic programming -------------------------------------------------------------------------------------
    5: {"skip": ANY_ANSWER},
    70: {"skip": ALREADY.format("the Forest of Patience (its boss, Old Bramblehorn)")},
    91: {
        "sig": "def numDecodings(self, s: str) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def numDecodings(self, s: str) -> int:
        def ways(i):
            if i == len(s):
                return 1
            if s[i] == "0":
                return 0
            total = ways(i + 1)
            if i + 1 < len(s) and int(s[i:i + 2]) <= 26:
                total += ways(i + 2)
            return total
        return ways(0)
""",
    },
    139: {
        "sig": "def wordBreak(self, s: str, wordDict: List[str]) -> bool:",
        "difficulty": "Medium",
        "args": {"word_dict": "wordDict"},  # pylearn's names -> LeetCode's
        "too_slow": """class Solution:
    def wordBreak(self, s: str, wordDict: List[str]) -> bool:
        def can(i):
            if i == len(s):
                return True
            return any(s.startswith(w, i) and can(i + len(w)) for w in wordDict)
        return can(0)
""",
    },
    152: {
        "sig": "def maxProduct(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def maxProduct(self, nums: List[int]) -> int:
        best = nums[0]
        for i in range(len(nums)):
            product = 1
            for j in range(i, len(nums)):
                product *= nums[j]
                best = max(best, product)
        return best
""",
        "brief": "Return the largest product of a contiguous subarray of `nums`.",
    },
    198: {
        "sig": "def rob(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def rob(self, nums: List[int]) -> int:
        def best(i):
            if i >= len(nums):
                return 0
            return max(best(i + 1), nums[i] + best(i + 2))
        return best(0)
""",
        "brief": "Return the most money you can rob from houses in a row without robbing two neighbours.",
    },
    213: {
        "sig": "def rob(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def rob(self, nums: List[int]) -> int:
        if len(nums) == 1:
            return nums[0]
        def best(i, end):
            if i >= end:
                return 0
            return max(best(i + 1, end), nums[i] + best(i + 2, end))
        return max(best(0, len(nums) - 1), best(1, len(nums)))
""",
        "brief": "Return the most money you can rob from houses in a circle without robbing two neighbours.",
    },
    300: {
        "sig": "def lengthOfLIS(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def lengthOfLIS(self, nums: List[int]) -> int:
        def longest(i, prev):
            if i == len(nums):
                return 0
            skip = longest(i + 1, prev)
            if prev is None or nums[i] > prev:
                return max(skip, 1 + longest(i + 1, nums[i]))
            return skip
        return longest(0, None)
""",
        "brief": "Return the length of the longest strictly increasing subsequence of `nums`.",
    },
    322: {
        "sig": "def coinChange(self, coins: List[int], amount: int) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        best = -1
        stack = [(0, 0, 0)]  # every multiset of coins, no memo: (next coin, total, count)
        while stack:
            i, total, count = stack.pop()
            if total == amount:
                if best == -1 or count < best:
                    best = count
                continue
            if i == len(coins) or total > amount:
                continue
            stack.append((i + 1, total, count))
            stack.append((i, total + coins[i], count + 1))
        return best
""",
    },
    416: {
        "sig": "def canPartition(self, nums: List[int]) -> bool:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def canPartition(self, nums: List[int]) -> bool:
        total = sum(nums)
        if total % 2:
            return False
        def pick(i, left):
            if left == 0:
                return True
            if i == len(nums) or left < 0:
                return False
            return pick(i + 1, left - nums[i]) or pick(i + 1, left)
        return pick(0, total // 2)
""",
        "brief": "Return True if `nums` can be split into two groups with equal sums.",
    },
    647: {
        "sig": "def countSubstrings(self, s: str) -> int:",
        "difficulty": "Medium",
    },
    746: {"skip": ALREADY.format("the Forest of Patience (Quest 3)")},
    # --- 2-D dynamic programming -------------------------------------------------------------------------------------
    10: {
        "sig": "def isMatch(self, s: str, p: str) -> bool:",
        "difficulty": "Hard",
        # No too_slow: the natural brute force finishes in about 1.8 s (plain recursion), too close to the 2 s limit to prove at pylearn's (or the size-capped) input, so the large case only checks scale
        "brief": "Return True if pattern `p`, with `.` and `*`, matches all of `s`.",
    },
    62: {
        "sig": "def uniquePaths(self, m: int, n: int) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def uniquePaths(self, m: int, n: int) -> int:
        def paths(r, c):
            if r == m - 1 or c == n - 1:
                return 1
            return paths(r + 1, c) + paths(r, c + 1)
        return paths(0, 0)
""",
    },
    72: {
        "sig": "def minDistance(self, word1: str, word2: str) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def minDistance(self, word1: str, word2: str) -> int:
        def dist(i, j):
            if i == len(word1):
                return len(word2) - j
            if j == len(word2):
                return len(word1) - i
            if word1[i] == word2[j]:
                return dist(i + 1, j + 1)
            return 1 + min(dist(i + 1, j), dist(i, j + 1), dist(i + 1, j + 1))
        return dist(0, 0)
""",
    },
    97: {
        "sig": "def isInterleave(self, s1: str, s2: str, s3: str) -> bool:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def isInterleave(self, s1: str, s2: str, s3: str) -> bool:
        if len(s1) + len(s2) != len(s3):
            return False
        def ok(i, j):
            if i + j == len(s3):
                return True
            return (i < len(s1) and s1[i] == s3[i + j] and ok(i + 1, j)) or \
                (j < len(s2) and s2[j] == s3[i + j] and ok(i, j + 1))
        return ok(0, 0)
""",
        "brief": "Return True if `s3` interleaves `s1` and `s2`, keeping each one's order.",
    },
    115: {
        "sig": "def numDistinct(self, s: str, t: str) -> int:",
        "difficulty": "Hard",
        "too_slow": """class Solution:
    def numDistinct(self, s: str, t: str) -> int:
        def count(i, j):
            if j == len(t):
                return 1
            if i == len(s):
                return 0
            total = count(i + 1, j)
            if s[i] == t[j]:
                total += count(i + 1, j + 1)
            return total
        return count(0, 0)
""",
    },
    309: {
        "sig": "def maxProfit(self, prices: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def maxProfit(self, prices: List[int]) -> int:
        n = len(prices)
        best = [0] * (n + 1)  # best[i]: the best profit using days before i
        for i in range(1, n + 1):
            best[i] = best[i - 1]
            for j in range(i - 1):
                gain = prices[i - 1] - prices[j] + (best[j - 1] if j >= 1 else 0)
                best[i] = max(best[i], gain)
        return best[n]
""",
    },
    312: {
        "sig": "def maxCoins(self, nums: List[int]) -> int:",
        "difficulty": "Hard",
        "too_slow": """class Solution:
    def maxCoins(self, nums: List[int]) -> int:
        def best(left):
            if not left:
                return 0
            top = 0
            for i in range(len(left)):
                a = left[i - 1] if i > 0 else 1
                b = left[i + 1] if i + 1 < len(left) else 1
                top = max(top, a * left[i] * b + best(left[:i] + left[i + 1:]))
            return top
        return best(list(nums))
""",
        "brief": "Return the most coins you can collect by bursting every balloon.",
    },
    329: {
        "sig": "def longestIncreasingPath(self, matrix: List[List[int]]) -> int:",
        "difficulty": "Hard",
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "too_slow": """class Solution:
    def longestIncreasingPath(self, matrix: List[List[int]]) -> int:
        rows, cols = len(matrix), len(matrix[0])
        def walk(r, c):
            best = 1
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols and matrix[nr][nc] > matrix[r][c]:
                    best = max(best, 1 + walk(nr, nc))
            return best
        return max(walk(r, c) for r in range(rows) for c in range(cols))
""",
        "brief": "Return the length of the longest strictly increasing path in the grid.",
    },
    494: {
        "sig": "def findTargetSumWays(self, nums: List[int], target: int) -> int:",
        "difficulty": "Medium",
        "split": {"20 numbers, 21 different targets": [0, 5, 10, 15, 20]},  # targets -1000, -500, 0, 500, 1000
    },
    518: {
        "sig": "def change(self, amount: int, coins: List[int]) -> int:",
        "difficulty": "Medium",
        "too_slow": """class Solution:
    def change(self, amount: int, coins: List[int]) -> int:
        count = 0
        stack = [(0, 0)]  # every multiset of coins, no memo: (next coin, total)
        while stack:
            i, total = stack.pop()
            if total == amount:
                count += 1
                continue
            if i == len(coins) or total > amount:
                continue
            stack.append((i + 1, total))
            stack.append((i, total + coins[i]))
        return count
""",
    },
    1143: {
        "sig": "def longestCommonSubsequence(self, text1: str, text2: str) -> int:",
        "difficulty": "Medium",
        # No too_slow: the natural brute force finishes in 0.01 s: the alternating strings keep plain recursion near-linear at pylearn's (or the size-capped) input, so the large case only checks scale
        "brief": "Return the length of the longest common subsequence of `text1` and `text2`.",
    },
    # --- Graphs ------------------------------------------------------------------------------------------------------
    127: {
        "sig": "def ladderLength(self, beginWord: str, endWord: str, wordList: List[str]) -> int:",
        "difficulty": "Hard",
        "args": {"begin_word": "beginWord", "end_word": "endWord", "words": "wordList"},  # pylearn's names -> LeetCode's
        "wrapper": "reviewed",  # pylearn passes a copy of the word list
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "too_slow": """class Solution:
    def ladderLength(self, beginWord: str, endWord: str, wordList: List[str]) -> int:
        def near(a, b):
            return sum(x != y for x, y in zip(a, b)) == 1
        level, seen, steps = [beginWord], {beginWord}, 1
        while level:
            if endWord in level:
                return steps
            nxt = []
            for word in level:
                for other in wordList:  # every word, every time
                    if other not in seen and near(word, other):
                        seen.add(other)
                        nxt.append(other)
            level, steps = nxt, steps + 1
        return 0
""",
    },
    130: {"skip": IN_PLACE},
    133: {"skip": GRAPH_NODE},
    200: {"skip": ALREADY.format("the Graphs problem set (LeetCode's own text)")},
    207: {
        "sig": "def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:",
        "difficulty": "Medium",
        "args": {"num_courses": "numCourses"},  # pylearn's names -> LeetCode's
        "too_slow": """class Solution:
    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:
        after = [[] for _ in range(numCourses)]
        for course, before in prerequisites:
            after[before].append(course)
        for start in range(numCourses):  # walk every route from every course, no memo (a stack, not recursion)
            stack = [(start, (start,))]
            while stack:
                node, path = stack.pop()
                for nxt in after[node]:
                    if nxt in path:
                        return False
                    stack.append((nxt, path + (nxt,)))
        return True
""",
    },
    210: {"skip": ANY_ANSWER},
    261: {
        "sig": "def validTree(self, n: int, edges: List[List[int]]) -> bool:",
        "difficulty": "Medium",
    },
    269: {"skip": ANY_ANSWER},
    286: {"skip": IN_PLACE},
    323: {
        "sig": "def countComponents(self, n: int, edges: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "brief": "Return how many connected components the undirected graph has.",
    },
    417: {
        "sig": "def pacificAtlantic(self, heights: List[List[int]]) -> List[List[int]]:",
        "difficulty": "Medium",
        "grading": {"comparator": "unordered_distinct"},
        "wrapper": "reviewed",  # pylearn passes a copy and sorts the cells; any order is right
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        # No too_slow: at the 40 x 40 the reference needs, a fresh search from every cell finishes in time
        "shrink": {"90 by 90 flat ground": {
            "args": {"heights": "[[1] * 40 for _ in range(40)]"}, "expected": "[[r, c] for r in range(40) for c in range(40)]",
            "why": "pylearn uses 90 by 90; the reference took 1.1 s of the 2 s case limit there in the runner (which counts every read), 40 by 40 leaves room on a slower machine",
        }},
    },
    684: {
        "sig": "def findRedundantConnection(self, edges: List[List[int]]) -> List[int]:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn copies the edges and wraps the answer in list(...); graded exactly
    },
    695: {
        "sig": "def maxAreaOfIsland(self, grid: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn turns digit strings into the 0/1 grid LeetCode gives
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
    },
    994: {
        "sig": "def orangesRotting(self, grid: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn turns digit strings into the 0/1/2 grid LeetCode gives
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
    },
    # --- Advanced graphs ---------------------------------------------------------------------------------------------
    332: {
        "sig": "def findItinerary(self, tickets: List[List[str]]) -> List[str]:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn copies the tickets
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "too_slow": """class Solution:
    def findItinerary(self, tickets: List[List[str]]) -> List[str]:
        tickets = sorted(tickets)
        used = [False] * len(tickets)
        route = ["JFK"]
        def go():  # try tickets in order and back up on a dead end
            if len(route) == len(tickets) + 1:
                return True
            for i, (a, b) in enumerate(tickets):
                if not used[i] and a == route[-1]:
                    used[i] = True
                    route.append(b)
                    if go():
                        return True
                    route.pop()
                    used[i] = False
            return False
        go()
        return route
""",
    },
    743: {
        "sig": "def networkDelayTime(self, times: List[List[int]], n: int, k: int) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn copies the edges
        "too_slow": """class Solution:
    def networkDelayTime(self, times: List[List[int]], n: int, k: int) -> int:
        out = [[] for _ in range(n + 1)]
        for a, b, w in times:
            out[a].append((b, w))
        best = [-1] * (n + 1)
        def go(node, t, path):  # every simple path, no memo
            if best[node] == -1 or t < best[node]:
                best[node] = t
            for nxt, w in out[node]:
                if nxt not in path:
                    path.add(nxt)
                    go(nxt, t + w, path)
                    path.discard(nxt)
        go(k, 0, {k})
        return -1 if -1 in best[1:] else max(best[1:])
""",
    },
    778: {
        "sig": "def swimInWater(self, grid: List[List[int]]) -> int:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn copies the grid
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        # No too_slow: the natural brute force finishes in about 1 s (a fresh search per water level on 50 x 50) at pylearn's (or the size-capped) input, so the large case only checks scale
    },
    787: {
        "sig": "def findCheapestPrice(self, n: int, flights: List[List[int]], src: int, dst: int, k: int) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn copies the flights
        "examples": "checks",  # the docstring's examples are multi-line or use shorthand names
        "too_slow": """class Solution:
    def findCheapestPrice(self, n: int, flights: List[List[int]], src: int, dst: int, k: int) -> int:
        out = [[] for _ in range(n)]
        for a, b, price in flights:
            out[a].append((b, price))
        best = -1
        def fly(city, cost, stops, path):  # every route, no memo
            nonlocal best
            if city == dst:
                if best == -1 or cost < best:
                    best = cost
                return
            if stops > k:
                return
            for nxt, price in out[city]:
                if nxt not in path:
                    path.add(nxt)
                    fly(nxt, cost + price, stops + 1, path)
                    path.discard(nxt)
        fly(src, 0, 0, {src})
        return best
""",
    },
    1584: {
        "sig": "def minCostConnectPoints(self, points: List[List[int]]) -> int:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn copies the points
        "rewrite": {"key=best.__getitem__": ("key=best.get", "the runner refuses dunder attributes; best.get is the same lookup here (every key is present)")},
    },
    # --- Two pointers ---------------------------------------------------------------------------------------------
    11: {
        "sig": "def maxArea(self, height: List[int]) -> int:",
        "difficulty": "Medium",
        "replay": "the best pair is two neighbours",
        "shrink": {"largest input": {
            "args": {"height": "[10_000] * 20_000"}, "expected": "10_000 * 19_999",
            "why": "pylearn uses 100,000 lines; 20,000 keeps a failed Submit's replay under the runner's 1 MB output cap",
        }},
        "too_slow": """class Solution:
    def maxArea(self, height: List[int]) -> int:
        best = 0
        for i in range(len(height)):
            for j in range(i + 1, len(height)):
                best = max(best, min(height[i], height[j]) * (j - i))
        return best
""",
    },
    15: {
        "sig": "def threeSum(self, nums: List[int]) -> List[List[int]]:",
        "difficulty": "Medium",
        "slug": "3sum",  # LeetCode's slug (its title is "3Sum")
        "grading": {"comparator": "unordered_groups"},
        "wrapper": "reviewed",  # pylearn sorts the triplets and each triplet; unordered_groups ignores both orders
        "too_slow": """class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        found = set()
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                for k in range(j + 1, len(nums)):
                    if nums[i] + nums[j] + nums[k] == 0:
                        found.add(tuple(sorted((nums[i], nums[j], nums[k]))))
        return [list(t) for t in found]
""",
    },
    42: {
        "sig": "def trap(self, height: List[int]) -> int:",
        "difficulty": "Hard",
        "wrapper": "reviewed",  # pylearn's wrapper just calls solve(height)
        "too_slow": """class Solution:
    def trap(self, height: List[int]) -> int:
        water = 0
        for i in range(len(height)):
            water += min(max(height[:i + 1]), max(height[i:])) - height[i]
        return water
""",
    },
    125: {
        "sig": "def isPalindrome(self, s: str) -> bool:",
        "difficulty": "Easy",
        "shrink": {"largest input, a palindrome with punctuation": {
            "args": {"s": "\"ab, \" * 9_999 + \"a\" + \" ,ba\" * 9_999"}, "expected": "True",
            "why": "pylearn uses about 200,000 characters; this keeps pylearn's mirrored pattern at 80,000",
        }},
        # No too_slow: at 80,000 characters even O(n^2) slicing (s = s[1:] each step) or string += finishes in time,
        # so this large case checks a long input with punctuation, not speed. (Measured 2026-12-26.)
    },
    167: {
        "sig": "def twoSum(self, numbers: List[int], target: int) -> List[int]:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn wraps the answer in list(...); LeetCode's answer is a list, graded exactly
        "shrink": {"largest input, answer at the very end": {
            "args": {"numbers": "[-1000] * 19_998 + [1, 2]", "target": "3"}, "expected": "[19_999, 20_000]",
            "why": "pylearn uses 30,000 numbers; 20,000 keeps a failed Submit's replay under the runner's 1 MB output cap",
        }},
        "too_slow": """class Solution:
    def twoSum(self, numbers: List[int], target: int) -> List[int]:
        for i in range(len(numbers)):
            for j in range(i + 1, len(numbers)):
                if numbers[i] + numbers[j] == target:
                    return [i + 1, j + 1]
        return []
""",
    },
}
