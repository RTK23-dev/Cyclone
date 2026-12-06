package com.cyclone.mobile.mind.modes

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import com.cyclone.mobile.mind.mission.MindMissions
import com.cyclone.mobile.ui.overlay.OverlayChromeRuntime
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/** Settings → Speed (plan 42), stored on this phone only. */
data class ModeSettings(
    // Auto is the default (alpha 89); this matches Speed.of(null), which a fresh install reads.
    val speed: Speed = Speed.AUTO,
    /** Live voice: seconds the mic stays open after a quick action, for a follow-up or the rest of a sentence. */
    val keepListeningSeconds: Int = 8,
    /** Live voice: a quick action that worked is confirmed with a sound and a buzz, not words. */
    val silentSuccess: Boolean = true,
    /** Alpha 89: the phone model (taught by JEV) acts on what it has earned, only learns, or is off. */
    val phoneModel: com.cyclone.mobile.mind.decide.PhoneModelUse = com.cyclone.mobile.mind.decide.PhoneModelUse.EARNED,
    /** Plan 58: who decides (Settings → Speed → Advanced). JEV until the Lab's numbers say Luna is at least as good. */
    val provider: com.cyclone.mobile.mind.decide.DecisionProvider = com.cyclone.mobile.mind.decide.Decisions.DEFAULT,
    /** Plan 58: the other provider answers the same questions beside it, never acting, so the two can be compared. */
    val watch: Boolean = true,
    /** Plan 58: the Triage board. Shadow (asked beside, never acting) until its gate passes. */
    val triage: StageSwitch = StageSwitch.SHADOW,
    /** Plan 58: ask OpenRouter for zero-data-retention providers only (slower, fewer providers). */
    val strictPrivacy: Boolean = false,
    /** Plan 63: how undecided Auto requests are decided. Consensus (both decision models must agree) by default. */
    val engine: DecisionEngine = DecisionEngine.CONSENSUS,
)


/** What happened to a request, for the surface that asked (Live voice speaks it; the Ask bar shows it). */
data class ModeResult(
    val mode: Mode,
    /** Short words for the owner, or null when a sound is enough (silent success). */
    val say: String?,
    val ok: Boolean,
    /** The run went on as a Flash or Mind mission. */
    val promoted: Boolean = false,
    /** Alpha.78: what the run did, stage by stage with its time ("route instant swipe 2 ms", "swipe 640 ms ok"). */
    val steps: List<String> = emptyList(),
    /** Alpha 144: why the run went up, and the mission it became (for ask.status). */
    val handoverWhy: String? = null,
    val taskId: String? = null,
)

/**
 * Plan 42 (M3): the one entry for requests. The router picks the lowest mode that can do it; Instant runs here; Flash
 * and Mind are Mind missions (Flash is OneMind's quick profile), started with the baton when Instant
 * handed over. Only [handle] starts a mission for a request; surfaces never call MindMissions.start themselves.
 */
object CycloneModes {
    private const val PREFS = "cyclone_modes"

    fun settings(context: Context): ModeSettings {
        val p = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return ModeSettings(Speed.of(p.getString("speed", null)), p.getInt("keep_listening_s", 8).coerceIn(0, 20),
            p.getBoolean("silent_success", true), com.cyclone.mobile.mind.decide.PhoneModelUse.of(p.getString("phone_model", null)),
            provider = com.cyclone.mobile.mind.decide.DecisionProvider.of(p.getString("decision_provider", null))
                ?: com.cyclone.mobile.mind.decide.Decisions.DEFAULT,
            watch = p.getBoolean("decision_watch", true),
            triage = StageSwitch.of(p.getString("triage", null), StageSwitch.SHADOW),
            strictPrivacy = p.getBoolean("strict_privacy", false),
            engine = DecisionEngine.of(p.getString("decision_engine", null)))
    }

    fun save(context: Context, settings: ModeSettings) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("speed", settings.speed.wire).putInt("keep_listening_s", settings.keepListeningSeconds.coerceIn(0, 20))
            .putBoolean("silent_success", settings.silentSuccess).putString("phone_model", settings.phoneModel.wire)
            .putString("decision_provider", settings.provider.wire).putBoolean("decision_watch", settings.watch)
            .putString("triage", settings.triage.wire).putBoolean("strict_privacy", settings.strictPrivacy)
            .putString("decision_engine", settings.engine.wire).apply()
    }

    @Volatile private var current: Running? = null

    private class Running(val id: String) : OverlayChromeRuntime.MissionHooks {
        @Volatile var stopped = false
        override fun stop() { stopped = true }
        override fun ownerText(text: String): Boolean {
            if (!CANCEL.matches(text.trim())) return false
            stopped = true
            return true
        }
    }

    /** True while an Instant action runs. */
    fun busy(): Boolean = current != null

    /** Stops a running Instant action (a new request, the owner's stop, "no" in Live). */
    fun cancel() { current?.stopped = true }

    /**
     * Routes [request] and carries it out. Returns at once; the work runs on its own thread and [done] is called with
     * the result. A request while a mission runs goes to that mission, as before.
     */
    fun handle(context: Context, request: String, attachment: com.cyclone.mobile.ui.overlay.TaskAttachment? = null,
               voice: Boolean = false, done: (ModeResult) -> Unit = {}) {
        val app = context.applicationContext
        MindMissions.live.value?.let { live ->
            AskLedger.routed(request, "mind", "mission", "a mission is running: the request goes to it", 0)
            if (!MindMissions.start(app, request, attachment)) MindMissions.offer(app, request)
            // Alpha 144: the request ends with the mission it went to, instead of staying "running" for good.
            AskLedger.handed(request, "mind", "a mission was running", taskId = (MindMissions.live.value ?: live).let { "mission-${it.id}" })
            done(ModeResult(Mode.MIND, null, true, promoted = true))
            return
        }
        cancel()
        val settings = settings(app)
        // An attachment is for reading, so it always goes to the Mind.
        if (attachment != null || settings.speed == Speed.MIND) {
            AskLedger.routed(request, "mind", "setting", if (attachment != null) "an attachment is read by the Mind" else "Speed is set to Always Mind", 0)
            mission(app, request, attachment, Mode.MIND, null, done)
            return
        }
        Thread({ run(app, request, settings, voice, done) }, "cyclone-modes").start()
    }

    /** Plan 65 R1: decisions made while the owner was still speaking. */
    val speculation = Speculation()
    private val primer = java.util.concurrent.Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "cyclone-prime").apply { isDaemon = true } }
    @Volatile private var pendingPrime: java.util.concurrent.ScheduledFuture<*>? = null

    /**
     * Plan 65 R1, deciding while they speak: words that aren't sent yet ([text]: dictation so far, or a pause in Live
     * voice) go through the same stages as a request, but nothing is carried out: if the grammar, the rules, Replay and
     * the phone model leave it to the decision engine, the engine's race starts now and its answer waits in
     * [speculation] for the same words. [afterMs] waits for the words to settle first (dictation updates every word).
     * Only in Auto with Consensus or Sprint, and never while a mission runs.
     */
    fun prime(context: Context, text: String, afterMs: Long = 0) {
        val app = context.applicationContext
        pendingPrime?.cancel(false)
        if (text.trim().split(Regex("\\s+")).count { it.isNotBlank() } < 2) return
        pendingPrime = primer.schedule({ runCatching { primeNow(app, text) } }, afterMs, java.util.concurrent.TimeUnit.MILLISECONDS)
    }

    private fun primeNow(context: Context, text: String) {
        val settings = settings(context)
        if (settings.speed != Speed.AUTO || settings.engine == DecisionEngine.CLASSIC || MindMissions.live.value != null) return
        if (com.cyclone.mobile.mind.local.NeedleRuntime.isReady() &&
            com.cyclone.mobile.mind.local.LocalInstantPlan.isNativeRequest(text)) return
        val bar = com.cyclone.mobile.mind.pilot.FastMode.sureness(context).bar
        // The same world the request will see: run() reads the screen when a box may be asked or the words need labels.
        val box = com.cyclone.mobile.mind.decide.Decisions.box(context)
        val device = com.cyclone.mobile.mind.mission.AndroidMindDevice(context)
        val screen = if (device.blocker() == null && (box != null || InstantGrammar.needsScreen(text) || InstantGrammar.opens(text)))
            runCatching { AndroidInstantHands(context, text, device, { _, _ -> false }, { false }).look() }.getOrNull() else null
        val world = GrammarWorld(screen?.labels.orEmpty(), device.apps().map { it.label to it.packageName }, screen?.packageName?.takeIf { it.isNotBlank() })
        val phone = runCatching { com.cyclone.mobile.mind.decide.PhoneBrain.peek(context, settings.phoneModel, bar) }.getOrNull()
        val early = EngineDecider { t, w, b ->
            speculation.prime(t, w, b) { ticket ->
                com.cyclone.mobile.mind.decide.Decisions.engine(context, settings.engine, record = ticket::recorded)?.decide(t, w, b)
            }
            null
        }
        // No box: if the engine is reached, its race is started above and this route is thrown away.
        ModeRouter.route(text, world, facts(context), settings.speed, null, bar, phone, null, early)
    }

    /** Plan 72: Android's own list of home screen apps, read once, so "is the home screen in front" never guesses. */
    fun registerHomes(context: Context) {
        if (com.cyclone.mobile.mind.HomeSafety.homes.isNotEmpty()) return
        runCatching {
            context.packageManager.queryIntentActivities(android.content.Intent(android.content.Intent.ACTION_MAIN)
                .addCategory(android.content.Intent.CATEGORY_HOME), 0).mapNotNull { it.activityInfo?.packageName }.toSet()
        }.getOrNull()?.let(com.cyclone.mobile.mind.HomeSafety::registerHomes)
    }

    private fun run(context: Context, request: String, settings: ModeSettings, voice: Boolean, reply: (ModeResult) -> Unit) {
        val running = Running("instant-${UUID.randomUUID()}")
        current = running
        OverlayChromeRuntime.attachMission(running)
        // Alpha.78: every run is timed and logged to the run history, stage by stage.
        val trace = ModesTrace(context, request, voice)
        // Plan 75: this request's own decision calls, counted until it is done or handed over.
        val tally = CallTally().also { CallTally.current = it }
        val done: (ModeResult) -> Unit = { result ->
            trace.finish(result)
            val calls = tally.close()
            if (CallTally.current === tally) CallTally.current = null
            val record = runCatching {
                RunRecord.build(trace.elapsedMs, trace.stages.toList(), calls, end = if (result.promoted) "handed_up" else if (result.ok) "done" else "failed")
            }.getOrNull()
            // A request handed to Flash or the Mind keeps running as that mission; ask.status reads it from the task.
            if (result.promoted) AskLedger.handed(request, result.mode.name.lowercase(), result.handoverWhy, result.taskId, record = record)
            else AskLedger.finished(request, result.mode.name.lowercase(), result.ok, result.say, record = record)
            reply(result.copy(steps = trace.steps))
        }
        // Voice keeps the screen (alpha.78): its own panel shows the work and speaks the result, so the Ask chrome stays out.
        val chrome = !voice
        val device = com.cyclone.mobile.mind.mission.AndroidMindDevice(context)
        registerHomes(context)
        var confirmWindow: (String, Long) -> Boolean = { _, _ -> false }
        val hands = AndroidInstantHands(context, request, device, { text, ms -> confirmWindow(text, ms) }, { running.stopped })
        var handedOver = false
        // Alpha 89: every routed request becomes a lesson with its outcome (the phone model learns from JEV's verified ones).
        var learn: (com.cyclone.mobile.mind.decide.Outcome) -> Unit = {}
        // Alpha 91: until a route exists, a failure is still a lesson (decided by FALLBACK), so the numbers never miss one.
        var routed: Route? = null
        var learnBar = 0.8
        try {
            val bar = com.cyclone.mobile.mind.pilot.FastMode.sureness(context).bar
            learnBar = bar
            // Decisions go to the one decision provider (plan 58: JEV or OpenAI Decisions, a setting).
            val box = if (settings.speed == Speed.AUTO) com.cyclone.mobile.mind.decide.Decisions.box(context) else null
            val blocker = device.blocker()
            // The screen is read only when the command needs its labels ("tap Pokémon GO"), opens something (alpha 143:
            // the router must know which app is in front before it says X isn't here) or Auto may ask a box; a gesture
            // reads it once, right before the move.
            val facts = facts(context)
            val contextDependent = InstantGrammar.needsScreen(request) || InstantGrammar.opens(request)
            val deterministic = !contextDependent && ModeRouter.stage0(request, GrammarWorld(), facts) != null
            val screen = if (blocker == null && (contextDependent || (box != null && !deterministic)))
                trace.time("read the screen", "read") { hands.look() } else null
            val world = GrammarWorld(screen?.labels.orEmpty(), device.apps().map { it.label to it.packageName }, screen?.packageName?.takeIf { it.isNotBlank() })
            val phone = if (settings.speed == Speed.AUTO) runCatching {
                com.cyclone.mobile.mind.decide.PhoneBrain.decider(context, settings.phoneModel, bar)
            }.getOrNull() else null
            // Plan 63: the decision engine. Consensus and Sprint race both decision models; Classic is alpha.123's one model,
            // where Triage replaces Board 0 only when its switch is on and the watch asks the other model beside it.
            val classic = settings.engine == DecisionEngine.CLASSIC
            // Plan 65 R1: a decision made while the owner spoke these exact words on this screen is used first.
            val engine = if (settings.speed == Speed.AUTO && !classic) com.cyclone.mobile.mind.decide.Decisions.engine(context, settings.engine)?.let {
                SpeculativeEngine(it, speculation, com.cyclone.mobile.mind.decide.Decisions.ENGINE_DEADLINE_MS,
                    save = { r -> com.cyclone.mobile.mind.decide.EngineStore.save(context, r) })
            } else null
            val triage = if (settings.speed == Speed.AUTO && classic) com.cyclone.mobile.mind.decide.Decisions.triage(context) else null
            val local: ((String, GrammarWorld, Double) -> Route?)? = if (settings.speed == Speed.AUTO) { text, available, threshold ->
                if (running.stopped) null else com.cyclone.mobile.mind.local.LocalInstantPlan.beforeFallback(text, available, threshold) { prompt, tools ->
                    kotlinx.coroutines.runBlocking { com.cyclone.mobile.mind.local.NeedleRuntime.complete(context, prompt, tools) }
                }
            } else null
            val route = trace.time("route", "route") { ModeRouter.route(request, world, facts, settings.speed, box, bar, phone, triage, engine, local) }
            if (running.stopped) {
                done(ModeResult(Mode.IGNORE, null, false))
                return
            }
            routed = route
            // Plan 58: in Classic, the provider that isn't deciding answers the same questions beside it, never acting. The
            // engines already ask both.
            if (settings.speed == Speed.AUTO && classic) runCatching {
                com.cyclone.mobile.mind.decide.DecisionWatch.watch(context, request, world, route, settings, bar)
            }
            AskLedger.routed(request, route.mode.name.lowercase(), route.by.name.lowercase(), route.why, route.decideMs)
            // Alpha 91: the phone decided at once; JEV answers the same question in the background now and then, so its
            // agreement and its speed keep being measured without making the owner wait.
            if (route.by == com.cyclone.mobile.mind.decide.Decider.PHONE && box != null && phone?.audit == true) audit(context, request, world, box, route, bar)
            trace.step("decided by ${route.by.name.lowercase()}" + (if (route.decideMs > 0) " in ${route.decideMs} ms" else "") +
                (route.shadow?.let { " · phone model: ${it.mode}${if (it.intent != "none") " ${it.intent}" else ""}" }.orEmpty()))
            learn = { outcome ->
                learn = {}
                runCatching {
                    com.cyclone.mobile.mind.decide.PhoneBrain.record(context, com.cyclone.mobile.mind.decide.Lesson(
                        atMs = System.currentTimeMillis(), request = request, candidates = world.labels.take(25),
                        decider = route.by, decision = route.decision ?: ModeRouter.guessOf(route.mode, route.command),
                        decideMs = route.decideMs, shadow = route.shadow, outcome = outcome,
                        provider = if (route.by != com.cyclone.mobile.mind.decide.Decider.DECISIONS) null
                            else if (classic) com.cyclone.mobile.mind.decide.Decisions.active().name else settings.engine.name,
                    ), bar)
                }
            }
            trace.step("routed to ${route.mode.name.lowercase()}" + (route.command?.let { " (${it.intent.name.lowercase()}${it.direction?.let { d -> " $d" }.orEmpty()})" }.orEmpty()) + ": ${route.why}")
            when (route.mode) {
                Mode.IGNORE -> { learn(com.cyclone.mobile.mind.decide.Outcome.NONE); done(ModeResult(Mode.IGNORE, null, true)) }
                Mode.ANSWER -> {
                    learn(com.cyclone.mobile.mind.decide.Outcome.NONE)
                    if (chrome) {
                        // Plan 70: an answer is the whisper's words: the bar shows it a moment, then folds back.
                        OverlayChromeRuntime.missionWorking(running.id, route.answer)
                        OverlayChromeRuntime.missionFinished(running.id, true, route.answer.orEmpty(), ending = true to route.answer)
                    }
                    done(ModeResult(Mode.ANSWER, route.answer, true))
                }
                Mode.FLASH, Mode.MIND -> { learn(com.cyclone.mobile.mind.decide.Outcome.HANDED); handedOver = true; mission(context, request, null, route.mode, null, done) }
                Mode.INSTANT -> {
                    val command = route.command ?: return mission(context, request, null, Mode.FLASH, null, done).also { handedOver = true }
                    blocker?.let { why ->
                        learn(com.cyclone.mobile.mind.decide.Outcome.NONE)
                        handedOver = true
                        trace.step("handed to the Mind: $why")
                        return mission(context, request, null, Mode.MIND, RunBaton(request, listOf(Mode.INSTANT), emptyList(), why), done)
                    }
                    // Verified Instant work owns no visual chrome; only a safety/cancel window may ask for attention.
                    confirmWindow = { text, ms -> window(running, text, ms, chrome) }
                    // Plan 63: in the engines, Instant's follow-up questions (the shutter, the call button) go to OpenAI Decisions
                    // with the screenshot; Classic keeps the one provider.
                    val sight = if (classic) box else com.cyclone.mobile.mind.decide.Decisions.sight(context) ?: box
                    val outcome = trace.time(InstantCopy.working(command), "instant") { InstantRun.run(command, hands, sight, bar) }
                    val promotion = outcome.promotion
                    when {
                        // Stopped by the owner (Stop, "no", or a newer request): nothing more happens.
                        running.stopped && !outcome.cancelled -> {
                            learn(com.cyclone.mobile.mind.decide.Outcome.FAILED)
                            trace.step("stopped by the owner")
                            done(ModeResult(Mode.INSTANT, null, true))
                        }
                        promotion != null -> {
                            learn(com.cyclone.mobile.mind.decide.Outcome.PROMOTED)
                            handedOver = true
                            OverlayChromeRuntime.dismissInstantSafetyWindow(running.id)
                            trace.step("handed up to ${promotion.to.name.lowercase()}: ${promotion.reason}")
                            mission(context, request, null, promotion.to, outcome.baton(request), done)
                        }
                        outcome.cancelled -> {
                            learn(com.cyclone.mobile.mind.decide.Outcome.CANCELLED)
                            done(ModeResult(Mode.INSTANT, "Cancelled.", true))
                        }
                        else -> {
                            // Alpha 143: only what the phone showed teaches Replay and the phone model; a done nothing proved
                            // (a scroll at the end of a list) teaches nothing.
                            learn(when {
                                outcome.done && outcome.verified -> com.cyclone.mobile.mind.decide.Outcome.VERIFIED
                                outcome.done -> com.cyclone.mobile.mind.decide.Outcome.NONE
                                else -> com.cyclone.mobile.mind.decide.Outcome.FAILED
                            })
                            OverlayChromeRuntime.dismissInstantSafetyWindow(running.id)
                            if (outcome.done && outcome.verified && !running.stopped && current === running) {
                                com.cyclone.mobile.ui.overlay.tracefield.TraceFieldRuntime.instantVerified()
                            }
                            done(ModeResult(Mode.INSTANT, if (voice && settings.silentSuccess) null else InstantCopy.done(outcome), true))
                        }
                    }
                }
            }
        } catch (error: Exception) {
            trace.step("error: ${error.javaClass.simpleName}")
            if (routed == null) learnFailure(context, request, learnBar)
            learn(com.cyclone.mobile.mind.decide.Outcome.FAILED)
            // Never lose a request: anything unexpected goes to the Mind.
            if (!handedOver) {
                handedOver = true
                OverlayChromeRuntime.dismissInstantSafetyWindow(running.id)
                mission(context, request, null, Mode.MIND, null, done)
            }
        } finally {
            OverlayChromeRuntime.dismissInstantSafetyWindow(running.id)
            OverlayChromeRuntime.detachMission(running)
            if (current === running) current = null
        }
    }

    /** A request that broke before it was routed: kept as a fallback lesson so the numbers show it. */
    private fun learnFailure(context: Context, request: String, bar: Double) = runCatching {
        com.cyclone.mobile.mind.decide.PhoneBrain.record(context, com.cyclone.mobile.mind.decide.Lesson(
            atMs = System.currentTimeMillis(), request = request, candidates = emptyList(),
            decider = com.cyclone.mobile.mind.decide.Decider.FALLBACK, decision = ModeRouter.guessOf(Mode.MIND), decideMs = 0,
            shadow = null, outcome = com.cyclone.mobile.mind.decide.Outcome.FAILED), bar)
    }

    /** JEV's answer to a request the phone model already did, recorded as a lesson of its own (never acted on). */
    private fun audit(context: Context, request: String, world: GrammarWorld, box: DecisionBox, route: Route, bar: Double) {
        Thread({
            runCatching {
                val reply = box.ask(ModeRouter.board0(request, world)) ?: return@runCatching
                val jev = ModeRouter.decisionOf(reply)
                com.cyclone.mobile.mind.decide.PhoneBrain.record(context, com.cyclone.mobile.mind.decide.Lesson(
                    atMs = System.currentTimeMillis(), request = request, candidates = world.labels.take(25),
                    decider = com.cyclone.mobile.mind.decide.Decider.DECISIONS, decision = jev, decideMs = reply.ms,
                    shadow = route.decision, outcome = com.cyclone.mobile.mind.decide.Outcome.NONE,
                    provider = com.cyclone.mobile.mind.decide.Decisions.active().name), bar)
            }
        }, "cyclone-jev-audit").start()
    }

    private fun mission(context: Context, request: String, attachment: com.cyclone.mobile.ui.overlay.TaskAttachment?, mode: Mode,
                        baton: RunBaton?, done: (ModeResult) -> Unit) {
        current?.let { OverlayChromeRuntime.detachMission(it) }
        val started = MindMissions.start(context, request, attachment, handover = baton?.note(), flash = mode == Mode.FLASH)
        if (!started) MindMissions.offer(context, request)
        val lane = if (mode == Mode.FLASH) Mode.FLASH else Mode.MIND
        // Only a mission this request started is its own; a request queued behind another mission isn't that one's.
        val taskId = if (started) MindMissions.live.value?.let { "mission-${it.id}" } else null
        // The handle() paths (an attachment, Always Mind) never pass through run()'s done: write the hand-over here too.
        if (baton == null) AskLedger.handed(request, lane.name.lowercase(), taskId = taskId)
        done(ModeResult(lane, null, true, promoted = true, handoverWhy = baton?.reason, taskId = taskId))
    }

    /** "Calling Mam in 2 s": the owner can stop it (the Stop button or "no"); silence lets it go ahead. */
    private fun window(running: Running, text: String, ms: Long, chrome: Boolean): Boolean {
        // Plan 70: a cancel window is the one Instant moment with words: the owner must be able to read it and stop it.
        if (chrome) OverlayChromeRuntime.missionWorking(running.id, "$text in ${ms / 1000} s. Tap Stop to cancel.", loud = true)
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end) {
            if (running.stopped) return false
            Thread.sleep(50)
        }
        return !running.stopped
    }

    private fun facts(context: Context): LocalFacts {
        val now = Date()
        val battery = runCatching { context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) }.getOrNull()
        val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val status = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        return LocalFacts(
            time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(now),
            date = SimpleDateFormat("EEEE d MMMM", Locale.getDefault()).format(now),
            batteryPercent = if (level >= 0 && scale > 0) level * 100 / scale else null,
            charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL,
        )
    }

    private val CANCEL = Regex("(?i)^(no|stop|cancel|wait|nee|stop maar|annuleer|wacht)[.!]?$")
}
