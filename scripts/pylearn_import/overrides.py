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
  brief       the one-line goal on the Quests page, when the statement's task sentence reads badly.
  too_slow    a correct but too slow answer (LeetCode signature). The tests prove the large case still fails it.
  skip        why this problem is not imported (it stays listed in the importer's output and the PR).
  oracle      {check name: function(*inputs) -> expected} where pylearn checks a property ("all valid and different")
              instead of a value: an independent brute force supplies the expected answer.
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
}

# Not imported yet: pylearn's 9 Arrays and hashing problems are all Hashbury bosses already (in Hashbury's own story
# wording). Their entries below are ready for when Eric decides; add this line to PATTERNS to import them:
#   "Arrays and hashing": {"slug": "problems-arrays-hashing", "category": "Arrays & Hashing", "concepts": ["arrays", "hashing"]},

# Reasons shared by several skips.
NEEDS_IMPORTS = "the worked solution needs {}; the runner allows no imports yet (a runner decision for Eric)"
DESIGN_CLASS = "a design class (several method calls per case); needs the M4 design-class contract"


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
    # --- Arrays and hashing ---------------------------------------------------------------------------------------
    1: {"skip": "already Hashbury's first boss (Pennywhistle), with LeetCode's text"},
    36: {
        "sig": "def isValidSudoku(self, board: List[List[str]]) -> bool:",
        "difficulty": "Medium",
        "wrapper": "reviewed",  # pylearn's run(grid) just calls solve(grid)
    },
    49: {"skip": NEEDS_IMPORTS.format("collections.defaultdict")},
    128: {
        "sig": "def longestConsecutive(self, nums: List[int]) -> int:",
        "difficulty": "Medium",
    },
    217: {
        "sig": "def containsDuplicate(self, nums: List[int]) -> bool:",
        "difficulty": "Easy",
    },
    238: {
        "sig": "def productExceptSelf(self, nums: List[int]) -> List[int]:",
        "difficulty": "Medium",
    },
    242: {"skip": NEEDS_IMPORTS.format("collections.Counter")},
    271: {"skip": DESIGN_CLASS},
    347: {"skip": NEEDS_IMPORTS.format("collections.Counter")},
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
    76: {"skip": NEEDS_IMPORTS.format("collections.Counter")},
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
    239: {"skip": NEEDS_IMPORTS.format("collections.deque")},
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
        "too_slow": """class Solution:
    def checkInclusion(self, s1: str, s2: str) -> bool:
        want = sorted(s1)
        for i in range(len(s2) - len(s1) + 1):
            if sorted(s2[i:i + len(s1)]) == want:
                return True
        return False
""",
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
    150: {"skip": NEEDS_IMPORTS.format("operator (add, mul, sub)")},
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
