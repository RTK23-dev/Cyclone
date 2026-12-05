package com.cyclone.mobile.ui

import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CycloneIconsTest {
    @Test
    fun navigationAndActionsUseSquareNonemptyVectors() {
        for (vector in listOf(
            CycloneIcons.Home, CycloneIcons.Person, CycloneIcons.MessageCircle, CycloneIcons.Bolt,
            CycloneIcons.Psychology, CycloneIcons.Apps, CycloneIcons.PhoneAndroid, CycloneIcons.GraphicEq,
            CycloneIcons.BuildingStore,
        )) {
            assertEquals(24.dp, vector.defaultWidth)
            assertEquals(24.dp, vector.defaultHeight)
            assertTrue(vector.root.size > 0)
        }
    }

    @Test
    fun backMirrorsOnlyWhereRequested() {
        assertTrue(CycloneIcons.ArrowLeftRTL.autoMirror)
        assertFalse(CycloneIcons.ArrowBack.autoMirror)
    }
}
