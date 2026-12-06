package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import com.kyant.capsule.ContinuousCapsule
import com.kyant.capsule.ContinuousRoundedRectangle
import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cyclone.mobile.gateway.GatewaySettingsActivity
import com.cyclone.mobile.market.ConnectionState
import com.cyclone.mobile.market.InputKind
import com.cyclone.mobile.market.InstalledListing
import com.cyclone.mobile.market.MarketConnection
import com.cyclone.mobile.market.MarketError
import com.cyclone.mobile.market.MarketListing
import com.cyclone.mobile.market.MarketRules
import com.cyclone.mobile.market.Marketplace

/**
 * Cyclone Marketplace on the phone: recipes and connections, laid out like a store (featured, for you, from Cyclone,
 * connections) with an "N installed" entry to manage what you have. Adding saves your inputs; nothing runs until Run.
 */
@Composable
fun CycloneMarketplacePage(context: Context, onBack: () -> Unit, onModelSettings: () -> Unit) {
    val revision by Marketplace.revision.collectAsState()
    val catalog = remember(revision) { Marketplace.ownerSkills(context); Marketplace.catalog() }
    val installed = remember(revision) { Marketplace.installs(context).list().associateBy { it.id } }
    val apps = remember { Marketplace.installedApps(context) }
    val connections = remember(revision) { Marketplace.connections(context) }
    var query by rememberSaveable { mutableStateOf("") }
    var showInstalled by rememberSaveable { mutableStateOf(false) }
    var open by rememberSaveable { mutableStateOf<String?>(null) }

    val viewportDp = LocalConfiguration.current.screenWidthDp
    val textScale = LocalDensity.current.fontScale
    val landingTitleLines = v4MarketplaceLandingTitleLines(viewportDp, textScale)
    val featuredCardWidth = if (landingTitleLines > 1) {
        val textMeasure = rememberTextMeasurer()
        val density = LocalDensity.current
        val titleStyle = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold)
        val largestWord = remember(catalog, titleStyle, textMeasure, density) {
            catalog.asSequence().filter { it.featured && it.publisher.id != "owner" }
                .flatMap { it.name.split(Regex("\\s+")).asSequence() }
                .filter(String::isNotBlank)
                .maxOfOrNull { textMeasure.measure(it, style = titleStyle, maxLines = 1, softWrap = false).size.width }
                ?: 0
        }
        // Reserve both 16dp card insets, plus a small rounding allowance. Keep the next card discoverable.
        v4MarketplaceFeaturedWidth(with(density) { largestWord.toDp() }, viewportDp)
    } else 158.dp

    BackHandler { if (showInstalled) showInstalled = false else onBack() }

    val suggestions = remember(revision) { MarketRules.suggestions(catalog, apps, installed.keys).take(6) }
    val filtered = query.trim().let { q ->
        if (q.isBlank()) emptyList() else catalog.filter {
            it.name.contains(q, true) || it.summary.contains(q, true) || it.category.contains(q, true) ||
                it.apps.any { pkg -> apps[pkg]?.contains(q, true) == true }
        }
    }

    LazyColumn(contentPadding = cyclonePageInsets(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        item { CycloneBackRow(if (showInstalled) "Marketplace" else "Skills") { if (showInstalled) showInstalled = false else onBack() } }
        item {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(if (showInstalled) "Installed" else "Marketplace", style = MaterialTheme.typography.headlineLarge)
                if (!showInstalled) InstalledChip(installed.size) { showInstalled = true }
            }
        }
        if (showInstalled) {
            val mine = catalog.filter { it.id in installed }
            if (mine.isEmpty()) item {
                Text("Nothing added yet. Get more skills from the Marketplace. Included Instagram skills are already in your Skills library.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            items(mine, key = { it.id }) { listing ->
                ListingRow(listing, installed[listing.id], reason = installed[listing.id]?.let { runsLabel(it) }) { open = listing.id }
            }
            return@LazyColumn
        }
        item {
            OutlinedTextField(
                value = query, onValueChange = { query = it.take(60) }, singleLine = true,
                leadingIcon = { Icon(CycloneIcons.Search, null) },
                placeholder = { Text("Search") },
                shape = ContinuousRoundedRectangle(24.dp), modifier = Modifier.fillMaxWidth(),
            )
        }
        if (query.isNotBlank()) {
            if (filtered.isEmpty()) item { Text("No matches.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
            items(filtered, key = { "q-" + it.id }) { listing -> ListingRow(listing, installed[listing.id]) { open = listing.id } }
            return@LazyColumn
        }
        val featured = catalog.filter { it.featured && it.publisher.id != "owner" }
        val visible = featured.mapTo(mutableSetOf()) { it.id }
        val forYourApps = suggestions.filter { (listing, _) -> listing.publisher.id != "owner" && visible.add(listing.id) }
        val saved = catalog.filter { it.publisher.id == "owner" && visible.add(it.id) }
        val more = catalog.filter { visible.add(it.id) }
        if (featured.isNotEmpty()) {
            item { CycloneSectionTitle("Featured") }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(end = 8.dp)) {
                    items(featured, key = { "f-" + it.id }) { listing -> FeaturedCard(listing, featuredCardWidth) { open = listing.id } }
                }
            }
        }
        if (forYourApps.isNotEmpty()) {
            item { CycloneSectionTitle("For your apps") }
            items(forYourApps, key = { "s-" + it.first.id }) { (listing, reason) ->
                ListingRow(listing, installed[listing.id], reason = reason, titleLines = landingTitleLines) { open = listing.id }
            }
        }
        if (saved.isNotEmpty()) {
            item { CycloneSectionTitle("Your skills") }
            items(saved, key = { "y-" + it.id }) { listing ->
                ListingRow(listing, installed[listing.id], reason = installed[listing.id]?.let { runsLabel(it) }, titleLines = landingTitleLines) { open = listing.id }
            }
        }
        if (more.isNotEmpty()) {
            item { CycloneSectionTitle("More to explore") }
            items(more, key = { "c-" + it.id }) { listing -> ListingRow(listing, installed[listing.id], titleLines = landingTitleLines) { open = listing.id } }
        }
        item { CycloneSectionTitle("Connections") }
        items(connections, key = { "k-" + it.id }) { connection ->
            ConnectionRow(connection) {
                when (connection.id) {
                    "openrouter" -> onModelSettings()
                    else -> runCatching { context.startActivity(Intent(context, GatewaySettingsActivity::class.java)) }
                }
            }
        }
        item {
            Text("Skills run as Cyclone missions. Cyclone asks before sending, deleting or paying. Passwords use secure delivery or the Secrets Card.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }

    catalog.firstOrNull { it.id == open }?.let { listing ->
        ListingSheet(context, listing, installed[listing.id], apps, onDismiss = { open = null })
    }
}

internal fun v4MarketplaceLandingTitleLines(widthDp: Int, textScale: Float): Int = when {
    widthDp !in 1..420 || textScale < 1.2f -> 1
    textScale >= 1.75f -> 3
    else -> 2
}

internal fun v4MarketplaceFeaturedWidth(widestWord: Dp, viewportDp: Int): Dp {
    val base = 158.dp
    val maxCardWidth = (viewportDp - 72).dp.coerceAtLeast(base)
    return (widestWord + 36.dp).coerceIn(base, maxCardWidth)
}

private fun runsLabel(entry: InstalledListing): String =
    if (entry.runs == 0) "Added, not run yet" else "Ran ${entry.runs} time${if (entry.runs == 1) "" else "s"}"

@Composable
private fun InstalledChip(count: Int, onClick: () -> Unit) {
    Row(
        Modifier.clip(ContinuousCapsule).clickable(onClick = onClick)
            .border(.8.dp, MaterialTheme.colorScheme.outlineVariant, ContinuousCapsule)
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .semantics { contentDescription = "$count installed" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text("$count installed", style = MaterialTheme.typography.labelLarge)
        Icon(CycloneIcons.ChevronRight, null, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun Glyph(symbol: androidx.compose.ui.graphics.vector.ImageVector, size: Int) {
    Box(
        Modifier.size(size.dp).clip(ContinuousRoundedRectangle((size / 3).dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .14f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(symbol, contentDescription = null, modifier = Modifier.size((size * .48f).dp), tint = MaterialTheme.colorScheme.primary)
    }
}

@Composable
@OptIn(ExperimentalComposeUiApi::class)
private fun FeaturedCard(listing: MarketListing, cardWidth: Dp, onClick: () -> Unit) {
    CycloneSimpleCard(Modifier.width(cardWidth).semantics(mergeDescendants = true) { testTagsAsResourceId = true }
        .testTag(com.cyclone.mobile.ui.overlay.SkillDetailsNavigation.tag(listing.id)).clickable(role = Role.Button, onClick = onClick)) {
        Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Glyph(marketListingIcon(listing.id), 64)
            Text("${listing.publisher.name}'s", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(listing.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
@OptIn(ExperimentalComposeUiApi::class)
private fun ListingRow(
    listing: MarketListing,
    entry: InstalledListing?,
    reason: String? = null,
    titleLines: Int = 1,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) { testTagsAsResourceId = true }
            .testTag(com.cyclone.mobile.ui.overlay.SkillDetailsNavigation.tag(listing.id))
            .clip(ContinuousRoundedRectangle(16.dp)).clickable(role = Role.Button, onClick = onClick).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Glyph(marketListingIcon(listing.id), 46)
        Column(Modifier.weight(1f)) {
            Text(listing.name, style = MaterialTheme.typography.titleSmall, maxLines = titleLines, overflow = TextOverflow.Ellipsis)
            Text(reason ?: listing.summary, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        OutlinedButton(onClick = onClick, shape = ContinuousRoundedRectangle(18.dp), contentPadding = PaddingValues(horizontal = 14.dp)) {
            Text(if (entry != null || com.cyclone.mobile.market.InstagramSkills.byId(listing.id) != null) "Open" else "Add")
        }
    }
}

@Composable
private fun ConnectionRow(connection: MarketConnection, onAction: () -> Unit) {
    CycloneSimpleCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Glyph(marketConnectionIcon(connection.id), 42)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(connection.name, style = MaterialTheme.typography.titleSmall)
                    CycloneStatusPill(when (connection.state) {
                        ConnectionState.CONNECTED -> "Connected"
                        ConnectionState.NEEDS_SETUP -> "Set up"
                        ConnectionState.OFF -> "Off"
                    }, positive = connection.state == ConnectionState.CONNECTED)
                }
                Text(connection.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onAction) { Text(if (connection.state == ConnectionState.CONNECTED) "Manage" else "Set up") }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ListingSheet(
    context: Context,
    listing: MarketListing,
    entry: InstalledListing?,
    apps: Map<String, String>,
    onDismiss: () -> Unit,
) {
    if (listing.id == com.cyclone.mobile.market.InstagramSkills.ACCOUNT_SETUP) {
        InstagramAccountSetupSheet(context, onDismiss)
        return
    }
    val native = com.cyclone.mobile.market.InstagramSkills.byId(listing.id)
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val values = remember(listing.id, entry) {
        mutableStateMapOf<String, String>().apply { listing.inputs.forEach { put(it.name, entry?.inputs?.get(it.name) ?: it.default) } }
    }
    var message by remember(listing.id) { mutableStateOf<String?>(null) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheet) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Glyph(marketListingIcon(listing.id), 56)
                Column(Modifier.weight(1f)) {
                    Text(listing.name, style = MaterialTheme.typography.titleLarge)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("by ${listing.publisher.name} · ${listing.category}", style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (listing.publisher.verified) Icon(CycloneIcons.Verified, "Verified publisher", Modifier.size(14.dp),
                            tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
            Text(listing.summary, style = MaterialTheme.typography.bodyLarge)
            native?.let {
                Text("Included · Tested Android route", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
                Disclosure("The tested route", it.route)
                Text(it.limitation, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Disclosure("What it does", listing.does)
            if (listing.apps.isNotEmpty()) Disclosure("Apps it uses", listing.apps.map { apps[it] ?: it })
            Disclosure("Asks you first", listing.asksFirst.ifEmpty { listOf("Nothing: it does not send, delete or pay.") })
            Text("“${listing.goal}”", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            listing.inputs.forEach { input ->
                if (input.kind == InputKind.CHOICE) {
                    MarketplaceChoiceField(input.label, input.choices, values[input.name]) { choice ->
                        values[input.name] = choice
                    }
                } else {
                    OutlinedTextField(
                        value = values[input.name].orEmpty(), onValueChange = { values[input.name] = it.take(MarketRules.MAX_INPUT) },
                        label = { Text(input.label) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                        keyboardOptions = KeyboardOptions(keyboardType = if (input.kind == InputKind.NUMBER) KeyboardType.Number else KeyboardType.Text),
                    )
                }
            }
            message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                val save = {
                    message = try {
                        Marketplace.add(context, listing.id, values.toMap(), "phone"); null
                    } catch (error: MarketError) { error.message }
                }
                if (native != null) {
                    Button(onClick = {
                        val refusal = Marketplace.runNative(context, listing.id, values.toMap())
                        if (refusal == null) onDismiss() else message = refusal.message
                    }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Run skill") }
                } else if (entry == null) {
                    Button(onClick = { save() }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Add") }
                } else {
                    OutlinedButton(onClick = {
                        Marketplace.remove(context, listing.id)
                        onDismiss()
                    }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Remove") }
                    Button(onClick = {
                        save()
                        if (message == null) {
                            val refusal = Marketplace.run(context, listing.id)
                            if (refusal == null) onDismiss() else message = refusal.message
                        }
                    }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("Run") }
                }
            }
        }
    }
}

/** The existing input chips, wrapping within the sheet rather than becoming unreachable at large text. */
@Composable
@OptIn(ExperimentalLayoutApi::class)
internal fun MarketplaceChoiceField(label: String, choices: List<String>, selected: String?, onSelect: (String) -> Unit) {
    Text(label, style = MaterialTheme.typography.labelLarge)
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        choices.forEach { choice ->
            FilterChip(selected = selected == choice, onClick = { onSelect(choice) }, label = { Text(choice) })
        }
    }
}

@Composable
private fun Disclosure(title: String, lines: List<String>) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, style = MaterialTheme.typography.labelLarge)
        lines.forEach { line ->
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.padding(top = 7.dp).size(5.dp).background(MaterialTheme.colorScheme.primary, CircleShape))
                Text(line, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

private fun marketListingIcon(id: String) = when (id) {
    "cyclone.notification-digest" -> CycloneIcons.Bell
    "cyclone.focus-timer" -> CycloneIcons.Clock
    "cyclone.inbox-brief" -> CycloneIcons.Mail
    "cyclone.whatsapp-catch-up" -> CycloneIcons.MessageCircle
    "cyclone.send-whatsapp" -> CycloneIcons.ArrowUpRight
    "cyclone.today" -> CycloneIcons.CalendarMonth
    "cyclone.directions" -> CycloneIcons.Compass
    "cyclone.play-music" -> CycloneIcons.Music
    "cyclone.youtube-find" -> CycloneIcons.PlayerPlay
    "cyclone.quick-answer" -> CycloneIcons.HelpCircle
    "cyclone.wind-down" -> CycloneIcons.Moon
    "cyclone.battery-check" -> CycloneIcons.Battery
    "cyclone.free-space" -> CycloneIcons.Folders
    "cyclone.quiet-until" -> CycloneIcons.BellOff
    "cyclone.instagram-prepare-post" -> CycloneIcons.PhotoEdit
    "cyclone.instagram-account-setup" -> CycloneIcons.UserPlus
    "cyclone.instagram-profile" -> CycloneIcons.User
    "cyclone.instagram-profile-editor" -> CycloneIcons.UserEdit
    "cyclone.instagram-search-accounts" -> CycloneIcons.Search
    "cyclone.instagram-comments" -> CycloneIcons.MessageCircle
    "cyclone.instagram-saved" -> CycloneIcons.Bookmark
    "cyclone.instagram-share-profile" -> CycloneIcons.Qrcode
    "cyclone.instagram-settings" -> CycloneIcons.Settings
    "cyclone.instagram-requests" -> CycloneIcons.Inbox
    else -> if (id.startsWith("you.")) CycloneIcons.Star else CycloneIcons.BuildingStore
}

private fun marketConnectionIcon(id: String) = when (id) {
    "openrouter" -> CycloneIcons.Sparkles
    "pc-gateway" -> CycloneIcons.DeviceDesktop
    else -> CycloneIcons.Plug
}
