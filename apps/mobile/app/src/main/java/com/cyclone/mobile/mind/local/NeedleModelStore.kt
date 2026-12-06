package com.cyclone.mobile.mind.local

import android.app.job.JobParameters
import android.app.job.JobService
import android.content.Context
import android.system.Os
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

private const val WEIGHTS_REVISION = "c95d25b4efa1e9601e785d92438e4ade0dbddbf8"
private const val WEIGHTS_SHA256 = "c9d915eca282ed42d1a09b143b592adb4cc6744ffe2d294adf5cfc5548170c38"
private const val WEIGHTS_BYTES = 35_335_380L
private const val WEIGHTS_URL =
    "https://huggingface.co/Cactus-Compute/needle3/resolve/$WEIGHTS_REVISION/needle3.cact"

internal class NeedleModelStore(context: Context) {
    private val directory = File(context.noBackupFilesDir, "instant-model")
    val installed = File(directory, "needle3-$WEIGHTS_REVISION.cact")
    private val partial = File(directory, "needle3-$WEIGHTS_REVISION.part")
    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(5, TimeUnit.MINUTES)
        .build()

    fun checkedInstalled(): File? = installed.takeIf {
        it.isFile && it.length() == WEIGHTS_BYTES && runCatching { hashMatches(it) }.getOrDefault(false)
    }

    enum class Outcome { READY, RETRY, REJECTED }

    fun download(stop: AtomicBoolean): Outcome {
        if (stop.get()) return Outcome.RETRY
        if (checkedInstalled() != null) return Outcome.READY
        if (!directory.exists() && !directory.mkdirs()) return Outcome.RETRY
        var offset = partial.length()
        if (offset >= WEIGHTS_BYTES) {
            if (offset == WEIGHTS_BYTES && hashMatches(partial)) return promote()
            partial.delete()
            offset = 0L
        }
        if (directory.usableSpace < WEIGHTS_BYTES - offset + 8L * 1024 * 1024) return Outcome.RETRY
        return try {
            response(offset).use { response ->
                when {
                    response.code == 200 -> offset = 0L
                    response.code == 206 && offset > 0 &&
                        response.header("Content-Range") == "bytes $offset-${WEIGHTS_BYTES - 1}/$WEIGHTS_BYTES" -> Unit
                    response.code == 416 && offset > 0 -> { partial.delete(); return Outcome.RETRY }
                    response.code == 408 || response.code == 429 || response.code >= 500 -> return Outcome.RETRY
                    else -> return Outcome.REJECTED
                }
                val body = response.body ?: return Outcome.RETRY
                val reportedLength = body.contentLength()
                if (reportedLength != -1L && reportedLength != WEIGHTS_BYTES - offset) {
                    partial.delete()
                    return Outcome.REJECTED
                }
                FileOutputStream(partial, offset > 0).use { output ->
                    body.byteStream().use { input ->
                        val buffer = ByteArray(64 * 1024)
                        var received = offset
                        while (!stop.get()) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            received += count
                            if (received > WEIGHTS_BYTES) {
                                partial.delete()
                                return Outcome.REJECTED
                            }
                            output.write(buffer, 0, count)
                        }
                        output.fd.sync()
                    }
                }
            }
            if (stop.get() || partial.length() < WEIGHTS_BYTES) Outcome.RETRY
            else if (!hashMatches(partial)) { partial.delete(); Outcome.REJECTED }
            else promote()
        } catch (_: IOException) {
            Outcome.RETRY
        } catch (_: SecurityException) {
            Outcome.REJECTED
        }
    }

    private fun promote(): Outcome = try {
        Os.rename(partial.absolutePath, installed.absolutePath)
        Outcome.READY
    } catch (_: android.system.ErrnoException) {
        Outcome.RETRY
    }

    private fun hashMatches(model: File): Boolean {
        val hash = MessageDigest.getInstance("SHA-256")
        model.inputStream().buffered(64 * 1024).use { input ->
            val bytes = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(bytes)
                if (n < 0) break
                hash.update(bytes, 0, n)
            }
        }
        val digest = hash.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
        return digest == WEIGHTS_SHA256
    }

    private fun response(offset: Long): Response {
        var url = WEIGHTS_URL.toHttpUrl()
        repeat(5) {
            if (!trusted(url)) throw SecurityException("Unexpected model host")
            val request = Request.Builder().url(url).header("Accept-Encoding", "identity").apply {
                if (offset > 0) header("Range", "bytes=$offset-")
            }.build()
            val response = client.newCall(request).execute()
            if (response.code !in listOf(301, 302, 303, 307, 308)) return response
            val next = response.use { r -> r.header("Location")?.let(url::resolve) }
            url = next ?: throw IOException("Model redirect without a location")
        }
        throw IOException("Too many model redirects")
    }

    private fun trusted(url: HttpUrl): Boolean =
        url.isHttps && url.port == 443 && url.username.isEmpty() && url.password.isEmpty() &&
            (url.host == "huggingface.co" || url.host.endsWith(".hf.co") || url.host.endsWith(".huggingface.co"))
}

/** Android handles network changes and retry backoff. Only a pinned model asset is ever requested. */
internal class NeedleModelDownloadJob : JobService() {
    private data class Work(val job: JobParameters, val stop: AtomicBoolean = AtomicBoolean(false))
    private var active: Work? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val work = Work(params)
        active = work
        downloader.execute {
            val store = NeedleModelStore(applicationContext)
            val result = try {
                store.download(work.stop)
            } catch (_: IOException) {
                NeedleModelStore.Outcome.RETRY
            }
            if (!work.stop.get() && result == NeedleModelStore.Outcome.READY) {
                NeedleRuntime.prepare(applicationContext)
                NeedleRuntime.modelInstalled(store.installed)
            }
            mainExecutor.execute {
                if (active === work) {
                    active = null
                    jobFinished(work.job, result == NeedleModelStore.Outcome.RETRY)
                }
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        active?.stop?.set(true)
        active = null
        return true
    }

    private companion object {
        val downloader = Executors.newSingleThreadExecutor { task ->
            Thread(task, "cyclone-model-download").apply { isDaemon = true }
        }
    }
}
