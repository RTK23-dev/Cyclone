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
        assertTrue(skills.contains("FlowRow("))
        assertTrue(skills.contains("TextButton(onClick = onMarketplace)"))
        assertTrue(skills.contains("onRoutine(routine.id)"))
    }

    private fun source(path: String): String {
        val p = "src/main/java/com/cyclone/mobile/ui/v32/$path"
        return sequenceOf(File(p), File("apps/mobile/app", p)).first { it.isFile }.readText()
    }
}
