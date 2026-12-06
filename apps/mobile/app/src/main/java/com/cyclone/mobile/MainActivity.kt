package com.cyclone.mobile

import android.Manifest
import android.app.KeyguardManager
import android.app.role.RoleManager
import android.os.Build
import android.os.Process
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.Modifier
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.cyclone.mobile.ai.AgentTraceRuntime
import com.cyclone.mobile.ai.OpenRouterModelPresets
import com.cyclone.mobile.ai.TaskResultNotifierV292
import com.cyclone.mobile.applearner.AppLearnerRuntime
import com.cyclone.mobile.applearner.PageAwarenessRuntime
import com.cyclone.mobile.automation.AutomationRuntime
import com.cyclone.mobile.brain.AdaptiveBrainRuntime
import com.cyclone.mobile.brain.BrainChatRuntime
import com.cyclone.mobile.brain.CycloneBrainRuntime
import com.cyclone.mobile.fastpath.InstalledAppInventory
import com.cyclone.mobile.guided.RoutineTeachingRuntime
import com.cyclone.mobile.gateway.GatewayDesktopPairingManager
import com.cyclone.mobile.skills.SkillRuntime
import com.cyclone.mobile.infrastructure.v31.CycloneV31ProductIntegration
import com.cyclone.mobile.infrastructure.v31.CycloneV31Runtime
import com.cyclone.mobile.ui.overlay.OverlayChromeRuntime
import com.cyclone.mobile.ui.overlay.OverlayUserAction
import com.cyclone.mobile.ui.v32.CycloneMobileV32App

class MainActivity : ComponentActivity() {
    private var rescueRedirect = false
    private var assistantVoicePending = false
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (com.cyclone.mobile.runtime.safe.SafeRuntime(this).needsStartupCheck()) {
            rescueRedirect = true
            startActivity(Intent(this, com.cyclone.mobile.runtime.safe.SafeActivity::class.java).putExtra("startup", true))
            finish()
            return
        }
        // Compile the Teal Matrix shaders off the main thread before the first frame needs them.
        com.cyclone.mobile.ui.v32.TealMatrixShaders.warmAsync()
        val needsRescue = com.cyclone.mobile.runtime.workspaces.ProfileSetupRuntime.currentUserId() > 0 &&
            !createDeviceProtectedStorageContext().getSharedPreferences("cyclone_profile_origin", MODE_PRIVATE).contains("source")
        if (needsRescue && !intent.getBooleanExtra("skip_profile_rescue", false)) {
            rescueRedirect = true
            startActivity(Intent(this, com.cyclone.mobile.ui.ProfileRescueActivity::class.java))
            finish()
            return
        }
        initializeCyclone()
        com.cyclone.mobile.mind.local.NeedleRuntime.prepare(applicationContext)
        migrateModelDefault()
        migrateCanonicalLearning()
        TaskResultNotifierV292.ensureChannel(this)
        setContent {
            // Android 15 enforces edge-to-edge for targetSdk 35. Keep Cyclone's interactive shell
            // inside the status-bar safe area so the top controls never compete with Wi-Fi/battery.
            // Profile rescue lives inside the themed shell so it cannot sit unstyled above Scaffold.
            Box(Modifier.fillMaxSize().statusBarsPadding()) {
                CycloneMobileV32App()
            }
        }
        handlePairingIntent(intent)
        handleOverlayVoiceIntent(intent)
        handleAssistantIntent(intent, fromNewIntent = false)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handlePairingIntent(intent)
        handleOverlayVoiceIntent(intent)
        handleAssistantIntent(intent, fromNewIntent = true)
    }

    override fun onResume() {
        super.onResume()
        if (rescueRedirect) return
        initializeCyclone()
        com.cyclone.mobile.mind.local.NeedleRuntime.prepare(applicationContext)
        CycloneV31Runtime.servicesOrNull()?.refreshHealth()
    }
    override fun onStop() {
        super.onStop()
        if (!rescueRedirect) runCatching { com.cyclone.mobile.runtime.safe.SafeSchedule.background(this) }
    }

    /**
     * Keep the proven Cyclone product runtimes as compatibility providers, then install V3.1 as the
     * single supervising policy/capability/memory/recovery layer around them. All calls are
     * idempotent, so Activity resume cannot create duplicate runtimes or phone action engines.
     */
    private fun initializeCyclone() {
        com.cyclone.mobile.runtime.safe.SafeSchedule.install(this)
        AutomationRuntime.initialize(this)
        AppLearnerRuntime.initialize(this)
        SkillRuntime.initialize(this)
        PageAwarenessRuntime.initialize(this)
        AgentTraceRuntime.initialize(this)
        CycloneBrainRuntime.initialize(this)
        AdaptiveBrainRuntime.initialize(this)
        BrainChatRuntime.initialize(this)
        RoutineTeachingRuntime.initialize(this)
        InstalledAppInventory.refresh(this)

        val v31 = CycloneV31Runtime.initialize(this)
        CycloneV31ProductIntegration.install(this, v31)
        CycloneV31ProductIntegration.finalizeStartupWhenReady(v31)
    }

    private fun handlePairingIntent(value: Intent?) {
        val uri = value?.data ?: return
        if (value.action != Intent.ACTION_VIEW || uri.scheme != "cyclone" || uri.host != "pair") return
        val approved = GatewayDesktopPairingManager.approveQrPayload(uri.toString())
        Toast.makeText(
            this,
            if (approved) "PC pairing approved. Return to Cyclone on your PC."
            else "This pairing QR code is invalid or expired. Request a new code on your PC.",
            Toast.LENGTH_LONG,
        ).show()
        value.data = null
    }

    /**
     * Android owns the assistant role and hardware gesture. Cyclone merely handles ACTION_ASSIST
     * when the user has selected it as the system assistant. No raw Power-key interception exists.
     */
    private fun handleAssistantIntent(value: Intent?, fromNewIntent: Boolean) {
        if (value?.action != Intent.ACTION_ASSIST) return
        value.action = Intent.ACTION_MAIN
        val roles = getSystemService(RoleManager::class.java)
        if (roles?.isRoleHeld(RoleManager.ROLE_ASSISTANT) != true) return
        if (getSystemService(KeyguardManager::class.java)?.isDeviceLocked == true) return
        if (!OverlayChromeRuntime.isAttached()) {
            Toast.makeText(this, "Set up Cyclone phone control to use the assistant shortcut.", Toast.LENGTH_SHORT).show()
            return
        }
        // ACTION_ASSIST is exported for Android role discovery. An arbitrary application can forge
        // the action, but it must not be able to turn on the microphone by launching this activity.
        val trustedSystem = if (Build.VERSION.SDK_INT >= 35) runCatching {
            val caller = if (fromNewIntent) currentCaller else initialCaller
            val uid = caller?.uid ?: return@runCatching false
            uid == Process.SYSTEM_UID || packageManager.checkSignatures(Process.SYSTEM_UID, uid) == PackageManager.SIGNATURE_MATCH ||
                // Pixel dispatches through the preinstalled SystemUI package under its own UID.
                (caller.getPackage() == "com.android.systemui" &&
                    packageManager.getApplicationInfo("com.android.systemui", 0).let { info ->
                        info.uid == uid && info.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM != 0
                    })
        }.getOrDefault(false) else false
        android.util.Log.d("CycloneAssistant", if (trustedSystem) "System gesture confirmed" else "Opening typed assistant only")
        if (!trustedSystem || ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            OverlayChromeRuntime.dispatch(OverlayUserAction.ASK_CYCLONE)
            return
        }
        assistantVoicePending = true
        if (hasWindowFocus()) window.decorView.post(::openAssistantVoiceWhenVisible)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) openAssistantVoiceWhenVisible()
    }

    private fun openAssistantVoiceWhenVisible() {
        if (!assistantVoicePending || !hasWindowFocus() || isFinishing) return
        assistantVoicePending = false
        if (getSystemService(KeyguardManager::class.java)?.isDeviceLocked == true) return
        val service = CycloneAccessibilityService.instance ?: return
        android.util.Log.d("CycloneAssistant", "Starting voice while visible")
        com.cyclone.mobile.ui.overlay.DriverOverlay.openFromSystemAssistant(service)
        // Android only allows a new microphone foreground service to start while visible. Keep
        // this activity in front until the existing live-voice path actually holds that service.
        lifecycleScope.launch {
            val held = withTimeoutOrNull(1_800) {
                com.cyclone.mobile.voice.VoiceService.foreground.first { it }
            } == true
            if (held && hasWindowFocus() && !isFinishing) moveTaskToBack(true)
        }
    }

    private fun handleOverlayVoiceIntent(value: Intent?) {
        if (value?.action != ACTION_REQUEST_OVERLAY_VOICE) return
        value.action = Intent.ACTION_MAIN
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            moveTaskToBack(true)
            OverlayChromeRuntime.beginVoiceInput()
        } else {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_OVERLAY_VOICE_PERMISSION)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_OVERLAY_VOICE_PERMISSION) return
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            moveTaskToBack(true)
            OverlayChromeRuntime.beginVoiceInput()
        } else {
            Toast.makeText(this, "Voice requests stay off until microphone access is allowed.", Toast.LENGTH_LONG).show()
        }
    }

    private fun migrateModelDefault() {
        val prefs = getSharedPreferences("cyclone_ai", MODE_PRIVATE)
        if (prefs.getBoolean("model_default_migrated", false)) return
        val selected = prefs.getString("openrouter_model", null)
        if (selected.isNullOrBlank()) prefs.edit().putString("openrouter_model", OpenRouterModelPresets.DEFAULT.id).apply()
        prefs.edit().putBoolean("model_default_migrated", true).apply()
    }

    /** Keep one canonical post-mission consolidator and disable the old optional duplicate worker. */
    private fun migrateCanonicalLearning() {
        val prefs = getSharedPreferences("cyclone_ai", MODE_PRIVATE)
        if (prefs.getBoolean("v292_learning_migrated", false)) return
        prefs.edit()
            .putBoolean("cloud_brain_refinement", false)
            .putBoolean("v292_learning_migrated", true)
            .apply()
    }

    companion object {
        const val ACTION_REQUEST_OVERLAY_VOICE = "com.cyclone.mobile.action.REQUEST_OVERLAY_VOICE"
        private const val REQUEST_OVERLAY_VOICE_PERMISSION = 385
    }
}
