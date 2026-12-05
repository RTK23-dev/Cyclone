package com.cyclone.mobile.ui.v32

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BottomTabWidthTest {
    @Test fun keepEqualWidthWhenLabelsFit() {
        assertNull(v32TabWidths(360, listOf(34, 64, 15, 41, 43), 48))
    }

    @Test fun longerLabelsCanUseSpareWidthWithoutLosingTapTargets() {
        assertEquals(listOf(51, 74, 48, 52, 50), v32TabWidths(275, listOf(51, 74, 23, 52, 50), 48))
    }

    @Test fun insufficientWidthOnlyConstrainsLongerLabelsAndKeepsMinimum() {
        assertEquals(listOf(51, 59, 48, 52, 50), v32TabWidths(260, listOf(51, 74, 23, 52, 50), 48))
        assertNull(v32TabWidths(220, listOf(51, 74, 23, 52, 50), 48))
    }
}
