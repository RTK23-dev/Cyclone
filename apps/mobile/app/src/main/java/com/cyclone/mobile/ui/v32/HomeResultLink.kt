package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot
import com.cyclone.mobile.permissions.PhoneControlState

/** Resolves identifiers only; Home activity is never matched by title, goal, time, or last run. */
internal object HomeResultLink {
    private val savedId = Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,119}")

    fun missionFromTaskId(taskId: String): String? =
        taskId.takeIf { it.startsWith("mission-") }?.removePrefix("mission-")?.takeIf(savedId::matches)

    fun existingRoutine(link: String, candidates: List<String>): String? =
        candidates.firstOrNull { it == link }

    /** Never substitute a neighbor when an exact returned task has no visible saved outcome. */
    fun <T> existingOutcome(id: String?, records: List<T>, recordId: (T) -> String): T? =
        id?.let { exact -> records.firstOrNull { recordId(it) == exact } }

    /** The drawer paints one header per non-empty group before its list of run IDs. */
    fun historyRowIndex(run: String?, visibleGroups: List<List<String>>): Int? {
        if (run == null) return null
        var offset = 0
        for (ids in visibleGroups) {
            if (ids.isEmpty()) continue
            val row = ids.indexOf(run)
            if (row >= 0) return offset + 1 + row
            offset += 1 + ids.size
        }
        return null
    }
}

/** Same status and next action on Home and the targeted Android help card. */
internal object HomePhoneControlCopy {
    fun action(snapshot: PhoneControlSnapshot): String? = when (snapshot.state) {
        PhoneControlState.READY -> null
        PhoneControlState.ENABLE -> "Enable phone control"
        PhoneControlState.REPAIR -> "Repair phone control"
    }

    fun explanation(snapshot: PhoneControlSnapshot): String = when (snapshot.state) {
        PhoneControlState.REPAIR ->
            "Android lists Cyclone, but its service is not connected. Re-enable Cyclone in Accessibility, then return."
        else -> snapshot.detail
    }
}
