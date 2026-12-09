package com.cyclone.mobile.ui.overlay

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.cyclone.mobile.ui.v32.CycloneSignatureTheme

/** Layoutlib renders the actual production overlay composable, not an illustration or mocked layout. */
@Preview(name = "Cy working • light underlying view", widthDp = 392, heightDp = 240)
@Composable
fun CrossAppCyWorkingLightPreview() = RenderCrossAppCy(Color(0xFFF2F5FB), paused = false)

@Preview(name = "Cy working • dark underlying view", widthDp = 392, heightDp = 240)
@Composable
fun CrossAppCyWorkingDarkPreview() = RenderCrossAppCy(Color(0xFF101722), paused = false)

@Preview(name = "Cy paused • dark underlying view", widthDp = 392, heightDp = 240)
@Composable
fun CrossAppCyPausedPreview() = RenderCrossAppCy(Color(0xFF101722), paused = true)

@Composable
private fun RenderCrossAppCy(background: Color, paused: Boolean) {
    CycloneSignatureTheme {
        Box(Modifier.fillMaxSize().background(background).padding(horizontal = 16.dp, vertical = 16.dp),
            contentAlignment = Alignment.BottomCenter) {
            WhisperCapsule(appPackage = null, ending = null, taskKey = "render-preview", paused = paused,
                onPause = {}, onStop = {}, onOpenAsk = {})
        }
    }
}
