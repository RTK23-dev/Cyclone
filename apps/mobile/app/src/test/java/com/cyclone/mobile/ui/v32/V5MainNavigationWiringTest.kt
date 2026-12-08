package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class V5MainNavigationWiringTest {
    private fun source(path: String) = sequenceOf(
        File("src/main/java/com/cyclone/mobile/ui/v32/$path"),
        File("apps/mobile/app/src/main/java/com/cyclone/mobile/ui/v32/$path"),
    ).first { it.isFile }.readText()

    @Test fun mainPagesShareOneHeaderButChatKeepsItsOwn() {
        val app = source("CycloneV32App.kt")
        val topBar = app.substringAfter("topBar = {").substringBefore("bottomBar = {")
        assertTrue(topBar.contains("!marketOpen && destination != V32Destination.AI"))
        assertTrue(topBar.contains("CycloneMainTopBar("))
        assertTrue(topBar.contains("onSettings = { settingsSection = \"\"; settingsOpen = true }"))
        assertTrue(topBar.contains("onSearch = { searchOpen = true }"))
        assertTrue(topBar.contains("onAi = { destination = V32Destination.AI }"))
        assertTrue(source("CycloneV39AiChatPage.kt").contains("AskHeader("))
    }

    @Test fun sharedHeaderOrdersProfileSearchAndChat() {
        val header = source("HomeR6.kt").substringAfter("internal fun CycloneMainTopBar(")
            .substringBefore("internal data class HomeProfile")
        val order = listOf("AskRoundChip(\"Settings\"", "onClick = onSearch", "onClick = onAi")
            .map { header.indexOf(it) }
        assertTrue(order.all { it >= 0 } && order == order.sorted())
        assertTrue(header.contains("ProfileAvatar("))
        assertTrue(header.contains("Text(\"Cyclone Chat\""))
    }

    @Test fun chatMenuOrdersSettingsSearchAndRecentRunsWithoutDuplicateTabs() {
        val menu = source("ask/AskSheets.kt").substringAfter("internal fun AskMenuDrawer(")
            .substringBefore("internal fun V3SelectedRunOutcome")
        val order = listOf("AskMenuLink(CycloneIcons.Settings", "BasicTextField(", "Text(\"Recent runs\"", "LazyColumn(")
            .map { menu.indexOf(it) }
        assertTrue(order.all { it >= 0 } && order == order.sorted())
        assertFalse(menu.contains("\"Skills\""))
        assertFalse(menu.contains("\"Brain\""))
        assertTrue(menu.contains("AskCopy.matches(query"))
        assertTrue(menu.contains("HomeResultLink.historyRowIndex"))
    }
}
