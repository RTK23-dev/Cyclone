package com.cyclone.mobile.ui.v32

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class V4SettingsChoiceFitTest {
    @Test fun keepsEqualOriginalSlotsWhenLabelsFit() {
        val fit = v4SettingsChoiceFit(340, listOf(52, 50, 68), 12, 8, 48)
        assertEquals(V4SettingsChoiceLayout.EQUAL, fit.layout)
        assertNull(fit.segmentWidths)
    }

    @Test fun fitsThreeLabelsInOrderWithoutASecondRowWhenRoomAllows() {
        val fit = v4SettingsChoiceFit(248, listOf(67, 65, 87), 12, 8, 48)
        assertEquals(V4SettingsChoiceLayout.FITTED, fit.layout)
        assertEquals(listOf(77, 75, 96), fit.segmentWidths)
    }

    @Test fun stacksOnlyWhenMeasuredLabelsCannotFitCompactly() {
        val fit = v4SettingsChoiceFit(248, listOf(97, 91, 131), 12, 8, 48)
        assertEquals(V4SettingsChoiceLayout.STACKED, fit.layout)
        assertNull(fit.segmentWidths)
    }
}
