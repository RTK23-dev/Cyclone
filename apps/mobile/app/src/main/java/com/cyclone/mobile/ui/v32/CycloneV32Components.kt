package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import com.kyant.capsule.ContinuousCapsule
import com.kyant.capsule.ContinuousRoundedRectangle
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cyclone.mobile.automation.AutomationDefinition

private const val LEGACY_ENHANCED_CONTROL_ROW = "Enhanced control engine"

enum class V32Destination(val label: String, val icon: ImageVector) {
    HOME("Home", CycloneIcons.Home),
    PROFILES("Profiles", CycloneIcons.Person),
    AI("AI", CycloneIcons.AutoAwesome),
    ROUTINES("Skills", CycloneIcons.Bolt),
    BRAIN("Brain", CycloneIcons.AccountTree),
}

@Composable
fun CycloneV32TopBar(
    title: String,
    settingsOpen: Boolean,
    ready: Boolean,
    onSettings: () -> Unit,
    onBack: () -> Unit,
    onSearch: (() -> Unit)? = null,
) {
    Surface(color = Color.Transparent) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = CycloneSpacing.Page, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (settingsOpen && com.cyclone.mobile.ui.v32.ask.inAskGlass()) {
                // R5: back is a chrome glass chip, like the header chips on Home and the AI page.
                com.cyclone.mobile.ui.v32.ask.AskRoundChip("Back", onBack, shineOffset = 0.1f) {
                    Icon(CycloneIcons.ArrowLeftRTL, null, Modifier.size(20.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Ink)
                }
            } else if (settingsOpen) {
                IconButton(onClick = onBack, modifier = Modifier.size(42.dp)) {
                    Icon(CycloneIcons.ArrowLeftRTL, "Back")
                }
            } else {
                Surface(
                    modifier = Modifier.size(40.dp).clickable(onClick = onSettings),
                    shape = ContinuousRoundedRectangle(13.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.primary,
                ) {
                    Box(contentAlignment = Alignment.Center) { CycloneOrbitMark(Modifier.size(24.dp)) }
                }
            }
            Text(
                if (settingsOpen) "Settings" else title,
                style = MaterialTheme.typography.titleLarge.copy(
                    shadow = if (com.cyclone.mobile.ui.v32.ask.inAskGlass()) com.cyclone.mobile.ui.v32.ask.AskTextShadow else null,
                ),
                modifier = Modifier.weight(1f),
            )
            if (settingsOpen && onSearch != null && com.cyclone.mobile.ui.v32.ask.inAskGlass()) {
                // R6: the smart search from Settings, finding any setting (or anything else) by its words.
                com.cyclone.mobile.ui.v32.ask.AskRoundChip("Search", onSearch, shineOffset = 0.2f) {
                    Icon(CycloneIcons.Search, null, Modifier.size(20.dp), tint = com.cyclone.mobile.ui.v32.ask.AskGlass.Ink)
                }
            }
            if (!settingsOpen) {
                Surface(
                    modifier = Modifier.clickable(onClick = onSettings),
                    shape = ContinuousCapsule,
                    color = if (ready) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = if (ready) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onTertiaryContainer,
                ) {
                    Row(
                        Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            Modifier.size(7.dp).background(
                                if (ready) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.tertiary,
                                CircleShape,
                            ),
                        )
                        Text(if (ready) "Ready" else "Setup", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}

/** Pixel budgets for equal or compact tabs. Null keeps the original equal-width Row. */
internal fun v32TabWidths(available: Int, labelWidths: List<Int>, minimum: Int): List<Int>? {
    if (labelWidths.isEmpty()) return null
    val equalWidth = available / labelWidths.size
    if (labelWidths.all { it <= equalWidth } || equalWidth < minimum) return null
    val widths = MutableList(labelWidths.size) { minimum }
    var remaining = available - minimum * widths.size
    // Fit the shorter labels first when space is genuinely insufficient for all of them.
    for (index in labelWidths.indices.sortedBy { labelWidths[it] }) {
        val added = (labelWidths[index] - minimum).coerceIn(0, remaining)
        widths[index] += added
        remaining -= added
    }
    return widths.mapIndexed { index, width ->
        width + remaining / widths.size + if (index < remaining % widths.size) 1 else 0
    }
}

/** Keep the normal standoff unless small gutter changes can fit all labels and all targets. */
internal fun v32TabOuterInset(
    available: Int,
    requiredWidths: List<Int>,
    minimumTarget: Int,
    normalInset: Int,
    minimumInset: Int,
    trayInset: Int,
): Int {
    val required = requiredWidths.sumOf { maxOf(it, minimumTarget) }
    val largestFittingInset = (available - required - 2 * trayInset) / 2
    return if (largestFittingInset in minimumInset until normalInset) largestFittingInset else normalInset
}

@Composable
fun CycloneV32BottomBar(selected: V32Destination, onSelect: (V32Destination) -> Unit) {
    val density = LocalDensity.current
    val imeVisible = WindowInsets.ime.getBottom(density) > 0
    if (imeVisible) return
    val textMeasurer = rememberTextMeasurer(cacheSize = 10)
    val labelStyle = MaterialTheme.typography.labelSmall

    val labelInset = 1.dp
    val trayInset = 4.dp
    val normalEdge = 14.dp
    val minimumEdge = 6.dp
    val minimumTarget = with(density) { 48.dp.roundToPx() }
    val labelPadding = with(density) { 2 * labelInset.roundToPx() }
    val requiredWidths = V32Destination.entries.map { destination ->
        // Use the wider weight for both states; selecting a tab never moves its neighbours.
        listOf(FontWeight.Medium, FontWeight.SemiBold).maxOf { weight ->
            textMeasurer.measure(
                destination.label, style = labelStyle.copy(fontWeight = weight),
                softWrap = false, maxLines = 1,
            ).size.width
        }
    }

    BoxWithConstraints(Modifier.fillMaxWidth().navigationBarsPadding()) {
        val outside = with(density) {
            val normal = normalEdge.roundToPx()
            val fitted = v32TabOuterInset(
                constraints.maxWidth, requiredWidths.map { it + labelPadding + 2 },
                minimumTarget, normal, minimumEdge.roundToPx(), trayInset.roundToPx(),
            )
            if (fitted == normal) normalEdge else fitted.toDp()
        }
        Column(
            Modifier.fillMaxWidth().padding(start = outside, end = outside, top = 5.dp, bottom = 8.dp),
        ) {
            CycloneLiquidTray(height = 62.dp, contentPadding = trayInset) {
                BoxWithConstraints(Modifier.fillMaxWidth().fillMaxHeight()) {
                    val labelsNeedFit = requiredWidths.any { it > constraints.maxWidth / V32Destination.entries.size }
                    val widths = if (labelsNeedFit) {
                        v32TabWidths(constraints.maxWidth, requiredWidths.map { it + labelPadding }, minimumTarget)
                    } else null
                    val lensWidth = widths?.let { with(density) { it[selected.ordinal].toDp() } }
                    val lensStart = widths?.let { with(density) { it.take(selected.ordinal).sum().toDp() } }
                    CycloneLiquidSelectionLens(
                        selectedIndex = selected.ordinal,
                        itemCount = V32Destination.entries.size,
                        totalWidth = maxWidth,
                        modifier = Modifier.align(Alignment.CenterStart),
                        height = 48.dp,
                        horizontalInset = 4.dp,
                        selectedItemWidth = lensWidth,
                        selectedItemStart = lensStart,
                    )
                    Row(
                        Modifier.fillMaxWidth().fillMaxHeight().selectableGroup(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        V32Destination.entries.forEach { destination ->
                            val isSelected = selected == destination
                            val tint by animateColorAsState(
                                targetValue = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                animationSpec = tween(180),
                                label = "Cyclone nav tint",
                            )
                            Column(
                                modifier = Modifier
                                    .weight(widths?.get(destination.ordinal)?.toFloat() ?: 1f)
                                    .fillMaxHeight()
                                    .selectable(selected = isSelected, role = Role.Tab, onClick = { onSelect(destination) }),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Icon(
                                    imageVector = when (destination) {
                                        V32Destination.HOME -> CycloneIcons.Home
                                        V32Destination.PROFILES -> CycloneIcons.Person
                                        V32Destination.AI -> CycloneIcons.MessageCircle
                                        V32Destination.ROUTINES -> CycloneIcons.Bolt
                                        V32Destination.BRAIN -> CycloneIcons.Psychology
                                    },
                                    contentDescription = destination.label,
                                    modifier = Modifier.size(if (destination == V32Destination.AI) 23.dp else 21.dp),
                                    tint = tint,
                                )
                                androidx.compose.foundation.layout.Spacer(Modifier.height(2.dp))
                                Text(
                                    destination.label,
                                    modifier = if (labelsNeedFit) Modifier.padding(horizontal = labelInset) else Modifier,
                                    style = labelStyle,
                                    color = tint,
                                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = !labelsNeedFit,
                                    overflow = if (labelsNeedFit) TextOverflow.Ellipsis else TextOverflow.Clip,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun CycloneSegmentedControl(
    options: List<String>,
    selected: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (options.isEmpty()) return
    val density = LocalDensity.current
    val textMeasurer = rememberTextMeasurer(cacheSize = options.size * 2)
    val labelStyle = MaterialTheme.typography.labelMedium
    val requiredWidths = options.map { option ->
        // Reserve for both weights so the layout does not jump when selection changes.
        listOf(FontWeight.Medium, FontWeight.SemiBold).maxOf { weight ->
            textMeasurer.measure(
                option, style = labelStyle.copy(fontWeight = weight), softWrap = false, maxLines = 1,
            ).size.width
        } + 2
    }
    val minimumWidth = with(density) { 48.dp.roundToPx() }
    CycloneLiquidTray(modifier = modifier.fillMaxWidth(), height = 48.dp, contentPadding = 4.dp) {
        BoxWithConstraints(Modifier.fillMaxWidth().fillMaxHeight()) {
            // Keep the original equal segments unless a wider label needs room and all can fit.
            val widths = if (requiredWidths.sumOf { maxOf(it, minimumWidth) } <= constraints.maxWidth) {
                v32TabWidths(constraints.maxWidth, requiredWidths, minimumWidth)
            } else null
            val lensWidth = widths?.getOrNull(selected)?.let { with(density) { it.toDp() } }
            val lensStart = widths?.takeIf { selected in it.indices }?.let {
                with(density) { it.take(selected).sum().toDp() }
            }
            CycloneLiquidSelectionLens(
                selectedIndex = selected,
                itemCount = options.size,
                totalWidth = maxWidth,
                modifier = Modifier.align(Alignment.CenterStart),
                height = 38.dp,
                horizontalInset = 4.dp,
                selectedItemWidth = lensWidth,
                selectedItemStart = lensStart,
            )
            Row(Modifier.fillMaxWidth().fillMaxHeight().selectableGroup()) {
                options.forEachIndexed { index, label ->
                    val active = selected == index
                    val textColor by animateColorAsState(
                        targetValue = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        animationSpec = tween(170),
                        label = "Cyclone segment text",
                    )
                    Box(
                        modifier = Modifier
                            .weight(widths?.get(index)?.toFloat() ?: 1f)
                            .fillMaxHeight()
                            .selectable(selected = active, role = Role.Tab, onClick = { onSelect(index) })
                            .semantics(mergeDescendants = true) { contentDescription = label },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            style = labelStyle,
                            color = textColor,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun CycloneRoutineCard(
    automation: AutomationDefinition,
    tone: CyclonePastel,
    onOpen: () -> Unit,
    onEnabledChange: (Boolean) -> Unit,
) {
    Card(
        onClick = onOpen,
        shape = ContinuousRoundedRectangle(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Surface(
                    shape = ContinuousRoundedRectangle(13.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                ) {
                    Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                        CycloneAppIcon(automation.appPackages.firstOrNull(), Modifier.size(30.dp))
                    }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        automation.name,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        automation.v32TriggerSummary(),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                CycloneLiquidToggle(checked = automation.enabled, onCheckedChange = onEnabledChange)
            }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    buildString {
                        append("${automation.steps.size} ${if (automation.steps.size == 1) "action" else "actions"}")
                        automation.categories.firstOrNull()?.let { append(" · $it") }
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    if (automation.enabled) "On" else "Off",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (automation.enabled) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
fun CyclonePermissionRow(
    icon: ImageVector,
    title: String,
    body: String,
    ready: Boolean,
    actionLabel: String = if (ready) "Ready" else "Enable",
    onClick: () -> Unit,
) {
    if (title == LEGACY_ENHANCED_CONTROL_ROW) return

    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Surface(
            shape = ContinuousRoundedRectangle(13.dp),
            color = if (ready) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceVariant,
        ) {
            Box(Modifier.size(42.dp), contentAlignment = Alignment.Center) {
                Icon(
                    if (ready) CycloneIcons.Check else icon,
                    null,
                    modifier = Modifier.size(20.dp),
                    tint = if (ready) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text(
                body,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(actionLabel, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
    }
}
