package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class V5AskModelIntelligenceWiringTest {
    private fun source(path: String) = sequenceOf(
        File("src/main/java/com/cyclone/mobile/$path"),
        File("apps/mobile/app/src/main/java/com/cyclone/mobile/$path"),
    ).first { it.isFile }.readText()

    @Test fun changingModelKeepsProviderIntelligenceInTheSameOverlayPanel() {
        val controls = source("ui/v32/CycloneIntelligenceControls.kt")
        val picker = controls.substringAfter("private fun InlineModelIntelligence(")
            .substringBefore("internal fun v4SettingsPickerLabelLines")
        assertTrue(picker.indexOf("title = \"Model\"") in 0 until picker.indexOf("Text(\"Intelligence\""))
        assertTrue(picker.contains("CycloneReasoningSelector(currentModel.id"))
        assertTrue(picker.contains("OpenRouterCatalogStore.reasoningSelection(context, option.id)"))
        assertFalse(picker.contains("OverlaySettingsStep"))
    }

    @Test fun inAppModelChoiceDoesNotDismissBeforeIntelligenceCanBeChanged() {
        val sheets = source("ui/v32/ask/AskSheets.kt")
        val picker = sheets.substringAfter("internal fun AskModelSheet(")
            .substringBefore("private fun AskSheetLabel(")
        assertFalse(picker.contains("onDismiss"))
        assertTrue(picker.contains("AskSheetLabel(\"Intelligence\""))
        assertTrue(picker.contains("OpenRouterCatalogStore.setReasoningEffort(context, canonical, option)"))
    }

    @Test fun sharingIsNotAnAskAttachmentOrAnImplicitCaptureRequest() {
        val overlay = source("ui/overlay/OverlayAppleLiquidComposer.kt")
            .substringAfter("internal fun OverlayAppleToolsContent(")
            .substringBefore("private fun OverlayAppleToolTile(")
        val home = source("ui/v32/CycloneHomeComposer.kt")
            .substringAfter("internal fun CycloneAttachmentTools(")
            .substringBefore("private fun CyclonePlusTile(")
        val controller = source("ai/OverlayChromeController.kt")
            .substringAfter("private fun syncToolsSheet(").substringBefore("private fun ")
        listOf(overlay, home, controller).forEach {
            assertFalse(it.contains("Share screen"))
            assertFalse(it.contains("Cross-app share"))
            assertFalse(it.contains("LiveCaptureConsentActivity"))
        }
        listOf("Photos", "Camera", "Files").forEach { label ->
            assertTrue(overlay.contains(label))
            assertTrue(home.contains(label))
        }
    }

    @Test fun managingModelsUsesTheActualV5SettingsSurface() {
        val activity = source("ui/overlay/CycloneAiSettingsActivity.kt")
            .substringAfter("class CycloneAiSettingsActivity").substringBefore("private fun AiSettingsContent")
        assertTrue(activity.contains("CycloneV32Theme(glass = true)"))
        assertTrue(activity.contains("""mutableStateOf("Model & API")"""))
        assertTrue(activity.contains("CycloneSettingsPage426("))
    }

    @Test fun floatingPlusUsesTheSameCobaltPaletteAsTheAskComposer() {
        val composer = source("ui/overlay/OverlayAppleLiquidComposer.kt")
        val tools = source("ui/overlay/OverlayToolsSheet.kt")
        assertTrue(composer.contains("palette = GlassPalette.ASK_COBALT"))
        assertTrue(tools.contains("val palette = GlassPalette.ASK_COBALT"))
        assertTrue(tools.contains("TiltGlassTheme(palette = palette)"))
        assertFalse(tools.contains("0x4D04181D"))
    }

    @Test fun voicePresentationSharesV5OrbAndPreservesDictationAndLiveCallbacks() {
        val chat = source("ui/v32/CycloneV39AiChatPage.kt")
        val voice = chat.substringAfter("private fun AskCycloneVoiceMode").substringBefore("private fun V39ChatBubble")
        val live = source("ui/overlay/AiModeOverlay.kt").substringAfter("internal fun AiModePanel")
        assertTrue(chat.contains("RecognizerIntent.ACTION_RECOGNIZE_SPEECH"))
        assertTrue(voice.contains("GlassPalette.ASK_COBALT"))
        assertTrue(voice.contains("DriveOrb("))
        assertTrue(voice.contains("AskRoundChip("))
        assertTrue(live.contains("GlassPalette.ASK_COBALT"))
        assertTrue(live.contains("DriveOrb(face.motion, level, face.warm"))
        assertTrue(live.contains("onClick = onStop"))
        assertTrue(live.contains("onClick = onNotNow"))
    }
}
