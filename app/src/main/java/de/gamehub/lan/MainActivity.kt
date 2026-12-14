package de.gamehub.lan

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter

/** Einzige Bildschirmseite der App: Server starten/stoppen, Adresse und QR-Code für die Mitspieler. */
class MainActivity : Activity() {

    private val table = Color.parseColor("#1F2A6E")
    private val card = Color.parseColor("#FBF6E9")
    private val ink = Color.parseColor("#141A45")
    private val soft = Color.parseColor("#565C8A")
    private val yellow = Color.parseColor("#F2A900")
    private val paper = Color.parseColor("#FDF6E0")

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var status: TextView
    private lateinit var toggle: Button
    private lateinit var addressLabel: TextView
    private lateinit var addresses: TextView
    private lateinit var qr: ImageView
    private lateinit var openLocal: Button
    private var lastQrUrl: String? = null

    private val ticker = object : Runnable {
        override fun run() {
            refresh()
            handler.postDelayed(this, 1500)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = table
        window.navigationBarColor = table
        setContentView(buildUi())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
    }

    override fun onResume() {
        super.onResume()
        handler.post(ticker)
    }

    override fun onPause() {
        handler.removeCallbacks(ticker)
        super.onPause()
    }

    // ------------------------------------------------------------------ Oberfläche

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun box(fill: Int, radius: Int): GradientDrawable = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = dp(radius).toFloat()
        setStroke(dp(3), ink)
    }

    private fun text(content: String, sizeSp: Float, color: Int, bold: Boolean = false): TextView = TextView(this).apply {
        text = content
        textSize = sizeSp
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun button(label: String, fill: Int, onClick: () -> Unit): Button = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 18f
        setTextColor(ink)
        setTypeface(typeface, Typeface.BOLD)
        background = box(fill, 14)
        stateListAnimator = null
        setPadding(dp(16), dp(12), dp(16), dp(12))
        setOnClickListener { onClick() }
    }

    private fun params(top: Int = 0): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(top)
        }

    private fun buildUi(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
        }
        root.addView(text("Game Hub", 36f, paper, true))
        root.addView(text("Spiele-Server für Hotspot und lokales WLAN", 16f, Color.parseColor("#D9DCFF")), params(2))

        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = box(card, 18)
            setPadding(dp(18), dp(18), dp(18), dp(20))
        }
        status = text("", 18f, ink, true)
        panel.addView(status)
        toggle = button("Server starten", yellow) { toggleServer() }
        panel.addView(toggle, params(12))

        addressLabel = text("Adresse für deine Mitspieler", 15f, soft)
        panel.addView(addressLabel, params(20))
        addresses = text("", 20f, ink, true).apply { setTextIsSelectable(true) }
        panel.addView(addresses, params(4))
        qr = ImageView(this).apply {
            setBackgroundColor(Color.WHITE)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            contentDescription = "QR-Code mit der Adresse des Servers"
        }
        panel.addView(qr, LinearLayout.LayoutParams(dp(230), dp(230)).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            topMargin = dp(12)
        })
        openLocal = button("Auf diesem Handy öffnen", Color.WHITE) { openInBrowser() }
        panel.addView(openLocal, params(14))
        root.addView(panel, params(22))

        val steps = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = box(Color.TRANSPARENT, 18)
            (background as GradientDrawable).setStroke(dp(3), paper)
            setPadding(dp(18), dp(16), dp(18), dp(16))
        }
        steps.addView(text("So geht's", 18f, paper, true))
        steps.addView(
            text(
                "1. Schalte den Hotspot deines Handys ein.\n" +
                    "2. Tippe auf „Server starten“.\n" +
                    "3. Mitspieler verbinden sich mit dem Hotspot und scannen den QR-Code oder tippen die Adresse im Browser ein.\n" +
                    "4. Öffne die Seite selbst, erstelle eine Lobby und wähle ein Spiel.",
                15f, paper
            ),
            params(6)
        )
        root.addView(steps, params(18))
        root.addView(button("Hotspot-Einstellungen öffnen", Color.WHITE) {
            startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS))
        }, params(18))

        return ScrollView(this).apply {
            setBackgroundColor(table)
            isFillViewport = true
            addView(root)
        }
    }

    // ------------------------------------------------------------------ Verhalten

    private fun toggleServer() {
        if (ServerService.running) ServerService.stop(this) else ServerService.start(this)
        handler.postDelayed({ refresh() }, 500)
    }

    private fun openInBrowser() {
        val port = ServerService.port
        if (port == 0) return
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("http://127.0.0.1:$port")))
    }

    private fun refresh() {
        val running = ServerService.running
        val port = ServerService.port
        toggle.text = if (running) "Server stoppen" else "Server starten"
        status.text = when {
            running -> "Server läuft (Port $port)"
            ServerService.error != null -> ServerService.error ?: ""
            else -> "Server ist aus"
        }
        val addrs = if (running) NetUtil.candidates() else emptyList()
        val urls = addrs.map { "http://${it.ip}:$port" }
        val show = running
        addressLabel.visibility = if (show) View.VISIBLE else View.GONE
        addresses.visibility = if (show) View.VISIBLE else View.GONE
        openLocal.visibility = if (show) View.VISIBLE else View.GONE
        if (show && urls.isEmpty()) {
            addresses.text = "Keine Hotspot-Adresse gefunden. Schalte den Hotspot ein."
            qr.visibility = View.GONE
        } else if (show) {
            addresses.text = urls.joinToString("\n")
            qr.visibility = View.VISIBLE
            if (lastQrUrl != urls[0]) {
                lastQrUrl = urls[0]
                qr.setImageBitmap(makeQr(urls[0], 512))
            }
        } else {
            qr.visibility = View.GONE
            lastQrUrl = null
        }
    }

    private fun makeQr(content: String, size: Int): Bitmap {
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, size, size)
        val pixels = IntArray(size * size)
        for (y in 0 until size) {
            for (x in 0 until size) {
                pixels[y * size + x] = if (matrix.get(x, y)) ink else Color.WHITE
            }
        }
        return Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888)
    }
}
