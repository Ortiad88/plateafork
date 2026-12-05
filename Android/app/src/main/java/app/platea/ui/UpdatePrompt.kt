package app.platea.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import app.platea.BuildConfig
import app.platea.R
import app.platea.data.AppUpdate
import app.platea.data.Updater
import app.platea.ui.components.PrimaryButton
import app.platea.ui.components.SecondaryButton
import app.platea.ui.theme.tokens
import kotlinx.coroutines.launch

/**
 * All'avvio l'app chiede al server se c'è una versione più nuova (fork: APK pubblicato in `<dati>/app/`).
 * "Aggiorna" la scarica e la passa all'installatore di Android; "Più tardi" la ripropone al prossimo avvio.
 */
@Composable
fun UpdatePrompt() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var update by remember { mutableStateOf<AppUpdate?>(null) }
    var dismissed by rememberSaveable { mutableStateOf(false) }
    var progress by remember { mutableStateOf<Float?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { update = Updater.check() }
    val u = update ?: return
    if (dismissed) return

    AlertDialog(
        onDismissRequest = { if (progress == null) dismissed = true },
        containerColor = tokens.glass,
        title = { Text(stringResource(R.string.update_title), color = tokens.ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(stringResource(R.string.update_body, u.version, BuildConfig.VERSION_NAME), color = tokens.inkMuted, style = MaterialTheme.typography.bodyMedium)
                u.notes?.takeIf { it.isNotBlank() }?.let { Text(it, color = tokens.inkMuted, style = MaterialTheme.typography.bodySmall) }
                progress?.let { p ->
                    LinearProgressIndicator(progress = { p }, color = tokens.luce, trackColor = tokens.glassFill, modifier = Modifier.fillMaxWidth())
                    Text(stringResource(R.string.update_downloading, (p * 100).toInt()), color = tokens.inkMuted, style = MaterialTheme.typography.bodySmall)
                }
                message?.let { Text(it, color = tokens.warning, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            PrimaryButton(stringResource(R.string.update_now), enabled = progress == null) {
                if (!Updater.canInstall(context)) {
                    message = context.getString(R.string.update_permission)
                    Updater.openInstallPermission(context)
                    return@PrimaryButton
                }
                message = null
                progress = 0f
                scope.launch {
                    try {
                        val apk = Updater.download(context, u) { progress = it }
                        Updater.install(context, apk)
                    } catch (e: kotlinx.coroutines.CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        message = context.getString(R.string.update_failed, e.message ?: "")
                    } finally {
                        progress = null
                    }
                }
            }
        },
        dismissButton = {
            SecondaryButton(stringResource(R.string.update_later), enabled = progress == null) { dismissed = true }
        },
    )
}
