package com.cyclone.mobile.ui.v32

import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import com.kyant.capsule.ContinuousRoundedRectangle
import com.cyclone.mobile.ui.overlay.glass.GlassPalette
import com.cyclone.mobile.ui.v32.ask.AskGlass

/** V5 surface for modal editors. Material retains focus, back, and dialog accessibility. */
@Composable
internal fun V5CobaltDialog(
    onDismissRequest: () -> Unit,
    title: @Composable () -> Unit,
    text: @Composable () -> Unit,
    confirmButton: @Composable () -> Unit,
    dismissButton: @Composable () -> Unit,
    icon: (@Composable () -> Unit)? = null,
) {
    val cobalt = GlassPalette.ASK_COBALT
    AlertDialog(
        onDismissRequest = onDismissRequest,
        title = title,
        text = text,
        confirmButton = confirmButton,
        dismissButton = dismissButton,
        icon = icon,
        shape = ContinuousRoundedRectangle(26.dp),
        containerColor = cobalt.body.second,
        titleContentColor = AskGlass.Ink,
        textContentColor = AskGlass.Muted,
        iconContentColor = cobalt.sheen,
        tonalElevation = 0.dp,
    )
}
