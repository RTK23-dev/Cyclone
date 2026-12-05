package com.cyclone.mobile.ai

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class V4TraceOutcomeCopyTest {
    @Test fun missingOrUnrecognizedOutcomeNeverClaimsFailure() {
        assertEquals(V4TraceOutcomeKind.UNAVAILABLE, V4TraceOutcomeCopy.kind(null))
        assertEquals("Result unavailable", V4TraceOutcomeCopy.title(null))
        assertEquals("Status unavailable", V4TraceOutcomeCopy.title("UNRECOGNIZED"))
    }

    @Test fun cancellationAndFailureStayDistinct() {
        assertEquals("Task cancelled", V4TraceOutcomeCopy.title("CANCELLED"))
        assertEquals("Task stopped", V4TraceOutcomeCopy.title("STOPPED"))
        assertEquals("Task failed", V4TraceOutcomeCopy.title("FAILED"))
        assertEquals("Waiting for you", V4TraceOutcomeCopy.title("HUMAN_OR_GATE"))
        assertEquals("Task completed", V4TraceOutcomeCopy.title("COMPLETED"))
    }

    @Test fun exactLookupAndProtectedWorkspaceRulesRemainInPlace() {
        val result = source("ai/TaskResultActivityV292.kt")
        assertTrue(result.contains("AgentTraceRuntime.store.session(sessionId)"))
        assertTrue(result.contains("AgentTraceRuntime.store.events(session.id)"))
        assertTrue(result.contains("onDownload(AgentRunDiagnosticV39.suggestedFilename(session))"))
        val progress = source("runtime/background/WorkspaceProgressActivity.kt")
        assertTrue(progress.contains("WindowManager.LayoutParams.FLAG_SECURE"))
        assertTrue(progress.contains("WorkspaceTasks.matches(it, intent.getStringExtra(\"task\"), intent.getStringExtra(\"session\"))"))
        assertTrue(progress.contains("EndedCard(stopped = task?.phase == TaskPhase.STOPPED)"))
        assertTrue(progress.contains("\"Task stopped\" else \"Task unavailable\""))
    }

    private fun source(path: String): String {
        val p = "src/main/java/com/cyclone/mobile/$path"
        return sequenceOf(File(p), File("apps/mobile/app", p)).first { it.isFile }.readText()
    }
}
