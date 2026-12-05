package com.cyclone.mobile.ai

/** Consumer copy only. An absent/unknown record is never a recorded task failure. */
internal enum class V4TraceOutcomeKind { COMPLETE, ACTIVE, FAILED, STOPPED, UNAVAILABLE }

internal object V4TraceOutcomeCopy {
    fun kind(status: String?): V4TraceOutcomeKind = when (status) {
        "COMPLETED" -> V4TraceOutcomeKind.COMPLETE
        "RUNNING", "SUSPENDED", "HUMAN_OR_GATE" -> V4TraceOutcomeKind.ACTIVE
        "FAILED", "NON_CONVERGENT", "NON_CONVERGENCE" -> V4TraceOutcomeKind.FAILED
        "STOPPED", "CANCELLED" -> V4TraceOutcomeKind.STOPPED
        else -> V4TraceOutcomeKind.UNAVAILABLE
    }

    fun title(status: String?): String = when (status) {
        "COMPLETED" -> "Task completed"
        "RUNNING" -> "Task running"
        "SUSPENDED", "HUMAN_OR_GATE" -> "Waiting for you"
        "CANCELLED" -> "Task cancelled"
        "STOPPED" -> "Task stopped"
        "NON_CONVERGENT", "NON_CONVERGENCE" -> "Task did not converge"
        "FAILED" -> "Task failed"
        null, "" -> "Result unavailable"
        else -> "Status unavailable"
    }
}
