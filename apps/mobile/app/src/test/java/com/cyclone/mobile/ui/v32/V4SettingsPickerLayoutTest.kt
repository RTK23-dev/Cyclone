package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class V4SettingsPickerLayoutTest {
    @Test fun onlyAppSettingsAllowsWrappedNamesAtConstrainedSizes() {
        assertEquals(1, v4SettingsPickerLabelLines(true, 412, 1f))
        assertEquals(2, v4SettingsPickerLabelLines(true, 320, 1f))
        assertEquals(2, v4SettingsPickerLabelLines(true, 320, 1.3f))
        assertEquals(3, v4SettingsPickerLabelLines(true, 320, 2f))
        assertEquals(1, v4SettingsPickerLabelLines(false, 320, 2f))
    }

    @Test fun wrappedSettingsRowRetainsItsSameExactModelSelection() {
        fun src(name: String): String =
            listOf("src/main/java/", "app/src/main/java/", "apps/mobile/app/src/main/java/")
                .map { File(it + "com/cyclone/mobile/ui/v32/" + name + ".kt") }
                .first(File::isFile).readText()
        val settings = src("CycloneSettings426")
        val picker = src("CycloneIntelligenceControls")
        assertTrue(settings.contains("CycloneModelIntelligencePanel(selectedModel, reasoningEffort, readableSettingsNames = true)"))
        assertTrue(picker.contains("readableSettingsNames: Boolean = false"))
        assertTrue(picker.contains("onSelect(option)"))
        assertTrue(picker.contains("onChange(V39AiChatContract.storageId(option), exact)"))
    }
}
