package com.cyclone.mobile.ui.v32

import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Test

class CycloneConcentricCornersTest {
    @Test fun nestedCornerUsesOuterRadiusMinusTheInset() {
        assertEquals(16.dp, cycloneInsetRadius(30.dp, 14.dp))
        assertEquals(20.dp, cycloneInsetRadius(28.dp, 8.dp))
    }

    @Test fun innerCornerNeverGetsANegativeRadius() {
        assertEquals(0.dp, cycloneInsetRadius(10.dp, 14.dp))
    }
}
