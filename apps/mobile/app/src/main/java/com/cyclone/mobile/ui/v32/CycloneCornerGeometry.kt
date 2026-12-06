package com.cyclone.mobile.ui.v32

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Concentric rectangular inner surfaces keep the same corner centers as the outer glass. */
internal fun cycloneInsetRadius(outer: Dp, inset: Dp): Dp = (outer - inset).coerceAtLeast(0.dp)
