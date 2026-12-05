package com.cyclone.mobile.ui.v32

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import com.cyclone.mobile.automation.AutomationDefinition
import com.cyclone.mobile.automation.TriggerDefinition
import com.cyclone.mobile.automation.TriggerType
import com.cyclone.mobile.ui.v32.ask.AskGlassWorldSurface
import com.cyclone.mobile.ui.v32.ask.GlassQuality

@Preview(name = "R7 · Control · Full", widthDp = 412, heightDp = 915)
@Composable
private fun HomeControlFull() = HomeDensityPreview(GlassQuality.FULL, populated = false)

@Preview(name = "R7 · Control · Lite", widthDp = 412, heightDp = 915)
@Composable
private fun HomeControlLite() = HomeDensityPreview(GlassQuality.LITE, populated = false)

@Preview(name = "R7 · Populated · Full", widthDp = 412, heightDp = 915)
@Preview(name = "R7 · Narrow Full · Large text", widthDp = 320, heightDp = 640, fontScale = 1.6f)
@Preview(name = "R7 · Narrow Full · 200% text", widthDp = 320, heightDp = 640, fontScale = 2f)
@Composable
private fun HomeDensityFull() = HomeDensityPreview(GlassQuality.FULL, populated = true)

@Preview(name = "R7 · Populated · Lite", widthDp = 412, heightDp = 915)
@Preview(name = "R7 · Narrow Lite · Large text", widthDp = 320, heightDp = 640, fontScale = 1.6f)
@Preview(name = "R7 · Narrow Lite · 200% text", widthDp = 320, heightDp = 640, fontScale = 2f)
@Composable
private fun HomeDensityLite() = HomeDensityPreview(GlassQuality.LITE, populated = true)

@Composable
private fun HomeDensityPreview(quality: GlassQuality, populated: Boolean) {
    val profile = HomeProfile(
        key = "preview-a", label = "Profile A", packages = emptyList(),
        ready = true, current = false, owner = false, active = false,
    )
    val profiles = if (populated) listOf(
        profile.copy(label = "Personal workspace", current = true, owner = true),
        profile.copy(key = "preview-b", label = "Weekend projects", active = true),
        profile.copy(key = "preview-c", label = "Reading and research"),
    ) else listOf(profile)
    val history = remember(populated) { if (populated) sampleRecentActivity() else emptyList() }
    val routines = remember {
        listOf("Daily reading list", "Sort reference notes", "Friday project review", "Collect design references", "Plan the week")
            .mapIndexed { index, label ->
                AutomationDefinition(
                    id = "preview-routine-$index", name = label, enabled = index != 2,
                    trigger = TriggerDefinition(TriggerType.MANUAL), steps = emptyList(),
                )
            }
    }
    CycloneV32Theme(glass = true) {
        AskGlassWorldSurface(aiStage = false, previewQuality = quality) {
            Scaffold(
                containerColor = Color.Transparent,
                bottomBar = { CycloneV32BottomBar(V32Destination.HOME) {} },
            ) { padding ->
                Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding()) {
                    V32HomeContent(
                        profiles = profiles, readinessLabel = if (populated) null else "Setup",
                        live = null, history = history, routines = routines,
                        onAi = {}, onRoutines = {}, onSettings = {}, onSearch = {},
                        onBrain = {}, onProfile = {}, onSubmit = {}, presentationOnly = true,
                    )
                }
            }
        }
    }
}

private fun sampleRecentActivity(): List<RecentActivityItem> {
    val now = System.currentTimeMillis()
    return listOf(
        "Summarize the reading list for the weekend" to CycloneTaskVisualState.DONE,
        "Organize the reference notes" to CycloneTaskVisualState.ACTION_NEEDED,
        "Collect the design references from this week" to CycloneTaskVisualState.FAILED,
        "Group notes by project and show what changed" to CycloneTaskVisualState.DONE,
        "Draft a Friday project review" to CycloneTaskVisualState.DONE,
        "Put the workshop agenda into a checklist" to CycloneTaskVisualState.DONE,
    ).mapIndexed { index, (title, state) ->
        RecentActivityItem(
            taskId = "preview-history-$index", title = title, app = "", packageName = "",
            state = state, progress = null, updatedAtMs = now - (index + 2) * 120_000L,
        )
    }
}
