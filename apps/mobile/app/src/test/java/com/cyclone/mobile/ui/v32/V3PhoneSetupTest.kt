package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot
import org.junit.Assert.*
import org.junit.Test

class V3PhoneSetupTest {
    private val off = PhoneControlSnapshot(false, false)
    private val unbound = PhoneControlSnapshot(true, false)
    private val ready = PhoneControlSnapshot(true, true)

    @Test fun launchingAccessibilityDoesNotImplyAResult() {
        val opened = V3PhoneSetup.afterOpen(true)
        assertEquals(V3SetupTrip.OPENED, opened)
        assertEquals(opened, V3PhoneSetup.afterResume(opened))
        assertNull(V3PhoneSetup.feedback(opened, ready))
    }

    @Test fun onlyACompleteRoundTripShowsTheActualCurrentReadiness() {
        val result = V3PhoneSetup.afterResume(V3PhoneSetup.afterPause(V3PhoneSetup.afterOpen(true)))
        assertEquals(V3SetupTrip.RETURNED, result)
        assertTrue(V3PhoneSetup.feedback(result, off)!!.contains("still off"))
        assertTrue(V3PhoneSetup.feedback(result, unbound)!!.contains("hasn’t connected"))
        assertTrue(V3PhoneSetup.feedback(result, ready)!!.contains("can now use"))
    }

    @Test fun unavailableSettingsShowManualRecoveryAndDontImplyAReturn() {
        val failed = V3PhoneSetup.afterOpen(false)
        assertEquals(failed, V3PhoneSetup.afterResume(V3PhoneSetup.afterPause(failed)))
        assertTrue(V3PhoneSetup.feedback(failed, off)!!.contains("phone’s Settings"))
    }
}
