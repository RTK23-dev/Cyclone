package com.cyclone.mobile.ui.v32.search

import org.junit.Assert.assertEquals
import org.junit.Test

class V4SearchLayoutTest {
    @Test fun resultIdentityHasMoreLinesAtNarrowAndLargerTextSizes() {
        assertEquals(1, v4SearchTitleLines(412, 1f))
        assertEquals(2, v4SearchTitleLines(320, 1f))
        assertEquals(2, v4SearchTitleLines(320, 1.3f))
        assertEquals(2, v4SearchTitleLines(412, 1.3f))
        assertEquals(3, v4SearchTitleLines(320, 2f))
    }

    @Test fun samePrefixAndStatusStillReturnDistinctRunTargets() {
        val records = listOf(
            SearchItem(SearchCategory.RUNS, "fixture-archive", "Summarize workshop archive", "Done · 1h ago"),
            SearchItem(SearchCategory.RUNS, "fixture-inbox", "Summarize workshop inbox", "Done · 1h ago"),
        )
        val results = CycloneSearch.search("Summarize", records, null).single().hits
        assertEquals(setOf("fixture-archive", "fixture-inbox"), results.map { it.item.target }.toSet())
    }
}
