package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import android.content.Context
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cyclone.mobile.runtime.background.WorkspaceTasks
import com.cyclone.mobile.runtime.workspaces.Layer2Workspaces
import com.cyclone.mobile.runtime.workspaces.ProfileRegistryStore
import com.cyclone.mobile.runtime.workspaces.ProfileSetupRuntime
import com.cyclone.mobile.ui.overlay.OverlayChromeRuntime
import com.cyclone.mobile.ui.v32.ask.AskCalm
import com.cyclone.mobile.ui.v32.ask.AskGlass
import com.cyclone.mobile.ui.v32.ask.AskRoundChip
import com.cyclone.mobile.ui.v32.ask.AskTextShadow
import com.cyclone.mobile.ui.v32.ask.GlassTier
import com.cyclone.mobile.ui.v32.ask.askGlass
import com.kyant.capsule.ContinuousCapsule
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Shared, pinned header for the four non-chat destinations. The profile button opens Settings. */
@Composable
internal fun CycloneMainTopBar(
    onSettings: () -> Unit,
    onSearch: () -> Unit,
    onAi: () -> Unit,
    modifier: Modifier = Modifier,
    refreshTick: Int = 0,
    presentationOnly: Boolean = false,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var profile by remember { mutableStateOf<com.cyclone.mobile.runtime.workspaces.CycloneProfileRecord?>(null) }
    LaunchedEffect(context, refreshTick, presentationOnly) {
        if (!presentationOnly) profile = withContext(Dispatchers.IO) {
            val userId = ProfileSetupRuntime.currentUserId()
            runCatching { ProfileRegistryStore.records(context).firstOrNull { it.androidUserId == userId } }
                .getOrNull()
        }
    }

    Row(
        modifier.fillMaxWidth().heightIn(min = 52.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        AskRoundChip("Settings", onSettings, size = 48.dp, shineOffset = 0.1f) {
            Box(contentAlignment = Alignment.Center) {
                val look = profile
                ProfileAvatar(
                    label = look?.label ?: "Settings",
                    emoji = look?.emoji,
                    color = look?.color ?: 0xFF335583,
                    size = 40.dp,
                    icon = CycloneIcons.Person.takeIf { look?.emoji.isNullOrBlank() },
                )
                Box(
                    Modifier.align(Alignment.BottomEnd).size(16.dp).clip(CircleShape)
                        .background(AskGlass.PaintedChrome).border(.6.dp, AskGlass.Hairline, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(CycloneIcons.Settings, null, Modifier.size(10.dp), tint = AskGlass.Ink)
                }
            }
        }
        Row(
            Modifier.weight(1f).heightIn(min = 46.dp)
                .askGlass(23.dp, GlassTier.CHROME, 0.23f, ContinuousCapsule)
                .clip(ContinuousCapsule)
                .clickable(role = Role.Button, onClickLabel = "Open search", onClick = onSearch)
                .semantics { contentDescription = "Search Cyclone" }
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(CycloneIcons.Search, null, Modifier.size(19.dp), tint = AskGlass.Ink)
            Text("Search", color = AskGlass.Muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Row(
            Modifier.heightIn(min = 46.dp).widthIn(max = 166.dp)
                .askGlass(23.dp, GlassTier.CHROME, 0.15f, ContinuousCapsule)
                .clip(ContinuousCapsule)
                .clickable(role = Role.Button, onClickLabel = "Open Cyclone Chat", onClick = onAi)
                .padding(start = 11.dp, end = 13.dp, top = 7.dp, bottom = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            CycloneOrbitMark(Modifier.size(18.dp))
            Text("Cyclone Chat", color = AskGlass.Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
        }
    }
}

/** A profile as the Home slider shows it. */
internal data class HomeProfile(
    val key: String,
    val label: String,
    val packages: List<String>,
    val ready: Boolean,
    val current: Boolean,
    val owner: Boolean,
    val active: Boolean,
    /** Plan 51: an approved connector's entry. Shown after real profiles, marked as the connector's, opens its screen. */
    val connector: com.cyclone.mobile.connector.SelectorEntry? = null,
)

/** Pure: the slider's pages, the profile in use first, then running ones, then by name. Never empty. */
internal object HomeProfiles {
    val THIS_PHONE = HomeProfile("this-phone", "This phone", emptyList(), ready = true, current = true, owner = true, active = false)

    fun order(profiles: List<HomeProfile>): List<HomeProfile> {
        val (entries, real) = profiles.partition { it.connector != null }
        val ordered = real.sortedWith(compareByDescending<HomeProfile> { it.current }.thenByDescending { it.active }.thenByDescending { it.owner }.thenBy { it.label.lowercase() })
            .ifEmpty { listOf(THIS_PHONE) }
        // Connector entries never come first and never pose as profiles: they follow, in the connector's own order.
        return ordered + entries
    }

    /** The small line over the name: "Profile · In use", "Profile · Working", "Profile · Setting up". */
    fun kind(profile: HomeProfile): String = profile.connector?.let { "From ${it.connectorLabel}" } ?: "Profile · " + when {
        !profile.ready -> "Setting up"
        profile.active -> "Working"
        profile.current -> "In use"
        else -> "Ready"
    }

    /** The line under the name: how many apps live in it. */
    fun apps(profile: HomeProfile): String = profile.connector?.let { c ->
        listOf(c.entry.subtitle, c.entry.statusText).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { "Open in ${c.connectorLabel}" }
    } ?: when (val n = profile.packages.size) {
        0 -> if (profile.owner) "Your main profile" else "No apps yet"
        1 -> "1 app"
        else -> "$n apps"
    }
}

/** Loads the same profiles the Profiles tab shows (its own model), off the main thread. */
@Composable
internal fun rememberHomeProfiles(context: Context, refreshTick: Int): List<HomeProfile> {
    var profiles by remember { mutableStateOf(emptyList<HomeProfile>()) }
    val task by WorkspaceTasks.state.collectAsState()
    LaunchedEffect(refreshTick, task?.workspaceId) {
        profiles = withContext(Dispatchers.IO) {
            runCatching {
                Layer2Workspaces.initialize(context)
                val identity = runCatching { ProfileSetupRuntime.visibleProfileIdentity() }.getOrNull()
                buildProfileClusters(
                    allWorkspaces = Layer2Workspaces.engine.snapshot(),
                    allRecords = ProfileRegistryStore.records(context),
                    waiting = Layer2Workspaces.engine.queue().toSet(),
                    activeWorkspaceId = task?.workspaceId,
                    processUser = ProfileSetupRuntime.currentUserId(),
                    ownerUser = identity?.first,
                    verifiedCurrentUser = identity?.second,
                    foregroundExecuting = OverlayChromeRuntime.hasExecutingTask(),
                ).map { HomeProfile(it.key, it.label, it.packages.sorted(), it.ready, it.current, it.owner, it.active) } +
                    com.cyclone.mobile.connector.ConnectorLauncher.selectorEntries(context).map { e ->
                        HomeProfile(e.key, e.entry.label, listOf(e.packageName), ready = e.entry.state != "off", current = false,
                            owner = false, active = false, connector = e)
                    }
            }.getOrDefault(emptyList())
        }
    }
    return HomeProfiles.order(profiles)
}

/**
 * The profile slider (R6): one profile per page, centred like an account balance. Swipe between profiles; a tap
 * opens Profiles. The dots under it show where you are.
 */
@Composable
internal fun ProfileSlider(profiles: List<HomeProfile>, onOpen: (HomeProfile) -> Unit) {
    val pager = rememberPagerState { profiles.size }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
        HorizontalPager(pager, Modifier.fillMaxWidth(), key = { profiles[it].key }) { page ->
            val profile = profiles[page]
            Column(
                Modifier.fillMaxWidth().clip(ContinuousCapsule)
                    .clickable(role = Role.Button, onClickLabel = "Open Profiles", onClick = { onOpen(profile) })
                    .semantics { contentDescription = "${profile.label}. ${HomeProfiles.kind(profile)}. ${HomeProfiles.apps(profile)}" }
                    .padding(vertical = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(HomeProfiles.kind(profile), color = AskGlass.Ink.copy(alpha = 0.86f), fontSize = 16.sp, style = TextStyle(shadow = AskTextShadow))
                Text(
                    profile.label,
                    color = AskGlass.Ink,
                    fontSize = 33.sp,
                    lineHeight = 38.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.8).sp,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = TextStyle(shadow = AskTextShadow),
                )
                Row(
                    modifier = Modifier.padding(horizontal = 24.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (profile.packages.isNotEmpty()) {
                        Box(Modifier.width((22 + 16 * (profile.packages.take(4).size - 1)).dp).height(24.dp)) {
                            profile.packages.take(4).forEachIndexed { i, pkg ->
                                Box(
                                    Modifier.offset(x = (16 * i).dp).size(24.dp).clip(CircleShape)
                                        .background(AskCalm.Middle).border(1.5.dp, AskCalm.Upper, CircleShape),
                                    contentAlignment = Alignment.Center,
                                ) { CycloneAppIcon(pkg, Modifier.size(18.dp)) }
                            }
                        }
                    }
                    Text(
                        HomeProfiles.apps(profile),
                        color = AskGlass.Ink.copy(alpha = 0.9f),
                        fontSize = 16.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TextStyle(shadow = AskTextShadow),
                    )
                }
            }
        }
        if (profiles.size > 1) PageDots(profiles.size, pager.currentPage)
    }
}

/** The dots in a soft capsule, like the account slider's. The current one is a longer white bar. */
@Composable
private fun PageDots(count: Int, current: Int) {
    Row(
        Modifier.clip(ContinuousCapsule).background(AskCalm.Veil).padding(horizontal = 14.dp, vertical = 9.dp)
            .semantics { contentDescription = "Profile ${current + 1} of $count" },
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        repeat(count.coerceAtMost(8)) { i ->
            val on = i == current
            val width by animateDpAsState(if (on) 18.dp else 7.dp, label = "Dot width")
            val color by animateColorAsState(if (on) Color.White else Color.White.copy(alpha = 0.45f), label = "Dot colour")
            Box(Modifier.width(width).height(7.dp).clip(ContinuousCapsule).background(color))
        }
    }
}

/** The four round actions under the slider (Ask, Routines, Brain, More), each a white veil circle with its word. */
private val HomeActionMinWidth = 76.dp
private val HomeActionDiameter = 58.dp
private val HomeActionSideInset = 4.dp
private val HomeActionGap = 8.dp
private val HomeActionLabelStyle = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Medium, shadow = AskTextShadow)

private data class HomeShortcut(val icon: ImageVector, val label: String, val open: () -> Unit)

@Composable
internal fun HomeActions(onAi: () -> Unit, onRoutines: () -> Unit, onBrain: () -> Unit, onMore: () -> Unit) {
    val shortcuts = listOf(
        HomeShortcut(CycloneIcons.AutoAwesome, "Ask", onAi),
        HomeShortcut(CycloneIcons.Bolt, "Skills", onRoutines),
        HomeShortcut(CycloneIcons.Psychology, "Brain", onBrain),
        HomeShortcut(CycloneIcons.MoreHoriz, "More", onMore),
    )
    val textMeasurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val labelWidths = shortcuts.map { action ->
            textMeasurer.measure(action.label, style = HomeActionLabelStyle, maxLines = 1, softWrap = false).size.width
        }
        fun requiredWidth(minWidth: Dp, sideInset: Dp): Int = with(density) {
            val minPx = minWidth.roundToPx()
            val paddingPx = 2 * sideInset.roundToPx()
            labelWidths.sumOf { maxOf(minPx, it + paddingPx) }
        }
        // Keep the full-size circles and text; remove discretionary width before reflowing.
        val compactInset = HomeActionSideInset / 2
        val compactWidth = HomeActionDiameter + compactInset * 2
        when {
            requiredWidth(HomeActionMinWidth, HomeActionSideInset) <= constraints.maxWidth ->
                HomeActionRow(shortcuts)
            requiredWidth(compactWidth, compactInset) <= constraints.maxWidth ->
                HomeActionRow(shortcuts, minWidth = compactWidth, sideInset = compactInset)
            else -> Column(verticalArrangement = Arrangement.spacedBy(HomeActionGap)) {
                HomeActionRow(shortcuts.take(2))
                HomeActionRow(shortcuts.drop(2))
            }
        }
    }
}

@Composable
private fun HomeActionRow(
    shortcuts: List<HomeShortcut>,
    minWidth: Dp = HomeActionMinWidth,
    sideInset: Dp = HomeActionSideInset,
) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
        shortcuts.forEach { action -> HomeAction(action.icon, action.label, minWidth, sideInset, action.open) }
    }
}

@Composable
private fun HomeAction(icon: ImageVector, label: String, minWidth: Dp, sideInset: Dp, onClick: () -> Unit) {
    Column(
        // A soft rounded press area: a capsule here would clip the corners of a wide label ("Routines").
        Modifier.widthIn(min = minWidth).clip(com.kyant.capsule.ContinuousRoundedRectangle(18.dp))
            .clickable(role = Role.Button, onClick = onClick).padding(horizontal = sideInset, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(HomeActionGap),
    ) {
        Box(
            Modifier.size(HomeActionDiameter).clip(CircleShape).background(AskCalm.Veil).border(0.8.dp, AskCalm.VeilRim, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Icon(icon, null, Modifier.size(24.dp), tint = AskGlass.Ink) }
        Text(label, color = AskGlass.Ink, maxLines = 1, softWrap = false, style = HomeActionLabelStyle)
    }
}
