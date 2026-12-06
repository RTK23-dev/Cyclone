package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class V4LibraryDensityTest {
    @Test fun narrowOrLargeTextMakesRoomForProfileIdentity() {
        assertEquals(2, V4LibraryDensity.profileColumns(320, 1f))
        assertEquals(2, V4LibraryDensity.profileColumns(412, 1.3f))
        assertEquals(3, V4LibraryDensity.profileColumns(390, 1f))
    }

    @Test fun absenceOfConfidenceIsNotAReportedZero() {
        assertNull(V4LibraryDensity.confidencePercent(emptyList()))
        assertNull(V4LibraryDensity.confidencePercent(listOf(Double.NaN)))
        assertEquals(0, V4LibraryDensity.confidencePercent(listOf(0.0)))
        assertEquals(40, V4LibraryDensity.confidencePercent(listOf(.2, .6)))
    }

    @Test fun adaptiveChoiceRowsDoNotChangeListingOrRoutineCallbacks() {
        val market = source("CycloneMarketplacePage.kt")
        assertTrue(market.contains("MarketplaceChoiceField(input.label, input.choices, values[input.name])"))
        assertTrue(market.substringAfter("internal fun MarketplaceChoiceField").contains("FlowRow("))
        assertTrue(market.contains("Marketplace.add(context, listing.id, values.toMap(), \"phone\")"))
        assertTrue(market.contains("Marketplace.remove(context, listing.id)"))
        val skills = source("CycloneSkillsLibraryPage.kt")
        assertFalse(skills.contains("CyclonePageHeader("))
        assertTrue(skills.indexOf("CycloneLiquidSearchField(") in 0 until skills.indexOf("library-actions"))
        assertTrue(skills.contains("CycloneLiquidTextAction(\"Marketplace\", onMarketplace"))
        assertTrue(skills.contains("onRoutine(routine.id)"))
    }

    @Test fun allSkillDetailsHavePermanentBackAndUseTheCalmGlassShell() {
        val detail = source("CycloneSkillDetail.kt")
        val market = source("CycloneMarketplacePage.kt").substringAfter("internal fun ListingSheet(")
        val instagram = source("InstagramAccountSetupSheet.kt")
        assertTrue(detail.contains("dismissOnBackPress = true"))
        assertTrue(detail.indexOf("CycloneBackRow(\"Back\", onDismiss)") in 0 until detail.indexOf(".verticalScroll("))
        assertTrue(detail.contains("ProfileCalmPage"))
        assertTrue(detail.contains("CycloneGlassSurface("))
        assertTrue(market.contains("CycloneSkillDetail(onDismiss = onDismiss)"))
        assertTrue(instagram.contains("CycloneSkillDetail(onDismiss = onDismiss)"))
        assertFalse(market.contains("ModalBottomSheet("))
        assertFalse(instagram.contains("ModalBottomSheet("))
        assertTrue(instagram.contains("DisposableEffect(Unit) { onDispose { password = \"\"; values.clear() } }"))
    }

    private fun source(path: String): String {
        val p = "src/main/java/com/cyclone/mobile/ui/v32/$path"
        return sequenceOf(File(p), File("apps/mobile/app", p)).first { it.isFile }.readText()
    }
}
