package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot

/** Presentation alone: never grants a permission, infers consent, or treats a launch as a result. */
internal enum class V3SetupTrip { NONE, OPENED, LEFT_APP, RETURNED, COULD_NOT_OPEN }

internal object V3PhoneSetup {
    fun afterOpen(opened: Boolean) = if (opened) V3SetupTrip.OPENED else V3SetupTrip.COULD_NOT_OPEN
    fun afterPause(trip: V3SetupTrip) = if (trip == V3SetupTrip.OPENED) V3SetupTrip.LEFT_APP else trip
    fun afterResume(trip: V3SetupTrip) = if (trip == V3SetupTrip.LEFT_APP) V3SetupTrip.RETURNED else trip

    fun feedback(trip: V3SetupTrip, snapshot: PhoneControlSnapshot): String? = when (trip) {
        V3SetupTrip.COULD_NOT_OPEN -> "Couldn’t open Android Accessibility. You can open it in your phone’s Settings."
        V3SetupTrip.RETURNED -> when {
            snapshot.ready -> "Cyclone checked Accessibility and can now use phone controls."
            snapshot.needsRepair -> "Accessibility is on, but Cyclone hasn’t connected yet. You can retry or come back later."
            else -> "Phone control is still off. You can retry or come back later."
        }
        else -> null
    }
}
