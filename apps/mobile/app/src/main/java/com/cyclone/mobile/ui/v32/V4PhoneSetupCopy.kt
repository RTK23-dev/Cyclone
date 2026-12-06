package com.cyclone.mobile.ui.v32

import com.cyclone.mobile.permissions.PhoneControlSnapshot

/** Presentation only. Permission and service evidence remain separate in the source snapshot. */
internal object V4PhoneSetupCopy {
    fun message(trip: V3SetupTrip, snapshot: PhoneControlSnapshot): String? {
        // The Ready title already tells the owner the result.
        if (snapshot.ready) return null
        return when (trip) {
            V3SetupTrip.COULD_NOT_OPEN ->
                "Couldn’t open Android Accessibility. Open it from your phone’s Settings."
            V3SetupTrip.RETURNED -> if (snapshot.needsRepair) {
                "Cyclone is on in Android Accessibility but hasn’t connected. Turn it off and back on, then return."
            } else {
                "Phone control is still off. Turn on Cyclone in Android Accessibility, then return."
            }
            else -> HomePhoneControlCopy.explanation(snapshot)
        }
    }
}
