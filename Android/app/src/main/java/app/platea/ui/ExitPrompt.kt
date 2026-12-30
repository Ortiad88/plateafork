package app.platea.ui

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import app.platea.R
import app.platea.ui.components.PrimaryButton
import app.platea.ui.components.SecondaryButton
import app.platea.ui.theme.tokens

/** Fork: sulla TV, Indietro dalla Home chiede conferma invece di chiudere subito l'app. */
@Composable
fun ExitPrompt(atHome: Boolean) {
    val activity = LocalContext.current as Activity
    var asking by rememberSaveable { mutableStateOf(false) }
    BackHandler(enabled = atHome) { asking = true }
    if (!asking) return

    val exitFocus = remember { FocusRequester() }
    AlertDialog(
        onDismissRequest = { asking = false },
        containerColor = tokens.glass,
        title = { Text(stringResource(R.string.exit_title), color = tokens.ink) },
        confirmButton = {
            PrimaryButton(stringResource(R.string.exit), modifier = Modifier.focusRequester(exitFocus)) { activity.finishAndRemoveTask() }
            // Col telecomando serve un pulsante già a fuoco.
            LaunchedEffect(Unit) { exitFocus.requestFocus() }
        },
        dismissButton = { SecondaryButton(stringResource(R.string.cancel)) { asking = false } },
    )
}
