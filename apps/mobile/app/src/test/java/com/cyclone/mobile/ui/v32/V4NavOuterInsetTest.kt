package com.cyclone.mobile.ui.v32

import org.junit.Assert.assertEquals
import org.junit.Test

class V4NavOuterInsetTest {
    private val targetsAtMaximumText = listOf(61, 78, 24, 56, 53)

    @Test fun leavesOrdinaryFiveDestinationsAtSameMargin() {
        assertEquals(14, v32TabOuterInset(320, listOf(32, 41, 16, 29, 27), 48, 14, 6, 4))
        assertEquals(14, v32TabOuterInset(412, targetsAtMaximumText, 48, 14, 6, 4))
    }

    @Test fun restoresOnlyEnoughOfTheExistingGutterToFitEveryDestination() {
        assertEquals(8, v32TabOuterInset(320, targetsAtMaximumText, 48, 14, 6, 4))
    }

    @Test fun refusesToShrinkOuterGutterWhenNotAllTargetsAndLabelsCanFit() {
        assertEquals(14, v32TabOuterInset(280, targetsAtMaximumText, 48, 14, 6, 4))
    }
}
