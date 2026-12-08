package com.cyclone.mobile.mind.lab

/** Experiment-only; missing fields preserve the original Lab contract. */
enum class LabArchitecture(val wire: String) {
    CURRENT("current"), UNIFIED("unified"), ADAPTIVE("adaptive");
    companion object {
        fun parse(wire: String?): LabArchitecture = if (wire == null) CURRENT else
            requireNotNull(entries.firstOrNull { it.wire == wire }) { "Unknown Lab architecture." }
    }
}

enum class LabMode(val wire: String) {
    FLASH("flash"), ONEMIND("onemind");
    companion object {
        fun parse(wire: String?): LabMode = if (wire == null) ONEMIND else
            requireNotNull(entries.firstOrNull { it.wire == wire }) { "Unknown Lab mode." }
    }
}
