package de.gamehub.lan

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.io.IOException

/** Foreground-Service: hält den Webserver am Leben, auch wenn die App im Hintergrund oder der Bildschirm aus ist. */
class ServerService : Service() {

    companion object {
        const val ACTION_STOP = "de.gamehub.lan.STOP"
        private const val CHANNEL = "server"
        private const val NOTIF_ID = 1
        private const val FIRST_PORT = 8080
        private const val LAST_PORT = 8090

        @Volatile var running = false
        @Volatile var port = 0
        @Volatile var error: String? = null

        fun start(ctx: Context) {
            val i = Intent(ctx, ServerService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, ServerService::class.java))
        }
    }

    private var server: GameServer? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        startInForeground()
        startServer()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopServer()
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        super.onDestroy()
    }

    private fun startInForeground() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Game-Hub-Server", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), flags)
        val stop = PendingIntent.getService(
            this, 1, Intent(this, ServerService::class.java).setAction(ACTION_STOP), flags
        )
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL)
        } else {
            Notification.Builder(this)
        }
        builder
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("Game Hub läuft")
            .setContentText("Mitspieler können sich über deinen Hotspot verbinden.")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(
                Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_launcher), "Beenden", stop).build()
            )
        val notification = builder.build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notification)
        }

        if (wakeLock == null) {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gamehub:server").apply {
                setReferenceCounted(false)
                acquire(12 * 60 * 60 * 1000L)
            }
        }
    }

    private fun startServer() {
        if (server != null) return
        error = null
        for (p in FIRST_PORT..LAST_PORT) {
            val s = GameServer(p, { path ->
                try {
                    assets.open(path)
                } catch (e: IOException) {
                    null
                }
            })
            try {
                s.start(120_000, true)
                server = s
                port = p
                running = true
                return
            } catch (e: IOException) {
                s.hub.shutdown()
            }
        }
        error = "Kein freier Port zwischen $FIRST_PORT und $LAST_PORT gefunden."
        stopSelf()
    }

    private fun stopServer() {
        server?.let {
            it.stop()
            it.hub.shutdown()
        }
        server = null
        running = false
        port = 0
    }
}
