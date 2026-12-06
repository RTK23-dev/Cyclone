package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot
import java.io.File
import org.junit.Assert.*
import org.junit.Test

class V4PhoneSetupCopyTest {
    private val off = PhoneControlSnapshot(false, false)
    private val pending = PhoneControlSnapshot(true, false)
    private val ready = PhoneControlSnapshot(true, true)

    @Test fun readyTitleDoesNotNeedRepetition() {
        for (trip in V3SetupTrip.entries) assertNull(V4PhoneSetupCopy.message(trip, ready))
    }

    @Test fun oneReturnMessageDistinguishesOffFromUnboundAndNamesDestination() {
        val disabled = V4PhoneSetupCopy.message(V3SetupTrip.RETURNED, off)!!
        val unbound = V4PhoneSetupCopy.message(V3SetupTrip.RETURNED, pending)!!
        assertTrue(disabled.contains("still off") && disabled.contains("Android Accessibility"))
        assertTrue(unbound.contains("hasn’t connected") && unbound.contains("Turn it off and back on"))
    }

    @Test fun failureToOpenNamesTheManualFallbackWithoutImplyingGrant() {
        val fallback = V4PhoneSetupCopy.message(V3SetupTrip.COULD_NOT_OPEN, off)!!
        assertTrue(fallback.contains("phone’s Settings"))
        assertFalse(fallback.contains("ready"))
    }

    @Test fun focusedSetupKeepsExactExistingPermissionLauncherAndSkip() {
        val file = source("SetupCardSheet.kt")
        assertTrue(file.contains("V3PhoneSetup.afterOpen(SetupState.open(context, card))"))
        assertTrue(file.contains("SetupStore.markSeen(context, listOf(card))"))
        assertTrue(file.contains("Open Android Accessibility"))
        val focused = file.substringAfter("private fun FocusedPhoneSetup(").substringBefore("private val SetupCard.icon")
        assertTrue(focused.contains(".verticalScroll(rememberScrollState())"))
        assertFalse(focused.contains("SetupCopy.ON"))
        assertFalse(focused.contains("SetupCopy.meta"))
    }

    @Test fun onlyExactActivityOutcomeUsesLargerOptionsAndNoUnnecessaryKicker() {
        val file = source("ask/AskSheets.kt")
        assertTrue(file.contains("HomeResultLink.existingOutcome(openRun, runs, Mission::id)"))
        val selected = file.substringAfter("internal fun V3SelectedRunOutcome(").substringBefore("private fun AskDrawerRun(")
        assertFalse(selected.contains("SELECTED ACTIVITY"))
        assertTrue(selected.contains("mission.goal"))
        assertTrue(selected.contains("\"Hide options\" else \"Options\""))
        assertEquals(3, Regex("minimumHeight = 48").findAll(selected).count())
        assertTrue(selected.contains("onClick = onRemove"))
    }

    private fun source(path: String): String {
        val p = "src/main/java/com/cyclone/mobile/ui/v32/$path"
        return sequenceOf(File(p), File("apps/mobile/app", p)).first { it.isFile }.readText()
    }
}
