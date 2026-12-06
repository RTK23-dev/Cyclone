package com.cyclone.mobile.mind.local

import com.cyclone.mobile.mind.decide.Decider
import com.cyclone.mobile.mind.modes.Coverage
import com.cyclone.mobile.mind.modes.GrammarWorld
import com.cyclone.mobile.mind.modes.InstantGrammar
import com.cyclone.mobile.mind.modes.Mode
import com.cyclone.mobile.mind.modes.ModeRouter
import com.cyclone.mobile.mind.modes.Route
import org.json.JSONArray
import org.json.JSONObject

/**
 * First local release: only a verified single step in a small set of reversible tools.
 * The model proposes; both the request and its proposed arguments must pass validation.
 * Nothing here can execute Android actions or create an arbitrary plan.
 */
internal object LocalInstantPlan {
    private val negative = Regex("\\b(no|not|never|don't|dont|do not|without|geen|niet|nooit|zonder)\\b")
    private val deferred = Regex("\\d|\\b(later|tomorrow|tonight|schedule|when|if|until|after|before|then|and|or|later|morgen|vanavond|plan|wanneer|als|tot|voordat|nadat|dan|en|of|twice|tweemaal|again|opnieuw)\\b")
    private val inquiry = Regex("^(what|why|how|where|when|who|which|is|are|should|wat|waarom|hoe|waar|wanneer|wie|welke|moet)\\b")
    private fun cues(pattern: String, text: String) = Regex("\\b(?:$pattern)\\b").containsMatchIn(text)

    private val descriptions = linkedMapOf(
        "flashlight_on" to "Turn the phone flashlight on now.",
        "flashlight_off" to "Turn the phone flashlight off now.",
        "volume_up" to "Raise media volume by one step.",
        "volume_down" to "Lower media volume by one step.",
        "camera" to "Open the camera app without taking a photo.",
        "home" to "Go to the Android home screen.",
        "back" to "Go back one screen.",
        "open_app" to "Launch exactly one installed app whose name is stated, without entering anything in it.",
    )

    fun explicitNegation(raw: String): Boolean {
        val text = InstantGrammar.normalize(raw)
        return negative.containsMatchIn(text) &&
            cues("camera|flashlight|torch|zaklamp|volume|geluid|back|terug|home|beginscherm|open|launch|start|scroll|swipe", text)
    }

    private fun eligible(raw: String): Boolean {
        val text = InstantGrammar.normalize(raw)
        return raw.length <= 180 && text.isNotEmpty() && text.split(' ').size <= 12 &&
            !negative.containsMatchIn(text) && !deferred.containsMatchIn(text) && !inquiry.containsMatchIn(text) &&
            !cues("photo|picture|selfie|snapshot|record|foto|filmen|screenshot|password|account|settings|instellingen|instead|behalve", text)
    }

    private fun shortlist(raw: String, world: GrammarWorld): Set<String> {
        if (!eligible(raw) || ModeRouter.forced(raw, world) != null) return emptySet()
        val text = InstantGrammar.normalize(raw)
        val out = linkedSetOf<String>()
        if (cues("flashlight|torch|zaklamp", text)) {
            val on = cues("on|enable|light|aan|inschakelen|aanzetten", text)
            val off = cues("off|disable|extinguish|uit|uitschakelen|uitzetten", text)
            if (on != off) out += if (on) "flashlight_on" else "flashlight_off"
        }
        if (cues("volume|sound|audio|quieter|louder|geluid|harder|zachter", text)) {
            val up = cues("up|raise|louder|increase|higher|more sound|meer geluid|harder|hoger|omhoog", text)
            val down = cues("down|lower|quieter|softer|less sound|minder geluid|decrease|zachter|lager|omlaag", text)
            if (up != down) out += if (up) "volume_up" else "volume_down"
        }
        if (cues("open|launch|start|show|bring|pull|fire|ga|toon|openen", text)) {
            if (cues("camera", text)) out += "camera"
            else if (mentionedApps(text, world).size == 1) out += "open_app"
        }
        if (cues("home screen|homescreen|startscherm|beginscherm", text) &&
            cues("go|return|take|back|bring|show|open|ga|terug|toon", text)) out += "home"
        if (cues("previous screen|last screen|go back|step back|vorige scherm|ga terug|stap terug", text)) out += "back"
        // Two plausible operations are not a single reversible action. Do not let a model pick one.
        return out.takeIf { it.size == 1 }.orEmpty()
    }

    private fun mentionedApps(text: String, world: GrammarWorld): List<Pair<String, String>> =
        world.apps.distinct().filter { (label, _) ->
            val normalized = InstantGrammar.normalize(label)
            normalized.length >= 3 && (" $text ").contains(" $normalized ")
        }

    /** Side-effect-free hint for the Home and AI text entry points. No Android read or model call. */
    fun isNativeRequest(raw: String): Boolean {
        val empty = GrammarWorld()
        val direct = InstantGrammar.parse(raw, empty) as? com.cyclone.mobile.mind.modes.GrammarResult.Match
        val intent = direct?.command?.intent
        return !explicitNegation(raw) && (intent == com.cyclone.mobile.mind.modes.InstantIntent.FLASHLIGHT ||
            intent == com.cyclone.mobile.mind.modes.InstantIntent.VOLUME || shortlist(raw, empty).isNotEmpty())
    }

    fun tools(raw: String, world: GrammarWorld): String? {
        val allowed = shortlist(raw, world)
        if (allowed.isEmpty()) return null
        // Include all alternatives in the same intent family so the model may abstain or
        // disagree, while the independent validator requires the user's actual direction.
        val keys = when (allowed.single()) {
            "flashlight_on", "flashlight_off" -> listOf("flashlight_on", "flashlight_off")
            "volume_up", "volume_down" -> listOf("volume_up", "volume_down")
            "home", "back" -> listOf("home", "back")
            else -> allowed.toList()
        }
        return JSONArray().apply {
            keys.forEach { name ->
                val properties = JSONObject()
                val required = JSONArray()
                if (name == "open_app") {
                    properties.put("name", JSONObject().put("type", "string").put("description", "Exact name of the app requested."))
                    required.put("name")
                }
                put(JSONObject().put("type", "function").put("function", JSONObject()
                    .put("name", name).put("description", descriptions.getValue(name))
                    .put("parameters", JSONObject().put("type", "object").put("properties", properties)
                        .put("required", required).put("additionalProperties", false))))
            }
        }.toString()
    }

    fun validate(raw: String, world: GrammarWorld, output: String, bar: Double, elapsed: Long): Route? {
        if (output.length !in 2..12_000) return null
        return runCatching {
            val value = JSONObject(output)
            if (value.optString("type") != "call") return null
            val confidence = (value.opt("confidence") as? Number)?.toDouble() ?: return null
            if (!confidence.isFinite() || confidence !in maxOf(0.86, bar)..1.0) return null
            val calls = value.optJSONArray("function_calls") ?: return null
            if (calls.length() != 1) return null
            val call = calls.optJSONObject(0) ?: return null
            val key = call.optString("name")
            if (key !in shortlist(raw, world)) return null
            val args = call.optJSONObject("arguments") ?: return null
            val target = if (key == "open_app") {
                if (args.length() != 1) return null
                val name = args.opt("name") as? String ?: return null
                val requested = mentionedApps(InstantGrammar.normalize(raw), world).singleOrNull() ?: return null
                if (InstantGrammar.normalize(name) != InstantGrammar.normalize(requested.first)) return null
                requested.first
            } else {
                if (args.length() != 0) return null
                null
            }
            val guess = com.cyclone.mobile.mind.decide.Guess("instant", key, target, confidence)
            val route = ModeRouter.fromGuess(guess, raw, world) ?: return null
            val command = route.command ?: return null
            if (Coverage.leftover(raw, command, world).isNotEmpty()) return null
            route.copy(why = "verified local proposal", by = Decider.NEEDLE, decision = guess, decideMs = elapsed)
        }.getOrNull()
    }

    fun beforeFallback(text: String, world: GrammarWorld, bar: Double, infer: (String, String) -> String?): Route? {
        val tools = tools(text, world) ?: return null
        val start = System.nanoTime()
        val reply = infer(text.trim(), tools) ?: return null
        val ms = (System.nanoTime() - start) / 1_000_000L
        return validate(text, world, reply, bar, ms)
    }
}
