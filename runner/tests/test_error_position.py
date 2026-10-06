import sys
import unittest

from runner.quest_runner import _sanitize_execution, run_submission
from runner.tests.test_smoke import SMALL_TESTS

MISSING_COLON = """
class Solution:
    def search(self, nums: List[int], target: int) -> int
        return 0
"""

DIVIDE = """
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        lo = 0
        return target // (lo * 0)
"""

OFF_END = """
class Solution:
    def search(self, nums: List[int], target: int) -> int:
        i = len(nums)
        return nums[i]
"""


def first_error(source):
    result = run_submission(source, SMALL_TESTS[:1])
    return result["status"], result["cases"][0]["error"]


class ErrorPositionTest(unittest.TestCase):
    """Errors carry the line and, where Python knows it, the columns of the bad spot (for the editor squiggle)."""

    def test_syntax_error_points_at_the_missing_colon(self):
        status, error = first_error(MISSING_COLON)
        self.assertEqual(status, "compile_error")
        self.assertEqual(error["line"], 3)
        line = MISSING_COLON.split("\n")[2]
        self.assertGreaterEqual(error["col"], len(line.rstrip()))  # right after "-> int"
        self.assertLessEqual(error["col"], len(line) + 1)

    @unittest.skipIf(sys.version_info < (3, 11), "expression columns in tracebacks need Python 3.11+")
    def test_runtime_error_underlines_the_failing_expression(self):
        status, error = first_error(DIVIDE)
        self.assertEqual(status, "runtime_error")
        self.assertEqual(error["line"], 5)
        line = DIVIDE.split("\n")[4]
        self.assertEqual(line[error["col"] - 1:error["endCol"] - 1], "target // (lo * 0)")

    @unittest.skipIf(sys.version_info < (3, 11), "expression columns in tracebacks need Python 3.11+")
    def test_off_end_read_underlines_the_read(self):
        status, error = first_error(OFF_END)
        self.assertEqual(status, "off_end_read")
        self.assertEqual(error["line"], 5)
        line = OFF_END.split("\n")[4]
        self.assertEqual(line[error["col"] - 1:error["endCol"] - 1], "nums[i]")

    def test_old_pythons_still_report_the_line(self):
        status, error = first_error(DIVIDE)
        self.assertEqual((status, error["line"]), ("runtime_error", 5))

    def test_worker_columns_are_cleaned(self):
        clean = lambda error: _sanitize_execution({"error": error})["error"]
        self.assertEqual(clean({"kind": "runtime_error", "message": "x", "line": 4, "col": 3, "endCol": 9}),
                         {"kind": "runtime_error", "message": "x", "line": 4, "col": 3, "endCol": 9})
        # No line, a bad start, or an end before the start: drop what can't be drawn.
        self.assertNotIn("col", clean({"kind": "runtime_error", "message": "x", "col": 3}))
        self.assertNotIn("col", clean({"kind": "runtime_error", "message": "x", "line": 4, "col": "3"}))
        self.assertNotIn("col", clean({"kind": "runtime_error", "message": "x", "line": 4, "col": 0}))
        self.assertNotIn("endCol", clean({"kind": "runtime_error", "message": "x", "line": 4, "col": 5, "endCol": 5}))
        self.assertNotIn("col", clean({"kind": "runtime_error", "message": "x", "line": 4, "col": True}))


if __name__ == "__main__":
    unittest.main()
