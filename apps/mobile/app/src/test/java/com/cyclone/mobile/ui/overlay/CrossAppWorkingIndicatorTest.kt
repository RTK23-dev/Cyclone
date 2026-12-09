package com.cyclone.mobile.ui.overlay

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class CrossAppWorkingIndicatorTest {
    private fun source(path: String) = sequenceOf(
        File("src/main/java/com/cyclone/mobile/$path"),
        File("apps/mobile/app/src/main/java/com/cyclone/mobile/$path"),
    ).first { it.isFile }.readText()

    @Test fun ordinaryOnScreenOrWorkspaceWorkCannotOpenAnOldCard() {
        val chrome = source("ui/overlay/OverlayChrome.kt")
        val stack = source("ui/overlay/OverlayGlassStack.kt")
        assertTrue(chrome.contains("task?.working == true || foregroundWorking"))
        assertTrue(chrome.contains("compactWorking = activeWork && !needsYou && !explicitComposer"))
        assertTrue(chrome.contains("compactWorking || ending != null -> BarFace.WHISPER"))
        assertTrue(chrome.contains("it.taskVisualState() != CycloneTaskVisualState.WORKING"))
        assertTrue(chrome.contains("heldDetail.takeIf { !upperVisible && !activeWork }"))
        assertFalse(chrome.contains("heldForeground"))
        assertFalse(chrome.contains("workingIsland"))
        assertFalse(stack.contains("fun OverlayForegroundCard("))
        assertFalse(source("ui/v32/InAppGlass.kt").contains("OverlayForegroundCard("))
    }

    @Test fun indicatorUsesCobaltAndKeepsExplicitAskPauseAndAccessibleStop() {
        val chrome = source("ui/overlay/OverlayChrome.kt")
        val stack = source("ui/overlay/OverlayGlassStack.kt")
        val whisper = stack.substringAfter("internal fun WhisperCapsule(").substringBefore("// ---- Needs you")
        val composer = source("ui/overlay/OverlayAppleLiquidComposer.kt")
        assertTrue(whisper.contains("GlassPalette.ASK_COBALT"))
        assertTrue(whisper.contains("accent = palette.glow"))
        assertTrue(stack.contains("coolAccent = accent"))
        assertTrue(stack.contains("CyMood.WORK"))
        assertTrue(source("ui/overlay/cy/Cy.kt").contains("CobaltBody"))
        assertTrue(whisper.contains("GlassRoundButton(\"Open Ask Cyclone\""))
        assertTrue(whisper.contains("paused = paused"))
        assertTrue(whisper.contains("onPauseOrResume = onPause, onStop = onStop"))
        assertTrue(chrome.contains("onAction(OverlayUserAction.STOP_TASK)"))
        assertTrue(chrome.contains("OverlayGesturePassthrough.injectedRecently()"))
        assertTrue(composer.contains("CustomAccessibilityAction(\"Stop request\""))
    }

    @Test fun decisionsTerminalAndInstantSafetyWindowRemainSeparateFromRoutineWork() {
        val chrome = source("ui/overlay/OverlayChrome.kt")
        assertTrue(chrome.contains("OverlayOwnerCard(moment)"))
        assertTrue(chrome.contains("\"gate\" -> GatePanel(snapshot"))
        assertTrue(chrome.contains("CycloneTaskVisualState.ACTION_NEEDED"))
        assertTrue(chrome.contains("OverlayWorkCard(cardTask, onMinimize = minimize)"))
        assertTrue(chrome.contains("WorkIslandHold.lines(done)"))
        assertTrue(chrome.contains("instantRun && !snapshot.whisper"))
        val stack = source("ui/overlay/OverlayGlassStack.kt")
        val whisper = stack.substringAfter("internal fun WhisperCapsule(").substringBefore("// ---- Needs you")
        assertTrue(whisper.contains("ending == null && notice != null"))
        assertTrue(whisper.contains("GlassCapsuleButton(\"Stop\", primary = false, onClick = onStop"))
        assertTrue(chrome.contains("RunPresentation.ending.collectAsState()"))
    }
}
