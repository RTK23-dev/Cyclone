import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "mobile_product_guard.py"
SPEC = importlib.util.spec_from_file_location("mobile_product_guard", SCRIPT)
guard = importlib.util.module_from_spec(SPEC)
assert SPEC.loader
SPEC.loader.exec_module(guard)


class MobileProductGuardTest(unittest.TestCase):
    def test_current_product_is_android_and_optional_companion_only(self):
        self.assertEqual([], guard.check())

    def test_missing_tokens_reports_only_absent_invariants(self):
        self.assertEqual(
            ["Teach", "Brain"],
            guard.missing_tokens(
                "Home AI Settings",
                ("Home", "Teach", "AI", "Brain", "Settings"),
            ),
        )

    def test_all_tokens_present_is_clean(self):
        self.assertEqual(
            [],
            guard.missing_tokens(
                "Home Teach AI Brain Settings",
                ("Home", "Teach", "AI", "Brain", "Settings"),
            ),
        )

    def test_inline_model_picker_checks_order_and_provider_wiring(self):
        source = guard.INTELLIGENCE.read_text(encoding="utf-8")
        self.assertEqual([], guard.check_inline_model_intelligence(source))
        self.assertTrue(guard.check_inline_model_intelligence(source.replace('title = "Model"', 'title = "Pick"')))
        self.assertTrue(guard.check_inline_model_intelligence(
            source.replace("CycloneReasoningSelector(currentModel.id", "CycloneReasoningSelector(otherModel.id")
        ))
        swapped = source.replace('title = "Model"', 'SWAP_SENTINEL', 1)
        swapped = swapped.replace('Text("Intelligence"', 'title = "Model"', 1)
        swapped = swapped.replace('SWAP_SENTINEL', 'Text("Intelligence"', 1)
        self.assertTrue(guard.check_inline_model_intelligence(swapped))

    def test_inline_guard_does_not_accept_provider_wiring_elsewhere(self):
        markers = "\n".join(guard.REQUIRED_INLINE_INTELLIGENCE_IN_ORDER)
        source = "private fun InlineModelIntelligence(\ninternal fun Unrelated(\n" + markers
        self.assertTrue(guard.check_inline_model_intelligence(source))


if __name__ == "__main__":
    unittest.main()
