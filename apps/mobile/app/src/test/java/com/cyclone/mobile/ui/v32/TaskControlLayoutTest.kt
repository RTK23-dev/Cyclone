package com.cyclone.mobile.ui.v32

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class TaskControlLayoutTest {
    @Test fun exactLabelWidthFitsButOnePixelLessStacks() {
        assertTrue(TaskControlLayout.fits(120, 120f))
        assertFalse(TaskControlLayout.fits(120, 119.9f))
    }

    @Test fun largerTypeNaturallyReducesAvailability() {
        assertTrue(TaskControlLayout.fits(106, 130f))
        assertFalse(TaskControlLayout.fits(146, 130f))
        assertFalse(TaskControlLayout.fits(1, -3f))
        assertFalse(TaskControlLayout.fits(10, Float.NaN))
    }

    @Test fun realWorkActionsKeepOrderAndExactTaskCommands() {
        val path = "src/main/java/com/cyclone/mobile/ui/overlay/OverlayGlassStack.kt"
        val source = sequenceOf(File(path), File("apps/mobile/app", path)).first { it.isFile }.readText()
        val block = source.substringAfter("val takeOver = TaskFollowUpAction.TAKE_OVER")
            .substringBefore("// What it did")
        assertTrue(block.contains("FlowRow("))
        val cmds = listOf("Autofill", "Done", "TakeOver")
            .map { block.indexOf("TaskCommands.send(context, task.taskId, TaskCommand.$it)") }
        assertTrue(cmds.all { it >= 0 } && cmds == cmds.sorted())
        assertEquals(3, Regex("wrapLabel = true").findAll(block).count())
    }

    @Test fun onlyHandoverOptsIntoAdaptiveOwnerActionLayout() {
        val path = "src/main/java/com/cyclone/mobile/ui/v32/CycloneOwnerCard.kt"
        val source = sequenceOf(File(path), File("apps/mobile/app", path)).first { it.isFile }.readText()
        assertTrue(source.contains("MomentKind.HANDOVER -> ActionRow(moment.actions, send, adaptive = true)"))
        assertEquals(1, Regex("adaptive = true").findAll(source).count())
        assertTrue(source.contains("TaskCommands.send(context, moment.taskId, command)"))
    }
}
