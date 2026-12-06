package com.cyclone.mobile.mind.local

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.os.Build
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

internal interface LocalTextInference {
    /** Proposes tool calls only. No Android execution, cloud routing, or persistent prompts. */
    suspend fun complete(context: Context, prompt: String, toolsJson: String): String?
}

internal object NeedleRuntime : LocalTextInference {
    private const val DOWNLOAD_JOB_ID = 0x4e454433
    private const val DECISION_TIMEOUT_MS = 850L
    private val worker = Executors.newSingleThreadExecutor { task ->
        Thread(task, "cyclone-needle").apply { isDaemon = true }
    }
    private val inferenceBusy = AtomicBoolean(false)
    private val prepared = AtomicBoolean(false)
    @Volatile private var modelReady = false
    @Volatile private var nativeLoaded = false

    /** Call on first launch; never waits for the transfer or model load on the UI thread. */
    fun prepare(context: Context) {
        if (!Build.SUPPORTED_ABIS.contains("arm64-v8a") || !prepared.compareAndSet(false, true)) return
        val app = context.applicationContext
        worker.execute {
            nativeLoaded = try {
                System.loadLibrary("cyclone_needle")
                true
            } catch (_: LinkageError) {
                false
            }
            if (!nativeLoaded) return@execute
            val store = NeedleModelStore(app)
            val model = store.checkedInstalled()
            if (model != null) {
                initialize(model)
            } else {
                val scheduler = app.getSystemService(JobScheduler::class.java)
                if (scheduler?.getPendingJob(DOWNLOAD_JOB_ID) == null) {
                    val request = JobInfo.Builder(DOWNLOAD_JOB_ID, ComponentName(app, NeedleModelDownloadJob::class.java))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
                        .setRequiresStorageNotLow(true)
                        .setPersisted(true)
                        .setBackoffCriteria(30_000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                        .build()
                    scheduler?.schedule(request)
                }
            }
        }
    }

    /** Called only after byte count and hash have passed, and the private file was promoted atomically. */
    fun modelInstalled(checkedFile: File) {
        worker.execute { initialize(checkedFile) }
    }

    private fun initialize(checkedFile: File) {
        if (nativeLoaded) modelReady =
            runCatching { NeedleNative.warm(checkedFile.absolutePath.encodeToByteArray()) }.getOrDefault(false)
    }

    fun isReady(): Boolean = modelReady

    override suspend fun complete(context: Context, prompt: String, toolsJson: String): String? {
        prepare(context)
        if (!modelReady || prompt.isBlank() || prompt.length > 512 || toolsJson.length > 5_000) return null
        val weights = NeedleModelStore(context.applicationContext).installed.absolutePath.encodeToByteArray()
        return withTimeoutOrNull(DECISION_TIMEOUT_MS) {
            suspendCancellableCoroutine { continuation ->
                if (!continuation.isActive || !inferenceBusy.compareAndSet(false, true)) {
                    continuation.resume(null)
                    return@suspendCancellableCoroutine
                }
                worker.execute {
                    val result = try {
                        if (continuation.isActive) NeedleNative.decide(
                            weights, prompt.encodeToByteArray(), toolsJson.encodeToByteArray(),
                        )?.decodeToString(throwOnInvalidSequence = true) else null
                    } catch (_: Exception) {
                        null
                    } catch (_: LinkageError) {
                        null
                    } finally {
                        inferenceBusy.set(false)
                    }
                    if (continuation.isActive) continuation.resume(result)
                }
            }
        }
    }
}

internal object NeedleNative {
    external fun warm(path: ByteArray): Boolean
    external fun decide(path: ByteArray, request: ByteArray, schema: ByteArray): ByteArray?
}
