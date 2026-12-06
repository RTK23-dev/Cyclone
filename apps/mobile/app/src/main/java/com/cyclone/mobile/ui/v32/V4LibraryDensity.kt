package com.cyclone.mobile.ui.v32

/** Viewport decisions and evidence formatting only. */
internal object V4LibraryDensity {
    fun profileColumns(widthDp: Int, fontScale: Float): Int =
        if (widthDp < 360 || fontScale >= 1.25f) 2 else 3

    /** No confidence is a different state from measured zero confidence. */
    fun confidencePercent(confidence: List<Double>): Int? {
        val known = confidence.filter { it.isFinite() }
        return if (known.isEmpty()) null else (known.map { it.coerceIn(0.0, 1.0) }.average() * 100).toInt()
    }
}
