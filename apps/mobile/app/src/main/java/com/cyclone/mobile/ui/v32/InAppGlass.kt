package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.v32.ask.AskGlass
import com.cyclone.mobile.ui.v32.ask.askGlass
import com.cyclone.mobile.ui.v32.ask.GlassTier

import com.cyclone.mobile.ui.CycloneIcons
import com.kyant.capsule.ContinuousRoundedRectangle
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cyclone.mobile.runtime.background.TaskPresentationProjector
import com.cyclone.mobile.runtime.background.WorkspaceTaskUi
import com.cyclone.mobile.task.TaskCommand
import com.cyclone.mobile.task.TaskCommands
import com.cyclone.mobile.task.TaskEngines
import com.cyclone.mobile.ui.overlay.OverlayChromeSnapshot
import com.cyclone.mobile.ui.overlay.WhisperCapsule
import com.cyclone.mobile.ui.overlay.OverlayGlassCopy
import com.cyclone.mobile.ui.overlay.OverlayOwnerCard
import com.cyclone.mobile.ui.overlay.OverlayStackGeometry
import com.cyclone.mobile.ui.overlay.OverlayWorkCard
import com.cyclone.mobile.ui.overlay.PlaneRow
import com.cyclone.mobile.ui.overlay.WorkIsland
import com.cyclone.mobile.ui.overlay.glass.TiltGlassTheme
import com.cyclone.mobile.ui.overlay.glass.LocalGlassPalette
import com.cyclone.mobile.ui.overlay.glass.tiltGlass

/**
 * Plan 27 inside the app: the same glass stack as the overlay. The plane pill sits above the task, the card folds into
 * an island (its collapse button) and opens again with a tap, and a moment that needs the owner takes the card's
 * place. Every button goes through Task Kit.
 */
@Composable
internal fun InAppTaskStack(
    task: WorkspaceTaskUi,
    homePresentation: Boolean = false,
) {
    val context = LocalContext.current
    val moment = com.cyclone.mobile.owner.rememberOwnerMoment()?.takeIf { it.taskId == task.taskId }
    val homeStatus = if (homePresentation) HomeCurrentTaskStatus.from(task, moment?.kind) else null
    // An attention phase must reopen progress on Home even if the previous working card was folded.
    val needsControls = homeStatus?.revealControls == true
    var folded by rememberSaveable(task.taskId, needsControls) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        if (task.taskId.startsWith(TaskEngines.MIND_TASK_PREFIX)) {
            PlaneRow(task.taskId)
            Spacer(Modifier.height(OverlayStackGeometry.PILL_GAP_DP.dp))
        }
        AnimatedContent(
            targetState = when {
                moment != null -> 0
                folded -> 2
                else -> 1
            },
            transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(140)) },
            label = "In-app task glass",
        ) { shape ->
            when (shape) {
                0 -> moment?.let { OverlayOwnerCard(it, statusLabel = homeStatus?.chipLabel) }
                2 -> {
                    val snapshot = TaskPresentationProjector.project(task)
                    WorkIsland(
                        appPackage = com.cyclone.mobile.ui.overlay.WorkingApp.forTask(task.taskId, task.packageName),
                        lines = OverlayGlassCopy.island(snapshot.currentMilestone, snapshot.title, snapshot.completedCount, snapshot.totalCount),
                        fraction = snapshot.progressFraction,
                        working = task.working,
                        paused = false,
                        taskKey = task.taskId,
                        onOpen = { folded = false },
                        onPause = { TaskCommands.send(context, task.taskId, TaskCommand.Pause) },
                        onStop = { TaskCommands.send(context, task.taskId, TaskCommand.Stop) },
                    )
                }
                else -> {
                    val live by com.cyclone.mobile.mind.mission.MindMissions.live.collectAsState()
                    val diversion = live?.takeIf { task.taskId == "mission-${it.id}" }
                        ?.let(com.cyclone.mobile.ui.overlay.PlanDiversion::of)
                    OverlayWorkCard(task, diversion, statusLabel = homeStatus?.chipLabel) { folded = true }
                }
            }
        }
    }
}

/** Home uses its original layout. A necessary status replaces an existing chip, never a new row. */
@Composable
internal fun HomeCurrentTaskCard(task: WorkspaceTaskUi) {
    com.cyclone.mobile.ui.overlay.glass.FollowPhoneLight()
    InAppTaskStack(task, homePresentation = true)
}

/** The grabber colour of a glass sheet: the working card's grabber. */
internal val GlassMutedHandle = com.cyclone.mobile.ui.v32.ask.AskGlass.Hairline

/**
 * A bottom sheet on the working card's glass (the in-app + drawer and its model page): the card's glass and radius,
 * [handle] on top, then one inner veil the content sits on, in the glass palette.
 */
@Composable
internal fun InAppGlassSheet(
    modifier: Modifier = Modifier,
    handle: @Composable () -> Unit,
    content: @Composable () -> Unit,
) {
    val radius = OverlayStackGeometry.CARD_RADIUS_DP.dp
    val inset = 14.dp
    val palette = com.cyclone.mobile.ui.overlay.glass.GlassPalette.ASK_COBALT
    Box(modifier.fillMaxWidth().askGlass(radius, GlassTier.CHROME, smoke = AskGlass.SHEET_SMOKE)
        .clip(ContinuousRoundedRectangle(radius))) {
        TiltGlassTheme(palette = palette) {
            Column(Modifier.fillMaxWidth().padding(start = inset, end = inset, bottom = inset)) {
                handle()
                Box(Modifier.fillMaxWidth().background(AskGlass.Veil, ContinuousRoundedRectangle(cycloneInsetRadius(radius, inset))).padding(12.dp)) {
                    content()
                }
            }
        }
    }
}

/** Classic work has no task record; reuse the compact controls instead of a placeholder working card. */
@Composable
internal fun InAppForegroundIndicator(snapshot: OverlayChromeSnapshot) {
    val appPackage by com.cyclone.mobile.ui.overlay.WorkingApp.foreground.collectAsState()
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        WhisperCapsule(
            appPackage = appPackage,
            ending = null,
            taskKey = snapshot.sessionId,
            paused = snapshot.userPaused,
            notice = snapshot.statusMessage?.takeIf {
                com.cyclone.mobile.ui.overlay.RunPresentation.isInstant(snapshot.sessionId) && !snapshot.whisper
            },
            onPause = {
                com.cyclone.mobile.ui.overlay.OverlayChromeRuntime.dispatch(com.cyclone.mobile.ui.overlay.OverlayUserAction.TAKE_CONTROL)
            },
            onStop = {
                com.cyclone.mobile.ui.overlay.OverlayChromeRuntime.dispatch(com.cyclone.mobile.ui.overlay.OverlayUserAction.STOP_TASK)
            },
        )
    }
}
