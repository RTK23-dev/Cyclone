"""The local owner opt-in cannot depend on the exact offline fixture having a launcher."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[3]
MOBILE = ROOT / "apps/mobile/app/src/main/java/com/cyclone/mobile"


class PhysicalFixtureLeaseTest(unittest.TestCase):
    def test_owner_can_grant_for_headless_fixture_and_requests_stay_scoped(self):
        lease = (MOBILE / "mind/lab/PhysicalFixtureLab.kt").read_text()
        begin, accept = lease.split("internal fun accept", 1)
        begin = begin.split("fun begin", 1)[1]
        self.assertNotIn("getLaunchIntentForPackage", begin)
        self.assertNotIn("startActivity(", begin)
        self.assertIn("model.isBlank() || !exactFixture(context)", begin)
        self.assertIn("lease = Lease(", begin)
        self.assertIn("!variant.fixtureOnly || !exactFixture(context)", accept)
        self.assertIn("DeviceState.currentPackage != PACKAGE", accept)
        self.assertIn("selected != grant.model", accept)
        self.assertIn("!seen.add(runId)", accept)
        settings = (MOBILE / "ui/overlay/CycloneAiSettingsActivity.kt").read_text()
        self.assertIn("TextButton(onClick = {", settings)
        self.assertIn("PhysicalFixtureLab.begin(context)", settings)


if __name__ == "__main__":
    unittest.main()
