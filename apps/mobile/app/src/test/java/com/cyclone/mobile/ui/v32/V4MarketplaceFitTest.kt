package com.cyclone.mobile.ui.v32

import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Test

class V4MarketplaceFitTest {
    @Test fun ordinaryCatalogTitlesRetainTheirCompactLayout() {
        assertEquals(1, v4MarketplaceLandingTitleLines(412, 1f))
        assertEquals(1, v4MarketplaceLandingTitleLines(320, 1f))
        assertEquals(2, v4MarketplaceLandingTitleLines(320, 1.3f))
        assertEquals(3, v4MarketplaceLandingTitleLines(320, 2f))
    }

    @Test fun featuredCardsStayUniformAndWidenOnlyWithinTheRail() {
        assertEquals(158.dp, v4MarketplaceFeaturedWidth(102.dp, 320))
        assertEquals(175.dp, v4MarketplaceFeaturedWidth(139.dp, 320))
        assertEquals(248.dp, v4MarketplaceFeaturedWidth(290.dp, 320))
    }
}
