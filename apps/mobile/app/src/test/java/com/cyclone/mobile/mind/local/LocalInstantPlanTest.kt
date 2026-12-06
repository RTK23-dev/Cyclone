package com.cyclone.mobile.mind.local

import com.cyclone.mobile.mind.decide.Decider
import com.cyclone.mobile.mind.modes.GrammarWorld
import com.cyclone.mobile.mind.modes.LocalFacts
import com.cyclone.mobile.mind.modes.Mode
import com.cyclone.mobile.mind.modes.ModeRouter
import com.cyclone.mobile.mind.modes.Speed
import org.junit.Assert.*
import org.junit.Test

class LocalInstantPlanTest {
    private val world = GrammarWorld(apps = listOf("Calculator" to "calculator.test", "Clock" to "clock.test"))
    private fun call(tool: String, args: String = "{}", confidence: String = "0.95") =
        """{"type":"call","confidence":$confidence,"function_calls":[{"name":"$tool","arguments":$args}]}"""

    @Test fun exactDirectionAndArgumentsAreChecked() {
        val request = "I need a bit more sound"
        val route = LocalInstantPlan.validate(request, world, call("volume_up"), 0.8, 41)
        assertEquals(Decider.NEEDLE, route?.by)
        assertEquals("up", route?.command?.direction)
        assertEquals(41L, route?.decideMs)
        assertNull(LocalInstantPlan.validate(request, world, call("volume_down"), 0.8, 41))
        assertNull(LocalInstantPlan.validate(request, world, call("volume_up", """{"step":9}"""), 0.8, 41))
        assertNull(LocalInstantPlan.validate(request, world, call("volume_up", confidence = "0.72"), 0.8, 41))
        assertNull(LocalInstantPlan.validate(request, world, call("volume_up", confidence = "\"0.99\""), 0.8, 41))
    }

    @Test fun aResponseOrMultiActionIsNotExecuted() {
        val request = "Could you extinguish the flashlight please"
        assertNotNull(LocalInstantPlan.validate(request, world, call("flashlight_off"), 0.8, 10))
        assertNull(LocalInstantPlan.validate(request, world, """{"type":"respond","confidence":1,"function_calls":[]}""", 0.8, 10))
        val pair = """{"type":"call","confidence":1,"function_calls":[{"name":"flashlight_off","arguments":{}},{"name":"camera","arguments":{}}]}"""
        assertNull(LocalInstantPlan.validate(request, world, pair, 0.8, 10))
        assertNull(LocalInstantPlan.tools("Switch the flashlight off and open the camera", world))
        assertNull(LocalInstantPlan.tools("How do I open the camera?", world))
        assertNull(LocalInstantPlan.tools("Don't open the camera", world))
        assertNull(LocalInstantPlan.tools("Turn the flashlight on tomorrow", world))
    }

    @Test fun modelMayNotReplaceTheRequestedApp() {
        val request = "Would you please launch Calculator for me"
        assertEquals("calculator.test", LocalInstantPlan.validate(request, world, call("open_app", """{"name":"Calculator"}"""), 0.8, 5)?.command?.target)
        assertNull(LocalInstantPlan.validate(request, world, call("open_app", """{"name":"Clock"}"""), 0.8, 5))
    }

    @Test fun normalAskBarSendsNativeCommandsToPhoneWithoutClassifyingQuestionsAsActions() {
        val ui = com.cyclone.mobile.ai.RequestIntentRouter
        val phone = com.cyclone.mobile.ai.RequestIntent.PHONE_TASK
        val chat = com.cyclone.mobile.ai.RequestIntent.CHAT
        assertEquals(phone, ui.route("I need a bit more sound").intent)
        assertEquals(phone, ui.route("Could you extinguish the flashlight please").intent)
        assertEquals(phone, ui.route("Zet de zaklamp uit").intent)
        assertEquals(chat, ui.route("How do I open the camera?").intent)
        assertEquals(chat, ui.route("Don't open the camera").intent)
    }

    @Test fun grammarWinsAndNegationIsNotSentToAnyEngine() {
        var localCalls = 0
        val local = { _: String, _: GrammarWorld, _: Double -> localCalls++; null }
        val simple = ModeRouter.route("Volume up", world, LocalFacts(), Speed.AUTO, null, 0.8, local = local)
        assertEquals(Decider.GRAMMAR, simple.by)
        val no = ModeRouter.route("Don't open the camera", world, LocalFacts(), Speed.AUTO, null, 0.8, local = local)
        assertEquals(Mode.IGNORE, no.mode)
        assertEquals(0, localCalls)
    }
}
