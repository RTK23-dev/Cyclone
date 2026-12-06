package com.cyclone.mobile.ui.v32

/** A row is a visual preference, never a reason to clip an existing task control. */
internal object TaskControlLayout {
    fun fits(widestLabelPx: Int, usableSlotPx: Float): Boolean =
        widestLabelPx >= 0 && usableSlotPx.isFinite() && usableSlotPx >= widestLabelPx
}
