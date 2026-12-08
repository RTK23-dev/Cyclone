"""Preserve consequential checks and cap optional completed-milestone reviews. The captain still owns each glance."""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MOBILE = ROOT / "apps/mobile/app/src/main/java/com/cyclone/mobile"


def read(path: str) -> str:
    return (MOBILE / path).read_text(encoding="utf-8")


class Alpha150Guard(unittest.TestCase):
    def test_flash_keeps_consequential_prechecks_and_blocking_barriers(self):
        conductor = read("mind/one/Conductor.kt")
        flash_start = conductor.index("        val FLASH = Profile(")
        flash = conductor[flash_start:conductor.index("    }", flash_start)]
        self.assertIn("glances = true", flash)
        self.assertIn("barrierReview = true", flash)
        self.assertIn("if ((profile.reviews || profile.glances) && consequential(m) && m.id !in reviewed) {", conductor)
        self.assertIn('startGlance("forced_review",', conductor)
        self.assertIn("if (profile.reviews || profile.glances) awaitGlance()", conductor)
        barrier = conductor.split("    private fun barrier(", 1)[1].split("    private fun checkIn(", 1)[0]
        self.assertIn("if (profile.reviews || profile.barrierReview) {", barrier)
        self.assertIn("if (awaitGlance()) return", barrier)
        self.assertIn("crew.actAt(o, score)", barrier)

    def test_only_onemind_may_spend_one_optional_completed_milestone_review(self):
        conductor = read("mind/one/Conductor.kt")
        milestone_end = conductor.split("    private fun milestoneEnd()", 1)[1].split("    private fun consequential(", 1)[0]
        self.assertIn("if (m.state != MilestoneState.DONE) return", milestone_end)
        self.assertIn("private var optionalMilestoneReviewAvailable = !resuming", conductor)
        self.assertEqual(2, conductor.count("optionalMilestoneReviewAvailable ="))
        self.assertEqual(1, conductor.count('startGlance("review",'))
        self.assertRegex(
            milestone_end,
            r"if \(profile\.difficulty == Difficulty\.MIND && profile\.reviews && optionalMilestoneReviewAvailable &&\s+"
            r"m\.review && m\.steps\.any \{ it\.state == StepState\.DONE \} && !StandingOrders\.quiet\(score\)\) \{\s+"
            r'optionalMilestoneReviewAvailable = false\s+startGlance\("review",',
        )

    def test_a_glance_is_answered_by_the_captain_never_the_officer(self):
        conductor = read("mind/one/Conductor.kt")
        start = conductor[conductor.index("    private fun startGlance("):conductor.index("    private fun applyGlance(")]
        self.assertIn("val model = captain(Effort.LOW)", start)
        self.assertNotIn("modelFor(WakeKind.GLANCE)", start)
        self.assertIn('stage = "glance"', conductor)


if __name__ == "__main__":
    unittest.main()
