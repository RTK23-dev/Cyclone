package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cyclone.mobile.ui.overlay.glass.LocalTiltGlass
import com.cyclone.mobile.ui.overlay.glass.glassCapsule

/**
 * Discrete choice control for 2-4 mutually-exclusive options.
 *
 * A standalone bar owns one refractive tray. When already inside a liquid panel the tray is
 * omitted so the selected option is only the moving chromatic lens — never a second darkened box.
 */
@Composable
internal fun CycloneLiquidChoiceBar(
    options: List<String>,
    selectedIndex: Int?,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    segmentWidths: List<Int>? = null,
    labelPadding: Dp = 6.dp,
) {
    if (options.isEmpty()) return
    val height = if (compact) 42.dp else 48.dp
    val lensHeight = if (compact) 30.dp else 36.dp
    val embedded = LocalCycloneInsideLiquidHost.current

    val track: @Composable () -> Unit = {
        BoxWithConstraints(Modifier.fillMaxWidth().fillMaxHeight()) {
            val segmentTotal = segmentWidths?.sum()?.toFloat()
            selectedIndex?.takeIf { it in options.indices }?.let { index ->
                CycloneLiquidSelectionLens(
                    selectedIndex = index,
                    itemCount = options.size,
                    totalWidth = maxWidth,
                    modifier = Modifier.align(Alignment.CenterStart),
                    height = lensHeight,
                    horizontalInset = 4.dp,
                    selectedItemWidth = segmentWidths?.let { maxWidth * (it[index] / requireNotNull(segmentTotal)) },
                    selectedItemStart = segmentWidths?.let { maxWidth * (it.take(index).sum() / requireNotNull(segmentTotal)) },
                )
            }
            Row(
                Modifier.fillMaxWidth().fillMaxHeight().selectableGroup(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                options.forEachIndexed { index, label ->
                    val active = selectedIndex == index
                    val color by animateColorAsState(
                        targetValue = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        animationSpec = tween(170),
                        label = "Cyclone liquid choice tint",
                    )
                    Box(
                        modifier = Modifier
                            .weight(segmentWidths?.get(index)?.toFloat() ?: 1f)
                            .fillMaxHeight()
                            .selectable(
                                selected = active,
                                role = Role.RadioButton,
                                onClick = { onSelect(index) },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            modifier = Modifier.padding(horizontal = labelPadding),
                            style = if (compact) MaterialTheme.typography.labelSmall else MaterialTheme.typography.labelMedium,
                            color = color,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }

    if (embedded) {
        Box(modifier.height(height).fillMaxWidth(), contentAlignment = Alignment.Center) { track() }
    } else {
        CycloneLiquidTray(modifier = modifier, height = height, contentPadding = 3.dp) { track() }
    }
}

internal enum class V4SettingsChoiceLayout { EQUAL, FITTED, STACKED }

internal data class V4SettingsChoiceFit(
    val layout: V4SettingsChoiceLayout,
    val segmentWidths: List<Int>? = null,
)

internal fun v4SettingsChoiceFit(
    available: Int, labels: List<Int>, regularPadding: Int, fittedPadding: Int, minimumTarget: Int,
): V4SettingsChoiceFit {
    if (labels.isEmpty() || labels.all { maxOf(it + regularPadding, minimumTarget) <= available / labels.size }) {
        return V4SettingsChoiceFit(V4SettingsChoiceLayout.EQUAL)
    }
    val minimums = labels.map { maxOf(it + fittedPadding, minimumTarget) }
    val remaining = available - minimums.sum()
    if (remaining < 0) return V4SettingsChoiceFit(V4SettingsChoiceLayout.STACKED)
    val widths = minimums.mapIndexed { index, width ->
        width + remaining / labels.size + if (index < remaining % labels.size) 1 else 0
    }
    return V4SettingsChoiceFit(V4SettingsChoiceLayout.FITTED, widths)
}

/** Keep the original row whenever the actual labels fit. Used only by app Settings. */
@Composable
internal fun CycloneSettingsReadableChoices(
    options: List<String>,
    selectedIndex: Int?,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (options.isEmpty()) return
    val density = LocalDensity.current
    val embedded = LocalCycloneInsideLiquidHost.current
    val measure = rememberTextMeasurer()
    // Measure for the selected font weight even when an option is not selected.
    val labelStyle = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold)
    val fittedPadding = 4.dp
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val trackWidth = if (embedded) maxWidth else (maxWidth - 6.dp).coerceAtLeast(0.dp)
        val fit = with(density) {
            val labelPixels = options.map {
                measure.measure(it, style = labelStyle, maxLines = 1, softWrap = false).size.width + 2
            }
            v4SettingsChoiceFit(trackWidth.roundToPx(), labelPixels, 12.dp.roundToPx(),
                (fittedPadding * 2).roundToPx(), 48.dp.roundToPx())
        }
        if (fit.layout != V4SettingsChoiceLayout.STACKED) {
            CycloneLiquidChoiceBar(
                options, selectedIndex, onSelect, Modifier.fillMaxWidth(),
                segmentWidths = fit.segmentWidths,
                labelPadding = if (fit.layout == V4SettingsChoiceLayout.FITTED) fittedPadding else 6.dp,
            )
        } else {
            Column(Modifier.fillMaxWidth().selectableGroup()) {
                options.forEachIndexed { index, label ->
                    val active = selectedIndex == index
                    BoxWithConstraints(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .selectable(selected = active, role = Role.RadioButton, onClick = { onSelect(index) }),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (active) CycloneLiquidSelectionLens(
                            selectedIndex = 0, itemCount = 1, totalWidth = maxWidth,
                            modifier = Modifier.align(Alignment.CenterStart), height = 36.dp, horizontalInset = 4.dp,
                        )
                        Text(label, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelMedium,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

/**
 * Compact binary liquid control. The moving lens is visibly smaller than the tray and therefore
 * reads as a thumb travelling through one physical object rather than another box drawn inside it.
 */
@Composable
internal fun CycloneLiquidToggle(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    CycloneLiquidTray(
        modifier = modifier.width(62.dp),
        height = 38.dp,
        contentPadding = 3.dp,
    ) {
        BoxWithConstraints(
            Modifier
                .fillMaxWidth()
                .fillMaxHeight()
                .toggleable(
                    value = checked,
                    enabled = enabled,
                    role = Role.Switch,
                    onValueChange = onCheckedChange,
                ),
        ) {
            CycloneLiquidSelectionLens(
                selectedIndex = if (checked) 1 else 0,
                itemCount = 2,
                totalWidth = maxWidth,
                modifier = Modifier.align(Alignment.CenterStart),
                height = 28.dp,
                horizontalInset = 3.dp,
            )
            if (checked) {
                Box(
                    Modifier
                        .align(Alignment.CenterEnd)
                        .width(maxWidth / 2)
                        .fillMaxHeight(),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        CycloneIcons.Check,
                        contentDescription = null,
                        modifier = Modifier.size(15.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }
    }
}

/**
 * One liquid trigger used by in-layout selectors. The expanded content is owned by the caller in
 * the same Compose hierarchy; no Material Popup is required for backdrop-dependent controls.
 */
@Composable
internal fun CycloneLiquidMenuTrigger(
    title: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    enabled: Boolean = true,
) {
    val height = if (compact) 46.dp else 54.dp
    // Tilt Glass: the trigger is pressed, so it is a lit capsule with the press glow rather than a veil tray.
    val glass = LocalTiltGlass.current
    val frame: @Composable (@Composable BoxScope.() -> Unit) -> Unit = { inner ->
        if (glass) Box(
            modifier.height(height).fillMaxWidth().glassCapsule(height / 2, onClick, enabled = enabled),
            contentAlignment = Alignment.Center,
            content = inner,
        ) else CycloneLiquidTray(modifier = modifier, height = height, contentPadding = 3.dp, content = inner)
    }
    frame {
        Row(
            Modifier
                .fillMaxWidth()
                .fillMaxHeight()
                .then(if (glass) Modifier else Modifier.clickable(enabled = enabled, role = Role.Button, onClick = onClick))
                .padding(horizontal = if (glass) 16.dp else 13.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (compact) {
                    Text(
                        value,
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                } else {
                    androidx.compose.foundation.layout.Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(title, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            value,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            Icon(
                CycloneIcons.KeyboardArrowDown,
                contentDescription = "Choose $title",
                modifier = Modifier.size(19.dp),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
