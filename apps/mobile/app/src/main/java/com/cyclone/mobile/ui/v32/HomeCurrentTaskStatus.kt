package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.owner.MomentKind
import com.cyclone.mobile.runtime.background.TaskPhase
import com.cyclone.mobile.runtime.background.WorkspaceTaskUi

/** Home presentation only; never grants control or changes a task action. */
internal data class HomeCurrentTaskStatus(
    val chipLabel: String? = null,
    val revealControls: Boolean = false,
) {
    companion object {
        fun from(task: WorkspaceTaskUi, moment: MomentKind?): HomeCurrentTaskStatus {
            val phase = task.phase
            if (phase == TaskPhase.STOPPED || phase == TaskPhase.DONE || phase == TaskPhase.FAILED)
                return HomeCurrentTaskStatus()

            val reason = task.interruption?.reason
            val ordinaryPause = phase == TaskPhase.PAUSED && (reason == null || reason == "PAUSED") &&
                task.confirmation == null && (moment == null || moment == MomentKind.HANDOVER)
            val reveal = moment != null || task.confirmation != null ||
                phase == TaskPhase.PAUSED || phase == TaskPhase.REVIEW || phase == TaskPhase.HUMAN ||
                (reason != null && reason != "PAUSED")
            val label = when {
                ordinaryPause -> "Paused"
                // An owner card already presents the actual request. Do not say it again.
                moment != null -> null
                task.confirmation != null -> "Review needed"
                else -> null
            }
            return HomeCurrentTaskStatus(chipLabel = label, revealControls = reveal)
        }
    }
}
