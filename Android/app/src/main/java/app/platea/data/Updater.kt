package app.platea.data

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import app.platea.BuildConfig
import app.platea.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.io.File
import java.security.MessageDigest

/** App pubblicata sul server (`/api/v1/system/app`, solo nel fork). */
@Serializable
data class AppUpdate(
    val version: String = "",
    @SerialName("version_code") val versionCode: Int = 0,
    val sha256: String? = null,
    val notes: String? = null,
    val size: Long = 0,
    val url: String = "/api/v1/system/app.apk",
)

/**
 * Aggiornamento dell'app dal proprio server Platea: niente Play Store né Downloader. L'APK nuovo è firmato con la
 * stessa chiave, quindi Android lo installa sopra quello attuale tenendo accesso e preferenze.
 */
object Updater {
    /** Versione più nuova di quella installata, oppure null (nessuna, server originale senza l'endpoint, rete). */
    suspend fun check(): AppUpdate? = runCatching { Api.get<AppUpdate>("/api/v1/system/app") }.getOrNull()
        ?.takeIf { it.versionCode > BuildConfig.VERSION_CODE }

    /** Android 8+ chiede di consentire a Platea l'installazione di app: la prima volta si apre l'impostazione. */
    fun canInstall(context: Context): Boolean =
        Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

    fun openInstallPermission(context: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val i = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(i) }
    }

    /** Scarica l'APK nella cache dell'app e ne controlla l'impronta. */
    suspend fun download(context: Context, u: AppUpdate, progress: (Float) -> Unit): File = withContext(Dispatchers.IO) {
        val url = Api.url(u.url) ?: error("indirizzo dell'aggiornamento non valido")
        val dir = File(context.cacheDir, "update").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val out = File(dir, "platea-${u.versionCode}.apk")
        val client = Api.http.newBuilder().readTimeout(5, java.util.concurrent.TimeUnit.MINUTES).build()
        client.newCall(okhttp3.Request.Builder().url(url).build()).await().use { res ->
            if (!res.isSuccessful) error("HTTP ${res.code}")
            val body = res.body ?: error("risposta vuota")
            val total = body.contentLength().takeIf { it > 0 } ?: u.size
            val digest = MessageDigest.getInstance("SHA-256")
            body.byteStream().use { input ->
                out.outputStream().use { o ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        o.write(buf, 0, n)
                        digest.update(buf, 0, n)
                        done += n
                        if (total > 0) progress((done.toFloat() / total).coerceIn(0f, 1f))
                    }
                }
            }
            val hex = digest.digest().joinToString("") { "%02x".format(it) }
            if (!u.sha256.isNullOrBlank() && !u.sha256.equals(hex, ignoreCase = true)) {
                out.delete()
                error("file danneggiato durante il download")
            }
        }
        out
    }

    /** Consegna l'APK all'installatore di Android, che chiede conferma all'utente. */
    fun install(context: Context, apk: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            .apply { setAppPackageName(context.packageName) }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("platea.apk", 0, apk.length()).use { o -> apk.inputStream().use { it.copyTo(o) }; session.fsync(o) }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pi = PendingIntent.getBroadcast(context, id, Intent(context, UpdateReceiver::class.java), flags)
            session.commit(pi.intentSender)
        }
    }
}

/** Esito dell'installazione: Android chiede la conferma all'utente, poi riavvia l'app aggiornata. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> Unit
            else -> {
                val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""
                Toast.makeText(context, context.getString(R.string.update_failed, msg), Toast.LENGTH_LONG).show()
            }
        }
    }
}
