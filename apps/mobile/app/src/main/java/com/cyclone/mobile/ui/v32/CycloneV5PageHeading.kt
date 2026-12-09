package com.cyclone.mobile.ui.v32

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.cyclone.mobile.ui.v32.ask.AskGlassWorld
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** One hierarchy for real content pages, with no miscellaneous eyebrow. */
@Composable
internal fun CycloneV5PageHeading(title: String, detail: String? = null) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
        detail?.takeIf { it.isNotBlank() }?.let {
            Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/** The V5 page world for activities reached from an in-app page or a notification. */
@Composable
internal fun CycloneV5StandaloneCanvas(content: @Composable () -> Unit) {
    CycloneV32Theme(glass = true) {
        CycloneSignatureSystemBars(enabled = true, glass = true)
        AskGlassWorld(aiStage = false) {
            Box(Modifier.fillMaxSize().background(Color(0xF2111720))) { content() }
        }
    }
}
