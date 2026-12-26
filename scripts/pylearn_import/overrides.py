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
  replay      the pylearn check (by name) that is the last public Run case and the replay case. Default: the first
              non-example check whose input is small.
  shrink      {check name: {"args": {param: expr}, "expected": expr, "why": text}} for an input over the runner's
              size cap (MAX_CASE_BYTES): the case gets this smaller input, built by `expr` (plain Python, builtins only).
  slug        LeetCode's URL slug when it is not the title's (Three Sum is "3sum").
  brief       the one-line goal on the Quests page, when the statement's task sentence reads badly.
  too_slow    a correct but too slow answer (LeetCode signature). The tests prove the large case still fails it.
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
}

PROBLEMS: dict[int, dict] = {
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
