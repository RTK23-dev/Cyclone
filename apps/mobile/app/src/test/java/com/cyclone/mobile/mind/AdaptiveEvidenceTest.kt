package com.cyclone.mobile.mind

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AdaptiveEvidenceTest {
    @Test fun escalatesOnTwoRealMissesButNotSkippedActions() {
        val evidence = AdaptiveEvidence()
        evidence.receipt("tap", ok = false, skipped = false, progress = false)
        evidence.receipt("tap", ok = false, skipped = true, progress = false)
        assertFalse(evidence.recover())
        evidence.receipt("screen_read", ok = true, skipped = false, progress = false)
        evidence.receipt("tap", ok = false, skipped = false, progress = false)
        assertTrue(evidence.recover())
        assertFalse(evidence.recover())
    }

    @Test fun progressClearsStallsAndFinishRejectionsAreCapped() {
        val evidence = AdaptiveEvidence()
        evidence.receipt("tap", ok = false, skipped = false, progress = false)
        evidence.receipt("tap", ok = true, skipped = false, progress = true)
        evidence.receipt("tap", ok = false, skipped = false, progress = false)
        assertFalse(evidence.recover())
        repeat(2) {
            evidence.receipt("task_finish", ok = false, skipped = false, progress = false)
            assertTrue(evidence.recover())
        }
        evidence.receipt("task_finish", ok = false, skipped = false, progress = false)
        assertFalse(evidence.recover())
        assertEquals(2, evidence.recoveries)
    }

    @Test fun refusesToEscalateApprovalAndSecretToolErrors() {
        val evidence = AdaptiveEvidence()
        repeat(4) {
            evidence.receipt("vault_fill", ok = false, skipped = false, progress = false)
            evidence.receipt("reply_notification", ok = false, skipped = false, progress = false)
        }
        assertFalse(evidence.recover())
    }
}
