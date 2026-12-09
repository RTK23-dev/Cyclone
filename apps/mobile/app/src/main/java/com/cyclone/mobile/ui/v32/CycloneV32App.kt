package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import com.kyant.capsule.ContinuousCapsule
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import com.cyclone.mobile.runtime.background.TaskPhase
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.cyclone.mobile.automation.AutomationDefinition
import com.cyclone.mobile.automation.AutomationRuntime
import com.cyclone.mobile.automation.TriggerType
import com.cyclone.mobile.permissions.CyclonePermissionSetup
import com.cyclone.mobile.ui.ProfileRescueBar
import java.time.LocalTime

@Composable
fun CycloneMobileV32App() {
    // R5 (docs/design/redesign/rounds/R5-app.md): one glass world for every in-app page.
    CycloneV32Theme(glass = true) {
        val context = LocalContext.current
        var destination by rememberSaveable { mutableStateOf(V32Destination.HOME) }
        var settingsOpen by rememberSaveable { mutableStateOf(false) }
        var settingsSection by rememberSaveable { mutableStateOf("") }
        var marketOpen by rememberSaveable { mutableStateOf(false) }
        // R6: the smart search opens over any page.
        var searchOpen by rememberSaveable { mutableStateOf(false) }
        fun backFromSettings() {
            if (settingsSection.isNotEmpty()) settingsSection = "" else settingsOpen = false
        }
        androidx.activity.compose.BackHandler(settingsOpen) { backFromSettings() }
        var refreshTick by remember { mutableIntStateOf(0) }

        val task by com.cyclone.mobile.runtime.background.WorkspaceTasks.state.collectAsState()
        val routinesRevision by AutomationRuntime.store.revision.collectAsState()
        LaunchedEffect(destination, settingsOpen, task?.taskId, task?.phase, routinesRevision) { refreshTick++ }
        LaunchedEffect(task) { CycloneRecentActivity.record(task) }
        // Plan 40 P1: profiles past their 7 days in Recently deleted are backed up and deleted; old backups cleared.
        LaunchedEffect(Unit) {
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                runCatching { com.cyclone.mobile.runtime.workspaces.ProfileLifecycle.tidy(context) }
            }
        }

        DisposableEffect(context) {
            val lifecycle = (context as? LifecycleOwner)?.lifecycle
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_RESUME) refreshTick++
            }
            lifecycle?.addObserver(observer)
            onDispose { lifecycle?.removeObserver(observer) }
        }

        // Plan 30: the setup cards open by themselves only when a setting is off that the owner has never seen.
        var setupOpen by rememberSaveable { mutableStateOf(false) }
        var setupOnly by rememberSaveable { mutableStateOf<String?>(null) }
        LaunchedEffect(Unit) { if (com.cyclone.mobile.setup.SetupState.shouldOpen(context)) setupOpen = true }

        val phoneReady = v32AccessibilityEnabled(context)
        // The glass world owns every destination, so the system bars match its graphite canvas.
        CycloneSignatureSystemBars(enabled = true, glass = true)
        // The rain runs once for the whole app; the AI page in front adds the official scene (or the owner's video).
        com.cyclone.mobile.ui.v32.ask.AskGlassWorld(aiStage = destination == V32Destination.AI && !settingsOpen && !marketOpen) {
        CycloneSignatureTheme(enabled = destination == V32Destination.AI && !settingsOpen) {
            Box(Modifier.fillMaxSize().then(if (settingsOpen || marketOpen || (destination != V32Destination.HOME && destination != V32Destination.AI)) Modifier.background(androidx.compose.ui.graphics.Color(0xF2111720)) else Modifier)) {
                Scaffold(
                    containerColor = androidx.compose.ui.graphics.Color.Transparent,
                    topBar = {
                        if (settingsOpen) {
                            CycloneV32TopBar(
                                title = destination.label,
                                settingsOpen = true,
                                ready = phoneReady,
                                onSettings = {},
                                onBack = { backFromSettings() },
                                onSearch = { searchOpen = true },
                            )
                        } else if (!marketOpen && destination != V32Destination.AI) {
                            CycloneMainTopBar(
                                onSettings = { settingsSection = ""; settingsOpen = true },
                                onSearch = { searchOpen = true },
                                onAi = { destination = V32Destination.AI },
                                modifier = Modifier.padding(horizontal = CycloneSpacing.Page, vertical = 10.dp),
                                refreshTick = refreshTick,
                            )
                        }
                    },
                    bottomBar = {
                        // The Marketplace opens over Routines; any tab closes it.
                        if (!settingsOpen) CycloneV32BottomBar(destination) {
                            destination = it
                            marketOpen = false
                        }
                    },
                ) { padding ->
                    Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding()) {
                        Column(Modifier.fillMaxSize()) {
                            ProfileRescueBar()
                            Box(Modifier.weight(1f).fillMaxSize()) {
                                if (settingsOpen) {
                                    CycloneSettingsPage426(context, refreshTick, { refreshTick++ }, settingsSection, onSetup = { card ->
                                        setupOnly = card?.id
                                        setupOpen = true
                                    }) { settingsSection = it }
                                } else if (marketOpen) {
                                    CycloneMarketplacePage(context, onBack = { marketOpen = false }) {
                                        settingsSection = "Model & API"
                                        settingsOpen = true
                                    }
                                } else {
                                    when (destination) {
                                        V32Destination.HOME -> V32HomePage(
                                            context = context,
                                            refreshTick = refreshTick,
                                            onAi = { destination = V32Destination.AI },
                                            onRoutines = { destination = V32Destination.ROUTINES },
                                            onSettings = { settingsOpen = true },
                                            onProfiles = { destination = V32Destination.PROFILES },
                                            onBrain = { destination = V32Destination.BRAIN },
                                            onOpenRecent = {
                                                V39AiChatSessionRuntime.pendingRecentTaskId = it.taskId
                                                destination = V32Destination.AI
                                            },
                                            onOpenRoutine = {
                                                RoutinesNav.pending = it.id
                                                destination = V32Destination.ROUTINES
                                            },
                                            onReadiness = {
                                                setupOnly = com.cyclone.mobile.setup.SetupCard.PHONE_CONTROL.id
                                                setupOpen = true
                                            },
                                        )
                                        V32Destination.PROFILES -> CycloneProfilesPage(context, refreshTick) { destination = V32Destination.AI }
                                        V32Destination.AI -> V39AiChatPage(
                                            context,
                                            refreshTick,
                                            onSettingsSection = { section ->
                                                settingsSection = section
                                                settingsOpen = true
                                            },
                                        ) { settingsSection = ""; settingsOpen = true }
                                        V32Destination.ROUTINES -> CycloneRoutinesPage(
                                            context,
                                            refreshTick,
                                            { destination = V32Destination.AI },
                                            onMarketplace = { marketOpen = true },
                                        ) { refreshTick++ }
                                        V32Destination.BRAIN -> CycloneV39BrainPage(context, refreshTick)
                                    }
                                }
                            }
                        }
                    }
                }
                if (searchOpen) {
                    com.cyclone.mobile.ui.v32.search.CycloneSearchSheet(
                        onResult = { item ->
                            searchOpen = false
                            openSearchResult(context, item,
                                onSettings = { section ->
                                    if (section == "Set up Cyclone") setupOpen = true
                                    else { settingsSection = section; settingsOpen = true }
                                },
                                onDestination = { settingsOpen = false; marketOpen = false; destination = it },
                            )
                        },
                        onAsk = { query ->
                            searchOpen = false
                            V39AiChatSessionRuntime.pendingRequest = query
                            settingsOpen = false
                            marketOpen = false
                            destination = V32Destination.AI
                        },
                        onDismiss = { searchOpen = false },
                    )
                }
                if (setupOpen) {
                    SetupCardSheet(context, refreshTick, com.cyclone.mobile.setup.SetupCard.byId(setupOnly)) {
                        setupOpen = false
                        setupOnly = null
                    }
                }
            }
        }
        }
    }
}

@Composable
private fun V32HomePage(
    context: Context,
    refreshTick: Int,
    onAi: () -> Unit,
    onRoutines: () -> Unit,
    onSettings: () -> Unit,
    onProfiles: () -> Unit,
    onBrain: () -> Unit,
    onOpenRecent: (RecentActivityItem) -> Unit,
    onOpenRoutine: (AutomationDefinition) -> Unit,
    onReadiness: () -> Unit,
) {
    val ready = CyclonePermissionSetup.phoneControlSnapshot(context)
    val task by com.cyclone.mobile.runtime.background.WorkspaceTasks.state.collectAsState()
    val recent by CycloneRecentActivity.items.collectAsState()
    val routines = remember(refreshTick) { AutomationRuntime.store.listAutomations() }
    val profiles = rememberHomeProfiles(context, refreshTick)
    val readinessLabel = HomePhoneControlCopy.action(ready)
    val live = task?.takeIf { it.phase != TaskPhase.STOPPED }
    // The live task is already shown as the full card; recent rows list everything else.
    val history = recent.filter { it.taskId != live?.taskId }

    V32HomeContent(
        profiles = profiles,
        readinessLabel = readinessLabel,
        live = live, history = history, routines = routines,
        onAi = onAi, onRoutines = onRoutines, onSettings = onSettings, onBrain = onBrain,
        onOpenRecent = onOpenRecent, onOpenRoutine = onOpenRoutine, onReadiness = onReadiness,
        onProfile = { p ->
            val entry = p.connector
            if (entry == null) onProfiles()
            else if (!com.cyclone.mobile.connector.ConnectorLauncher.open(context, entry)) onProfiles()
        },
        onSubmit = { request ->
            V39AiChatSessionRuntime.pendingRequest = request
            onAi()
        },
    )
}

/** Shared with design tooling so sample Home renders use the exact production layout. */
@Composable
internal fun V32HomeContent(
    profiles: List<HomeProfile>,
    readinessLabel: String?,
    live: com.cyclone.mobile.runtime.background.WorkspaceTaskUi?,
    history: List<RecentActivityItem>,
    routines: List<AutomationDefinition>,
    onAi: () -> Unit,
    onRoutines: () -> Unit,
    onSettings: () -> Unit,
    onBrain: () -> Unit,
    onProfile: (HomeProfile) -> Unit,
    onSubmit: (String) -> Unit,
    presentationOnly: Boolean = false,
    onOpenRecent: (RecentActivityItem) -> Unit = {},
    onOpenRoutine: (AutomationDefinition) -> Unit = {},
    onReadiness: () -> Unit = {},
) {
    // R6 (docs/design/redesign/rounds/R6-calm.md): Home on the calm blue, like a banking app's home. The header with the
    // shared scaffold header sits above the profile slider, quick actions and activity.
    com.cyclone.mobile.ui.v32.ask.AskGlassPage(withScene = false, greetingShade = false) {
        Column(Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = cyclonePageInsets(),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // The debug preview does not have the root scaffold; show the same header in its sample.
                if (presentationOnly) item {
                    CycloneMainTopBar(onSettings, {}, onAi, presentationOnly = true)
                }

                item { ProfileSlider(profiles, onProfile) }

                if (readinessLabel != null) {
                    item {
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            com.cyclone.mobile.ui.v32.ask.AskStatusChip(readinessLabel, positive = false, onClick = onReadiness)
                        }
                    }
                }

                item { HomeActions(onAi = onAi, onRoutines = onRoutines, onBrain = onBrain, onMore = onSettings) }

                live?.let { current ->
                    item { com.cyclone.mobile.ui.v32.ask.AskSectionHeader("Current task") }
                    item(key = "home-task-${current.taskId}") {
                        HomeCurrentTaskCard(current)
                    }
                }

                if (history.isNotEmpty()) {
                    item { com.cyclone.mobile.ui.v32.ask.AskSectionHeader("Recent activity", "Open chat", onAi) }
                    item {
                        com.cyclone.mobile.ui.v32.ask.AskGlassList(shineOffset = 0.45f) {
                            history.forEachIndexed { index, entry ->
                                if (index > 0) com.cyclone.mobile.ui.v32.ask.AskDivider(Modifier.padding(start = 62.dp))
                                HomeRecentRow(entry) { onOpenRecent(entry) }
                            }
                        }
                    }
                }

                item { com.cyclone.mobile.ui.v32.ask.AskSectionHeader("Your routines", "See all", onRoutines) }
                item {
                    com.cyclone.mobile.ui.v32.ask.AskGlassList(shineOffset = 0.55f) {
                        if (routines.isEmpty()) {
                            com.cyclone.mobile.ui.v32.ask.AskListRow(
                                title = "Create your first routine",
                                subtitle = "Describe it to Cyclone or teach it by doing.",
                                onClick = onRoutines,
                                leading = {
                                    com.cyclone.mobile.ui.v32.ask.AskTile {
                                        Icon(CycloneIcons.Bolt, null, Modifier.size(20.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Ink)
                                    }
                                },
                                trailing = {
                                    Icon(CycloneIcons.ChevronRight, null, Modifier.size(19.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Faint)
                                },
                            )
                        } else {
                            routines.take(5).forEachIndexed { index, routine ->
                                if (index > 0) com.cyclone.mobile.ui.v32.ask.AskDivider(Modifier.padding(start = 62.dp))
                                HomeRoutineRow(routine) { onOpenRoutine(routine) }
                            }
                        }
                    }
                }
            }

            // One Ask Cyclone capsule, pinned above the tab bar: the AI page's Ask bar.
            Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp).padding(top = 4.dp, bottom = 6.dp)) {
                CycloneHomeComposer(seed = 0 to "", presentationOnly = presentationOnly, onSubmit = onSubmit)
            }
        }
    }
}

/**
 * Opens what a smart-search result points at (R6). Every result opens a page of Cyclone, except an app, which the
 * owner asked to open, launched like a launcher would; nothing here acts on the phone for the model.
 */
private fun openSearchResult(
    context: Context,
    item: com.cyclone.mobile.ui.v32.search.SearchItem,
    onSettings: (String) -> Unit,
    onDestination: (V32Destination) -> Unit,
) {
    when (item.category) {
        com.cyclone.mobile.ui.v32.search.SearchCategory.SETTINGS -> onSettings(item.target)
        com.cyclone.mobile.ui.v32.search.SearchCategory.RUNS -> {
            V39AiChatSessionRuntime.pendingOpenRun = item.target
            onDestination(V32Destination.AI)
        }
        com.cyclone.mobile.ui.v32.search.SearchCategory.ROUTINES -> {
            RoutinesNav.pending = item.target
            onDestination(V32Destination.ROUTINES)
        }
        com.cyclone.mobile.ui.v32.search.SearchCategory.SKILLS -> {
            if (com.cyclone.mobile.market.InstagramSkills.byId(item.target) != null) {
                SkillsNav.pending = item.target
                onDestination(V32Destination.ROUTINES)
            } else onDestination(V32Destination.BRAIN)
        }
        com.cyclone.mobile.ui.v32.search.SearchCategory.PROFILES -> onDestination(V32Destination.PROFILES)
        com.cyclone.mobile.ui.v32.search.SearchCategory.APPS -> {
            val launch = context.packageManager.getLaunchIntentForPackage(item.target)
                ?.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            if (launch != null) runCatching { com.cyclone.mobile.connector.ProfileBehaviorRuntime.beforeIntent(context, launch); context.startActivity(launch) }
                .onFailure { Toast.makeText(context, "Couldn't open ${item.title}", Toast.LENGTH_SHORT).show() }
        }
    }
}

/** Home's quick actions (R4): four smoked-glass chips that fill the Ask bar; the owner still sends. */
@Composable
internal fun HomeQuickActions(onSeed: (String) -> Unit, onRoutines: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            com.cyclone.mobile.ui.v32.ask.AskChip(CycloneIcons.CalendarMonth, "Plan my day", "Calendar and to-dos", Modifier.weight(1f), 0.30f,
                onClickLabel = "Write in the Ask bar") { onSeed("Plan my day") }
            com.cyclone.mobile.ui.v32.ask.AskChip(CycloneIcons.Search, "Research a topic", "Sources and a summary", Modifier.weight(1f), 0.35f,
                onClickLabel = "Write in the Ask bar") { onSeed("Research ") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            com.cyclone.mobile.ui.v32.ask.AskChip(CycloneIcons.Apps, "Open an app", "And do something in it", Modifier.weight(1f), 0.40f,
                onClickLabel = "Write in the Ask bar") { onSeed("Open ") }
            com.cyclone.mobile.ui.v32.ask.AskChip(CycloneIcons.AutoAwesome, "Create a routine", "Automate something", Modifier.weight(1f), 0.45f,
                onClick = onRoutines)
        }
    }
}

@Composable
internal fun HomeRecentRow(item: RecentActivityItem, onOpen: () -> Unit) {
    com.cyclone.mobile.ui.v32.ask.AskListRow(
        title = item.title,
        subtitle = CycloneRecentActivity.statusLine(item),
        subtitleColor = if (item.state == CycloneTaskVisualState.DONE) com.cyclone.mobile.ui.v32.ask.AskGlass.Done
            else com.cyclone.mobile.ui.v32.ask.AskGlass.Muted,
        onClick = onOpen,
        leading = {
            com.cyclone.mobile.ui.v32.ask.AskTile { CycloneAppIcon(item.packageName.takeIf(String::isNotBlank), Modifier.size(26.dp)) }
        },
        trailing = {
            if (item.state == CycloneTaskVisualState.FAILED) {
                Icon(CycloneIcons.Warning, null, Modifier.size(22.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Problem)
            } else com.cyclone.mobile.ui.v32.ask.AskStatePip(
                when (item.state) {
                    CycloneTaskVisualState.DONE -> com.cyclone.mobile.ui.v32.ask.AskPipState.DONE
                    CycloneTaskVisualState.WORKING -> com.cyclone.mobile.ui.v32.ask.AskPipState.WORKING
                    else -> com.cyclone.mobile.ui.v32.ask.AskPipState.NEEDS_YOU
                },
                item.progress,
            )
        },
    )
}

@Composable
private fun HomeRoutineRow(routine: AutomationDefinition, onOpen: () -> Unit) {
    com.cyclone.mobile.ui.v32.ask.AskListRow(
        title = routine.name,
        subtitle = routine.v32TriggerSummary(),
        onClick = onOpen,
        leading = {
            com.cyclone.mobile.ui.v32.ask.AskTile { CycloneAppIcon(routine.appPackages.firstOrNull(), Modifier.size(26.dp)) }
        },
        trailing = {
            if (routine.enabled) {
                Box(Modifier.size(8.dp).background(com.cyclone.mobile.ui.v32.ask.AskGlass.Done, CircleShape))
            }
            Icon(CycloneIcons.ChevronRight, null, Modifier.size(19.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Faint)
        },
    )
}

@Composable
internal fun V32RoutineDetail(
    context: Context,
    automation: AutomationDefinition,
    onBack: () -> Unit,
    refresh: () -> Unit,
) {
    var enabled by remember(automation.id, automation.enabled) { mutableStateOf(automation.enabled) }
    LazyColumn(
        contentPadding = cyclonePageInsets(top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item { CycloneBackRow("Skills", onBack) }
        item {
            val count = automation.steps.size
            CycloneV5PageHeading(automation.name, "$count ${if (count == 1) "step" else "steps"} · ${automation.v32TriggerSummary()}")
        }
        item { CycloneRoutineAssociations(automation, refresh) }
        item { CycloneSectionTitle("Steps") }
        items(automation.steps.withIndex().toList(), key = { it.value.id }) { (index, step) ->
            CycloneSimpleCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer) {
                        Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) {
                            Text("${index + 1}", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        Text(step.v32ReadableName(), style = MaterialTheme.typography.titleSmall)
                        Text(
                            step.type.name.lowercase().replace('_', ' '),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (step.confirmationRequired) {
                        Surface(
                            shape = ContinuousCapsule,
                            color = MaterialTheme.colorScheme.tertiaryContainer,
                            contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                        ) {
                            Text("Asks you", Modifier.padding(horizontal = 9.dp, vertical = 4.dp), style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
        }
        item {
            CycloneSimpleCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text("Routine is ${if (enabled) "on" else "off"}", style = MaterialTheme.typography.titleSmall)
                        Text("Turn it off without deleting it.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    CycloneLiquidToggle(enabled, { value ->
                        enabled = value
                        val updated = automation.copy(enabled = value)
                        AutomationRuntime.store.saveAutomation(updated)
                        if (updated.trigger.type == TriggerType.SCHEDULE) {
                            if (value) AutomationRuntime.registerSchedule(context, updated)
                            else AutomationRuntime.cancelSchedule(context, updated.id)
                        }
                        refresh()
                    })
                }
                CycloneLiquidTextAction(
                    label = "Run now",
                    enabled = enabled,
                    prominent = true,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        AutomationRuntime.router.runManual(automation.id)
                        Toast.makeText(context, "Routine started", Toast.LENGTH_SHORT).show()
                    },
                )
            }
        }
    }
}

internal fun v32AccessibilityEnabled(context: Context): Boolean = CyclonePermissionSetup.phoneControlReady(context)
internal fun v32NotificationListenerEnabled(context: Context): Boolean = CyclonePermissionSetup.notificationAccessEnabled(context)
internal fun v32ResultNotificationsEnabled(context: Context): Boolean = CyclonePermissionSetup.resultNotificationsEnabled(context)
