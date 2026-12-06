package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.ui.CycloneIcons
import com.kyant.capsule.ContinuousRoundedRectangle
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cyclone.mobile.setup.SetupCard
import com.cyclone.mobile.setup.SetupCopy
import com.cyclone.mobile.setup.SetupFlow
import com.cyclone.mobile.setup.SetupState
import com.cyclone.mobile.setup.SetupStore
import com.cyclone.mobile.ui.overlay.GlassCapsuleButton
import com.cyclone.mobile.ui.overlay.GlassDim
import com.cyclone.mobile.ui.overlay.GlassInk
import com.cyclone.mobile.ui.overlay.GlassMuted
import com.cyclone.mobile.ui.overlay.GlassTeal
import com.cyclone.mobile.ui.overlay.OverlayStackGeometry
import com.cyclone.mobile.ui.overlay.glass.FollowPhoneLight
import com.cyclone.mobile.ui.overlay.glass.GlassRoundButton
import com.cyclone.mobile.ui.overlay.glass.TiltGlassTheme
import com.cyclone.mobile.ui.overlay.glass.tiltGlass
import com.cyclone.mobile.ui.overlay.glass.veilPill

/**
 * Plan 30: the setup cards, on Tilt Glass (docs/design/CYCLONE_TILT_GLASS.md). With [only] null it walks every card
 * that is still off; with a card it shows just that one (the ⓘ in Settings). Settings that are already on are skipped.
 * [refreshTick] changes when the owner comes back from Android's settings, so the card re-checks and moves on.
 */
@Composable
internal fun SetupCardSheet(context: Context, refreshTick: Int, only: SetupCard?, onClose: () -> Unit) {
    val cards = remember { SetupState.cards(context) }
    val done = remember(refreshTick) { SetupState.done(context) }
    var passed by remember { mutableStateOf(emptySet<SetupCard>()) }
    var phoneTrip by rememberSaveable { mutableStateOf(V3SetupTrip.NONE.name) }
    val lifecycle = (context as? LifecycleOwner)?.lifecycle
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            val trip = V3SetupTrip.valueOf(phoneTrip)
            phoneTrip = when (event) {
                Lifecycle.Event.ON_PAUSE -> V3PhoneSetup.afterPause(trip).name
                Lifecycle.Event.ON_RESUME -> V3PhoneSetup.afterResume(trip).name
                else -> phoneTrip
            }
        }
        lifecycle?.addObserver(observer)
        onDispose { lifecycle?.removeObserver(observer) }
    }


    fun close() {
        SetupStore.markSeen(context, if (only != null) listOf(only) else cards)
        onClose()
    }
    BackHandler { close() }
    FollowPhoneLight()

    val heldPhoneCard = if (V3SetupTrip.valueOf(phoneTrip) in setOf(V3SetupTrip.OPENED, V3SetupTrip.LEFT_APP, V3SetupTrip.RETURNED)) SetupCard.PHONE_CONTROL else null
    val current = only ?: heldPhoneCard ?: SetupFlow.next(cards, done, passed)
    val left = SetupFlow.left(cards, done, passed)

    // A quiet veil over the app; tapping it does nothing, so a stray touch never skips a card.
    Box(
        Modifier.fillMaxSize()
            .background(Color(0xFF04181D).copy(alpha = 0.62f))
            .clickable(remember { MutableInteractionSource() }, indication = null) {},
        contentAlignment = Alignment.BottomCenter,
    ) {
        val radius = OverlayStackGeometry.CARD_RADIUS_DP.dp
        val inset = 14.dp
        Box(
            Modifier.navigationBarsPadding().padding(16.dp).widthIn(max = 520.dp).fillMaxWidth()
                .tiltGlass(radius).clip(ContinuousRoundedRectangle(radius)),
        ) {
            TiltGlassTheme {
                Box(Modifier.fillMaxWidth().padding(inset).background(Color(0x4D04181D), ContinuousRoundedRectangle(cycloneInsetRadius(radius, inset))).padding(inset)) {
                    AnimatedContent(
                        targetState = current,
                        transitionSpec = { fadeIn(tween(220)) togetherWith fadeOut(tween(140)) },
                        label = "setup-card",
                    ) { card ->
                        if (card == null) {
                            SetupCardBody(
                                meta = "SET UP CYCLONE",
                                icon = CycloneIcons.CheckCircle,
                                title = SetupCopy.FINISHED_TITLE,
                                why = SetupCopy.finished(SetupFlow.stillOff(cards, done)),
                                on = false,
                                primary = SetupCopy.DONE,
                                onPrimary = { close() },
                                secondary = null,
                                onSecondary = {},
                                onClose = { close() },
                            )
                        } else {
                            val phoneControl = if (card == SetupCard.PHONE_CONTROL) {
                                com.cyclone.mobile.permissions.CyclonePermissionSetup.phoneControlSnapshot(context)
                            } else null
                            val on = phoneControl?.ready ?: (card in done)
                            SetupCardBody(
                                meta = if (only != null) "CYCLONE SETUP" else SetupCopy.meta(left),
                                icon = card.icon,
                                title = if (phoneControl?.ready == true) "Phone control is ready" else card.title,
                                why = phoneControl?.let(HomePhoneControlCopy::explanation) ?: card.why,
                                focusedMessage = phoneControl?.let { V4PhoneSetupCopy.message(V3SetupTrip.valueOf(phoneTrip), it) },
                                focusedPhone = phoneControl != null,
                                on = on,
                                primary = when {
                                    phoneControl?.ready == true -> if (only != null) SetupCopy.DONE else "Continue setup"
                                    phoneControl != null -> "Open Android Accessibility"
                                    card == SetupCard.ASSISTANT_SHORTCUT && !on -> "Choose Cyclone"
                                    on -> SetupCopy.MANAGE
                                    else -> SetupCopy.SETUP
                                },
                                onPrimary = {
                                    if (phoneControl?.ready == true) {
                                        if (only != null) close() else {
                                            passed = passed + card
                                            phoneTrip = V3SetupTrip.NONE.name
                                        }
                                    } else if (phoneControl != null) phoneTrip = V3PhoneSetup.afterOpen(SetupState.open(context, card)).name
                                    else SetupState.open(context, card)
                                },
                                secondary = if (phoneControl?.ready == true) null
                                    else if (phoneControl != null) "Not now" else SetupCopy.SKIP,
                                onSecondary = {
                                    if (only != null) close() else {
                                        SetupStore.markSeen(context, listOf(card))
                                        passed = passed + card
                                        if (phoneControl != null) phoneTrip = V3SetupTrip.NONE.name
                                    }
                                },
                                onClose = { close() },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SetupCardBody(
    meta: String,
    icon: ImageVector,
    title: String,
    why: String,
    focusedMessage: String? = null,
    focusedPhone: Boolean = false,
    on: Boolean,
    primary: String,
    onPrimary: () -> Unit,
    secondary: String?,
    onSecondary: () -> Unit,
    onClose: () -> Unit,
) {
    if (focusedPhone) {
        FocusedPhoneSetup(title, focusedMessage, primary, onPrimary, secondary, onSecondary, onClose)
        return
    }
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                meta, Modifier.weight(1f), color = GlassDim, fontSize = 12.sp, fontFamily = FontFamily.Monospace,
                letterSpacing = 0.3.sp, maxLines = 1,
            )
            GlassRoundButton(SetupCopy.CLOSE, onClose, size = 40.dp) {
                Icon(CycloneIcons.Close, null, Modifier.size(20.dp), tint = GlassInk)
            }
        }
        Spacer(Modifier.height(6.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            // Not pressable, so no lit rim (principle 6): a soft disc only.
            Box(Modifier.size(46.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.07f)), contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(24.dp), tint = GlassInk)
            }
            if (on) {
                Text(
                    SetupCopy.ON, Modifier.veilPill().padding(horizontal = 12.dp, vertical = 5.dp),
                    color = GlassTeal, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold,
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        Text(title, color = GlassInk, fontSize = 23.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text(why, color = GlassMuted, fontSize = 15.sp, lineHeight = 21.sp)
        Spacer(Modifier.height(18.dp))
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlassCapsuleButton(primary, primary = true, onClick = onPrimary, modifier = Modifier.weight(1f))
            if (secondary != null) GlassCapsuleButton(secondary, primary = false, onClick = onSecondary)
        }
    }
}

/** Phone setup is one status and one next step. Only the body can scroll at extremely large text. */
@Composable
private fun FocusedPhoneSetup(
    title: String, message: String?, primary: String, onPrimary: () -> Unit,
    secondary: String?, onSecondary: () -> Unit, onClose: () -> Unit,
) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                title, Modifier.weight(1f).semantics { heading(); liveRegion = LiveRegionMode.Polite },
                color = GlassInk, fontSize = 23.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold,
            )
            GlassRoundButton(SetupCopy.CLOSE, onClose, size = 40.dp) {
                Icon(CycloneIcons.Close, null, Modifier.size(20.dp), tint = GlassInk)
            }
        }
        if (message != null) {
            Column(
                Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState()),
            ) {
                Text(
                    message, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = GlassMuted,
                    fontSize = 15.sp, lineHeight = 21.sp,
                )
            }
        }
        Button(
            onClick = onPrimary, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = GlassTeal, contentColor = Color(0xFF052528)),
        ) {
            Text(primary, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center)
        }
        if (secondary != null) GlassCapsuleButton(secondary, primary = false, onClick = onSecondary,
            modifier = Modifier.align(Alignment.CenterHorizontally).heightIn(min = 44.dp))
    }
}

private val SetupCard.icon: ImageVector get() = when (this) {
    SetupCard.PHONE_CONTROL -> CycloneIcons.Smartphone
    SetupCard.OVER_APPS -> CycloneIcons.Layers
    SetupCard.RESULTS -> CycloneIcons.Notifications
    SetupCard.READ_NOTIFICATIONS -> CycloneIcons.Sms
    SetupCard.KEEP_RUNNING -> CycloneIcons.BatteryChargingFull
    SetupCard.BACKGROUND -> CycloneIcons.CloudQueue
    SetupCard.CALENDAR -> CycloneIcons.CalendarMonth
    SetupCard.CONTACTS -> CycloneIcons.Contacts
    SetupCard.VOICE -> CycloneIcons.Mic
    SetupCard.ASSISTANT_SHORTCUT -> CycloneIcons.Mic
    SetupCard.DRIVER -> CycloneIcons.DirectionsCar
}
