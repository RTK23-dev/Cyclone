package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cyclone.mobile.automation.AutomationDefinition
import com.cyclone.mobile.market.*

internal object SkillsNav { var pending by mutableStateOf<String?>(null) }

@Composable
@OptIn(ExperimentalLayoutApi::class)
internal fun CycloneSkillsLibraryPage(context: Context, refreshTick: Int, routines: List<AutomationDefinition>,
    onRoutine: (String) -> Unit, onAi: () -> Unit, onTeach: () -> Unit, onAdvanced: () -> Unit, onMarketplace: () -> Unit,
    showMissingRoutine: Boolean = false) {
    val revision by Marketplace.revision.collectAsState()
    val labels = remember(refreshTick) { Marketplace.installedApps(context) }
    val available = remember(refreshTick, revision) { Marketplace.available(context) }
    val grounded = remember(refreshTick, revision) {
        Marketplace.skillsWithHealth(context).filter { it.third.state == SkillGroundState.GROUNDED }.map { it.first.id }.toSet()
    }
    val skills = remember(available, grounded) { available.filter { InstagramSkills.byId(it.id) != null || it.id in grounded } }
    val apps = remember(labels, available, routines) { SkillLibrary.apps(labels, available, routines) }
    var query by rememberSaveable { mutableStateOf("") }
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var app by rememberSaveable { mutableStateOf<String?>(null) }
    var selectedSkill by rememberSaveable { mutableStateOf<String?>(null) }
    var create by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(showMissingRoutine) {
        if (showMissingRoutine) {
            tab = 2
            query = ""
            app = null
        }
    }
    LaunchedEffect(SkillsNav.pending) { SkillsNav.pending?.let { selectedSkill = it; SkillsNav.pending = null } }
    BackHandler(app != null || create) { if (create) create = false else app = null }
    val results = SkillLibrary.search(query, apps, available, routines)
    val searching = query.isNotBlank()
    val activeApp = apps.firstOrNull { it.packageName == app }
    LazyColumn(contentPadding = cyclonePageInsets(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            CycloneLiquidSearchField(query, { query = it; if (it.isNotBlank()) app = null },
                placeholder = "Search library", modifier = Modifier.fillMaxWidth())
        }
        if (!searching && activeApp == null) {
            item(key = "library-actions") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CycloneLiquidTextAction(
                        if (create) "Close create options" else "Create routine",
                        { create = !create },
                        Modifier.weight(1f),
                        prominent = !create,
                    )
                    CycloneLiquidTextAction("Marketplace", onMarketplace, Modifier.weight(1f))
                }
            }
        }

        if (showMissingRoutine) item(key = "missing-routine") {
            Text("This routine is no longer available. Choose another routine.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (create) item(key = "create-routine-options") {
            CycloneGlassSurface(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    CycloneLiquidTextAction("Describe it to Cyclone", { create = false; onAi() }, Modifier.fillMaxWidth())
                    CycloneLiquidTextAction("Teach by doing", { create = false; onTeach() }, Modifier.fillMaxWidth())
                    CycloneLiquidTextAction("Advanced routine builder", { create = false; onAdvanced() }, Modifier.fillMaxWidth())
                }
            }
        }

        if (activeApp != null && !searching) {
            item { CycloneBackRow("Apps") { app = null } }
            item { CycloneV5PageHeading(activeApp.name) }
        } else {
            item { CycloneSegmentedControl(listOf("Apps", "Skills", "Routines"), tab, onSelect = { tab = it; app = null }) }
        }

        fun androidx.compose.foundation.lazy.LazyListScope.skillRows(rows: List<MarketListing>) {
            items(rows, key = { "skill-${it.id}" }) { skill -> LibrarySkillRow(skill, skill.id in grounded) { selectedSkill = skill.id } }
        }
        fun androidx.compose.foundation.lazy.LazyListScope.routineRows(rows: List<AutomationDefinition>) {
            items(rows, key = { "routine-${it.id}" }) { routine -> RoutineListCard(routine, { onRoutine(routine.id) }, { com.cyclone.mobile.automation.AutomationRuntime.router.runManual(routine.id) }) }
        }
        fun androidx.compose.foundation.lazy.LazyListScope.appRows(rows: List<LibraryApp>) {
            items(rows, key = { "app-${it.packageName}" }) { entry ->
                CycloneSimpleCard(Modifier.fillMaxWidth().clickable { query = ""; app = entry.packageName; tab = 0 }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        CycloneAppIcon(entry.packageName, Modifier.size(36.dp))
                        Column(Modifier.weight(1f)) {
                            Text(entry.name, style = MaterialTheme.typography.titleMedium)
                            Text("${entry.skills.size} skills · ${entry.routines.size} routines" + if (entry.installed) "" else " · Not installed", style = MaterialTheme.typography.bodySmall)
                        }
                        Icon(CycloneIcons.ChevronRight, "Open app library", Modifier.size(20.dp))
                    }
                }
            }
        }
        when {
            searching -> {
                if (results.empty) item { Text("No apps, skills or routines match your search.") }
                if (results.apps.isNotEmpty()) { item { CycloneSectionTitle("Apps") }; appRows(results.apps) }
                if (results.skills.isNotEmpty()) { item { CycloneSectionTitle("Skills") }; skillRows(results.skills) }
                if (results.routines.isNotEmpty()) { item { CycloneSectionTitle("Routines") }; routineRows(results.routines) }
            }
            activeApp != null -> {
                if (activeApp.skills.isNotEmpty()) { item { CycloneSectionTitle("Skills") }; skillRows(activeApp.skills) }
                if (activeApp.routines.isNotEmpty()) { item { CycloneSectionTitle("Routines") }; routineRows(activeApp.routines) }
                if (activeApp.skills.isEmpty() && activeApp.routines.isEmpty()) item { Text("No skills or routines for this app yet. Add one from the Marketplace or teach Cyclone.") }
            }
            tab == 0 -> appRows(apps)
            tab == 1 -> {
                item { Text("Included tested routes and your locally route-verified skills. Skills awaiting verification remain available under Apps and in the Marketplace.", style = MaterialTheme.typography.bodySmall) }
                skillRows(skills)
                if (skills.isEmpty()) item { Text("No verified skills yet. Try an included Instagram skill or complete and save a successful run.") }
            }
            else -> {
                routineRows(routines)
                if (routines.isEmpty()) item { Text("No routines yet. Describe one to Cyclone or teach it by doing.") }
            }
        }
    }
    selectedSkill?.let { id ->
        Marketplace.listing(id)?.let { listing ->
            ListingSheet(context, listing, Marketplace.installs(context).get(id), labels) { selectedSkill = null }
        }
    }
}

@Composable
@OptIn(ExperimentalComposeUiApi::class)
private fun LibrarySkillRow(listing: MarketListing, grounded: Boolean, onClick: () -> Unit) {
    CycloneSimpleCard(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { testTagsAsResourceId = true }
        .testTag(com.cyclone.mobile.ui.overlay.SkillDetailsNavigation.tag(listing.id)).clickable(role = Role.Button, onClick = onClick)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CycloneAppIcon(listing.apps.firstOrNull(), Modifier.size(36.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(listing.name, style = MaterialTheme.typography.titleSmall)
                Text(listing.summary, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(when {
                    InstagramSkills.byId(listing.id) != null -> "Included · Tested Android route"
                    grounded -> "Your skill · Route verified on this phone"
                    else -> "Added · Awaiting route verification"
                }, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            }
            Icon(CycloneIcons.ChevronRight, "Open skill", Modifier.size(20.dp))
        }
    }
}
