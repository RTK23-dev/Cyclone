package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class V5CobaltVisualContractTest {
    @Test fun detachedAndRootSettingsShareCobalt() {
        val settings = source("v32/CycloneSettings426.kt")
        assertTrue(settings.contains("V5SettingsGroup"))
        assertTrue(settings.contains("color = GlassPalette.ASK_COBALT.body.third"))
        assertTrue(source("overlay/CycloneAiSettingsActivity.kt").contains("containerColor = GlassPalette.ASK_COBALT.body.third"))
        assertFalse(settings.contains("0xFF171F2B"))
    }

    @Test fun routineEditorsAndRunDetailsUseSharedSurfaces() {
        val dialog = source("v32/V5CobaltDialog.kt")
        assertTrue(dialog.contains("onDismissRequest = onDismissRequest"))
        assertTrue(dialog.contains("containerColor = cobalt.body.second"))
        assertTrue(source("v32/CycloneV32RoutineBuilder.kt").contains("V5CobaltDialog("))
        assertTrue(source("v32/CycloneRoutineAssociations.kt").contains("V5CobaltDialog("))
        assertFalse(source("v32/ask/AskSheets.kt").contains("0xFF202C3C"))
    }

    private fun source(path: String): String {
        val relative = "src/main/java/com/cyclone/mobile/ui/$path"
        return sequenceOf(File(relative), File("apps/mobile/app/$relative")).first { it.isFile }.readText()
    }
}
