package com.cyclone.mobile.mind.lab

import android.content.Context
import android.content.pm.PackageManager
import android.os.SystemClock
import com.cyclone.mobile.ai.OpenRouterCatalogStore
import java.io.File
import java.security.MessageDigest

/** Only a local owner gesture starts an in-memory lease; every gateway run rechecks the exact offline fixture. */
object PhysicalFixtureLab {
    const val PACKAGE = "com.cyclone.benchfixture"
    const val CERT_SHA256 = "85cacae4a051da966e066b2bd479a0341ed78fe410dc980d72d57a73ba7a8d3e"
    const val APK_SHA256 = "f870d0cdc80f66b18d40de19e85a9effce5bf0c6c4224f5a5e33e4577c105614"
    const val MAX_RUNS = 66
    private const val WINDOW_MS = 2L * 60L * 60L * 1_000L
    private data class Lease(val until: Long, val model: String, val remaining: Int)
    private var lease: Lease? = null
    private val seen = mutableSetOf<String>()

    @Synchronized fun begin(context: Context): Boolean {
        val model = OpenRouterCatalogStore.activeId(context)
        val launch = context.packageManager.getLaunchIntentForPackage(PACKAGE) ?: return false
        if (model.isBlank() || !exactFixture(context)) return false
        return runCatching {
            context.startActivity(launch)
            seen.clear()
            lease = Lease(SystemClock.elapsedRealtime() + WINDOW_MS, model, MAX_RUNS)
            true
        }.getOrDefault(false)
    }

    @Synchronized fun revoke() { lease = null; seen.clear() }

    @Synchronized internal fun currentWindow(): Boolean = lease?.let { it.until > SystemClock.elapsedRealtime() } == true

    @Synchronized fun active(): Boolean = lease?.let { it.until > SystemClock.elapsedRealtime() && it.remaining > 0 } == true

    @Synchronized internal fun accept(context: Context, runId: String, variant: MindLabVariant): MindLabVariant? {
        val grant = lease ?: return null
        if (!active() || !variant.fixtureOnly || !exactFixture(context)) return null
        val selected = OpenRouterCatalogStore.activeId(context)
        if (selected != grant.model || (variant.modelId != null && variant.modelId != grant.model)) return null
        if (com.cyclone.mobile.DeviceState.currentPackage != PACKAGE) return null
        if (!seen.add(runId)) return null
        lease = grant.copy(remaining = grant.remaining - 1)
        return variant.copy(modelId = grant.model, freshMemory = true, useMap = false, skills = false, marks = false,
            effort = null, promptAddendum = "", plane = null, context = null, workingMinutes = variant.workingMinutes?.coerceAtMost(5) ?: 5)
    }

    private fun exactFixture(context: Context): Boolean = runCatching {
        val pm = context.packageManager
        val info = pm.getPackageInfo(PACKAGE, PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()))
        val certs = info.signingInfo?.apkContentsSigners ?: return false
        val app = info.applicationInfo ?: return false
        if (!app.splitSourceDirs.isNullOrEmpty() || certs.size != 1) return false
        sha(certs.single().toByteArray()) == CERT_SHA256 && sha(File(app.sourceDir).readBytes()) == APK_SHA256
    }.getOrDefault(false)

    private fun sha(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
