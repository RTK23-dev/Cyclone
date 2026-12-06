package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.owner.MomentKind
import com.cyclone.mobile.runtime.background.TaskHarnessState
import com.cyclone.mobile.runtime.background.TaskPhase
import com.cyclone.mobile.runtime.background.WorkspaceTaskUi
import org.junit.Assert.*
import org.junit.Test

class HomeCurrentTaskStatusTest {
    private val working = WorkspaceTaskUi(taskId = "fixture", app = "Notes",
        packageName = "example.notes", goal = "Read the sample note", phase = TaskPhase.WORKING)

    @Test fun noExtraWorkingCopyOrForcedDisclosure() {
        assertEquals(HomeCurrentTaskStatus(), HomeCurrentTaskStatus.from(working, null))
    }

    @Test fun matchingRequestRevealsExistingControlsWithoutDuplicateCopy() {
        for (kind in listOf(MomentKind.APPROVAL, MomentKind.QUESTION, MomentKind.VALUES, MomentKind.SECRET))
            assertEquals(HomeCurrentTaskStatus(revealControls = true), HomeCurrentTaskStatus.from(working, kind))
    }

    @Test fun normalizedPauseUsesOneAccurateChipEvenForOptionalHandover() {
        val paused = TaskHarnessState.normalize(working, working.copy(phase = TaskPhase.PAUSED))
        assertEquals("PAUSED", paused.interruption?.reason)
        assertEquals(HomeCurrentTaskStatus("Paused", true), HomeCurrentTaskStatus.from(paused, MomentKind.HANDOVER))
        assertEquals(HomeCurrentTaskStatus(revealControls = true), HomeCurrentTaskStatus.from(paused, MomentKind.APPROVAL))
    }

    @Test fun reviewAndHandoffKeepExistingCardCopy() {
        for (phase in listOf(TaskPhase.REVIEW, TaskPhase.HUMAN)) {
            val task = TaskHarnessState.normalize(working, working.copy(phase = phase))
            assertEquals(HomeCurrentTaskStatus(revealControls = true), HomeCurrentTaskStatus.from(task, null))
        }
    }

    @Test fun terminalDoesNotExposeAStaleOwnerRequest() {
        for (phase in listOf(TaskPhase.STOPPED, TaskPhase.DONE, TaskPhase.FAILED))
            assertEquals(HomeCurrentTaskStatus(), HomeCurrentTaskStatus.from(working.copy(phase = phase), MomentKind.APPROVAL))
    }
}
