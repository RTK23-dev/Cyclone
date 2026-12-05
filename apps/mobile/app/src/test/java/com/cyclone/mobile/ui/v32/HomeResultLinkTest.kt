package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeResultLinkTest {
    @Test fun missionCardReopensOnlyItsExactRun() {
        assertEquals("m5cx03x91a2d", HomeResultLink.missionFromTaskId("mission-m5cx03x91a2d"))
        assertNull(HomeResultLink.missionFromTaskId("m5cx03x91a2d"))
        assertNull(HomeResultLink.missionFromTaskId("mission-"))
        assertNull(HomeResultLink.missionFromTaskId("mission- hidden"))
        assertNull(HomeResultLink.missionFromTaskId("Mission-m5cx03x91a2d"))
    }

    @Test fun routineUsesItsIdentifierNotItsPositionOrPrefix() {
        val visible = listOf("routine-2", "routine-10", "routine-1")
        assertEquals("routine-1", HomeResultLink.existingRoutine("routine-1", visible))
        assertEquals("routine-10", HomeResultLink.existingRoutine("routine-10", visible))
        assertNull(HomeResultLink.existingRoutine("routine", visible))
        assertNull(HomeResultLink.existingRoutine("routine-3", visible))
    }

    @Test fun phoneControlOffersTheExactFixAndNoPromptWhenReady() {
        val needsEnable = PhoneControlSnapshot(settingEnabled = false, serviceBound = false)
        val needsRepair = PhoneControlSnapshot(settingEnabled = true, serviceBound = false)
        val ready = PhoneControlSnapshot(settingEnabled = true, serviceBound = true)
        assertEquals("Enable phone control", HomePhoneControlCopy.action(needsEnable))
        assertEquals("Repair phone control", HomePhoneControlCopy.action(needsRepair))
        assertNull(HomePhoneControlCopy.action(ready))
        assertTrue(HomePhoneControlCopy.explanation(needsEnable).contains("Accessibility"))
        assertTrue(HomePhoneControlCopy.explanation(needsRepair).contains("not connected"))
    }

    @Test fun historyScrollCountsHeadersAndNeverGrabsAdjacentRun() {
        val groups = listOf(listOf("different", "run-10"), emptyList(), listOf("earlier", "run-1"))
        assertEquals(2, HomeResultLink.historyRowIndex("run-10", groups))
        assertEquals(5, HomeResultLink.historyRowIndex("run-1", groups))
        assertNull(HomeResultLink.historyRowIndex("run", groups))
        assertNull(HomeResultLink.historyRowIndex(null, groups))
    }
    @Test fun selectedOutcomeDoesNotSubstituteTheNewestSimilarOrMissingResult() {
        val records = listOf("run-10" to "same goal", "run-1" to "same goal", "run-2" to "latest")
        assertEquals("run-1" to "same goal", HomeResultLink.existingOutcome("run-1", records) { it.first })
        assertNull(HomeResultLink.existingOutcome("run", records) { it.first })
        assertNull(HomeResultLink.existingOutcome(null, records) { it.first })
    }

}
