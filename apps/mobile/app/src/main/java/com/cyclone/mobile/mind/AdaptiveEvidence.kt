package com.cyclone.mobile.mind

/** Recovery policy from observed receipts, not from a fixed action plan or a second agent. */
class AdaptiveEvidence {
    private var failedMutation: String? = null
    private var failures = 0
    private var pending = false
    var recoveries = 0
        private set

    fun receipt(tool: String, ok: Boolean, skipped: Boolean, progress: Boolean) {
        if (skipped || recoveries >= MAX_RECOVERIES) return
        if (ok && progress) {
            clear()
        } else if (!ok && tool == "task_finish") {
            pending = true
        } else if (!ok && tool in MUTATIONS) {
            failures = if (failedMutation == tool) failures + 1 else 1
            failedMutation = tool
            if (failures >= 2) pending = true
        }
    }

    /** Consume at most one recovery turn per stalled period, twice per uninterrupted loop. */
    fun recover(): Boolean {
        if (!pending || recoveries >= MAX_RECOVERIES) return false
        clear()
        recoveries++
        return true
    }

    private fun clear() { failedMutation = null; failures = 0; pending = false }

    companion object {
        const val MAX_RECOVERIES = 2
        private val MUTATIONS = setOf("tap", "tap_point", "long_press", "double_tap", "drag", "swipe", "scroll",
            "type_text", "open_app", "open_settings", "back", "home")
    }
}
