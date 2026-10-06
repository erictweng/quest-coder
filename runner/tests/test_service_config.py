from __future__ import annotations

import unittest

from runner.service.app import DEFAULT_RUN_SLOTS, MAX_RUN_SLOTS, RUN_SLOT_COUNT, run_slot_count


class RunSlotSettingTests(unittest.TestCase):
    """Cloud Run's --concurrency is set to this number, so it must be exact or the runner must refuse to start."""

    def test_unset_or_blank_uses_the_default(self):
        self.assertEqual(run_slot_count(""), DEFAULT_RUN_SLOTS)
        self.assertEqual(run_slot_count("  "), DEFAULT_RUN_SLOTS)

    def test_whole_numbers_in_range_are_used(self):
        self.assertEqual(run_slot_count("1"), 1)
        self.assertEqual(run_slot_count(" 4 "), 4)
        self.assertEqual(run_slot_count(str(MAX_RUN_SLOTS)), MAX_RUN_SLOTS)

    def test_bad_values_stop_the_runner_instead_of_guessing(self):
        for raw in ("0", str(MAX_RUN_SLOTS + 1), "-1", "2.5", "two", "1e3"):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                run_slot_count(raw)

    def test_the_running_service_uses_a_valid_count(self):
        self.assertTrue(1 <= RUN_SLOT_COUNT <= MAX_RUN_SLOTS)


if __name__ == "__main__":
    unittest.main()
