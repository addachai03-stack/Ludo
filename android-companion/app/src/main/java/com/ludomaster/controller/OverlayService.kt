package com.ludomaster.controller

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory
import kotlin.math.abs

/**
 * Custom View that draws a high-contrast 3D-styled Dice Face with 1 to 6 Luminous Moss pips.
 */
class DicePipView(context: Context) : View(context) {
    var diceValue: Int = 0
        set(value) {
            field = value
            invalidate()
        }

    private val boxPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#101412")
        style = Paint.Style.FILL
    }
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2BEE34")
        style = Paint.Style.STROKE
        strokeWidth = 4f
    }
    private val pipPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2BEE34")
        style = Paint.Style.FILL
    }
    private val rect = RectF()

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        val pad = 4f
        rect.set(pad, pad, w - pad, h - pad)
        val radius = w * 0.22f
        canvas.drawRoundRect(rect, radius, radius, boxPaint)
        canvas.drawRoundRect(rect, radius, radius, borderPaint)

        if (diceValue !in 1..6) return

        val r = w * 0.095f
        val left = w * 0.27f
        val center = w * 0.50f
        val right = w * 0.73f
        val top = h * 0.27f
        val middle = h * 0.50f
        val bottom = h * 0.73f

        when (diceValue) {
            1 -> {
                canvas.drawCircle(center, middle, r * 1.25f, pipPaint)
            }
            2 -> {
                canvas.drawCircle(left, top, r, pipPaint)
                canvas.drawCircle(right, bottom, r, pipPaint)
            }
            3 -> {
                canvas.drawCircle(left, top, r, pipPaint)
                canvas.drawCircle(center, middle, r, pipPaint)
                canvas.drawCircle(right, bottom, r, pipPaint)
            }
            4 -> {
                canvas.drawCircle(left, top, r, pipPaint)
                canvas.drawCircle(right, top, r, pipPaint)
                canvas.drawCircle(left, bottom, r, pipPaint)
                canvas.drawCircle(right, bottom, r, pipPaint)
            }
            5 -> {
                canvas.drawCircle(left, top, r, pipPaint)
                canvas.drawCircle(right, top, r, pipPaint)
                canvas.drawCircle(center, middle, r, pipPaint)
                canvas.drawCircle(left, bottom, r, pipPaint)
                canvas.drawCircle(right, bottom, r, pipPaint)
            }
            6 -> {
                canvas.drawCircle(left, top, r, pipPaint)
                canvas.drawCircle(right, top, r, pipPaint)
                canvas.drawCircle(left, middle, r, pipPaint)
                canvas.drawCircle(right, middle, r, pipPaint)
                canvas.drawCircle(left, bottom, r, pipPaint)
                canvas.drawCircle(right, bottom, r, pipPaint)
            }
        }
    }
}

/**
 * OverlayService: Runs as a persistent Android Foreground Service.
 * Renders a floating, movable, tap-to-expand / tap-to-collapse dice bubble above Ludo King.
 */
class OverlayService : Service() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var rootBubbleContainer: FrameLayout? = null
    private var collapsedBubbleView: LinearLayout? = null
    private var expandedPanelView: LinearLayout? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    // UI Elements - Collapsed Bubble
    private var collapsedDiceText: TextView? = null
    private var collapsedRoomDot: TextView? = null

    // UI Elements - Expanded Panel
    private var expandedDiceText: TextView? = null
    private var expandedPipView: DicePipView? = null
    private var expandedStatusText: TextView? = null
    private var expandedMetaText: TextView? = null

    private var isExpanded: Boolean = false
    private var currentDiceValue: Int = 0
    private var lastReceivedSeq: Int = 0

    private var pairingCode: String = "UXME8K"
    private var serverUrl: String = "https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app"
    private val deviceId: String = "oneplus-overlay-" + (1000..9999).random()

    private val isServiceRunning = AtomicBoolean(false)
    private var wsSocket: Socket? = null
    private var wsOut: OutputStream? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "ACTION_STOP_OVERLAY") {
            stopSelf()
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences("ludo_overlay_prefs", Context.MODE_PRIVATE)
        pairingCode = (intent?.getStringExtra("PAIRING_CODE")
            ?: prefs.getString("room_code", "UXME8K")
            ?: "UXME8K").trim().uppercase()
        serverUrl = (intent?.getStringExtra("SERVER_URL")
            ?: prefs.getString("server_url", "https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app")
            ?: "https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app").trim().trimEnd('/')

        acquireWakeLock()
        startForegroundNotification()

        val canOverlay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else {
            true
        }

        if (canOverlay) {
            if (rootBubbleContainer == null) {
                createFloatingOverlayView()
            } else {
                updateConnectionUI("Room $pairingCode · Connecting...", false)
            }
        } else {
            updateConnectionUI("In-App Mode · Room $pairingCode", false)
        }

        if (!isServiceRunning.getAndSet(true)) {
            startNetworkEngines()
        } else {
            forceReconnect()
        }

        return START_STICKY
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LudoMaster::OverlayWakeLock")
                wakeLock?.acquire(4 * 3600 * 1000L)
            }
        } catch (_: Exception) {
        }
    }

    private fun startForegroundNotification() {
        val channelId = "LudoOverlayServiceChannel"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Ludo Master Floating Overlay",
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }

        val stopIntent = Intent(this, OverlayService::class.java).apply {
            action = "ACTION_STOP_OVERLAY"
        }
        val stopPendingFlag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val stopPending = PendingIntent.getService(this, 1, stopIntent, stopPendingFlag)

        val openAppIntent = Intent(this, MainActivity::class.java)
        val openPending = PendingIntent.getActivity(this, 2, openAppIntent, stopPendingFlag)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            Notification.Builder(this)
        }

        val notification = builder
            .setContentTitle("Ludo Master Bubble Active (Room: $pairingCode)")
            .setContentText("Floating above Ludo King · Tap bubble to expand/collapse")
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Close Overlay", stopPending)
            .setOngoing(true)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= 34) {
                try {
                    startForeground(
                        1001,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    )
                } catch (_: Exception) {
                    startForeground(1001, notification)
                }
            } else {
                startForeground(1001, notification)
            }
        } catch (_: Exception) {
            // Never crash if notification or foreground service start is restricted by OEM battery saver
        }
    }

    private fun createFloatingOverlayView() {
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager

        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(20)
            y = dp(140)
        }
        layoutParams = params

        val root = FrameLayout(this)

        // 1. COLLAPSED BUBBLE VIEW (Compact Floating Badge)
        val collapsed = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(8), dp(12), dp(8))
            minimumWidth = dp(74)
            minimumHeight = dp(74)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F214141A"))
                setStroke(dp(2), Color.parseColor("#2BEE34"))
                cornerRadius = dp(37).toFloat()
            }
        }

        collapsedRoomDot = TextView(this).apply {
            text = "● $pairingCode"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 8.5f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
        }
        collapsed.addView(collapsedRoomDot)

        collapsedDiceText = TextView(this).apply {
            text = "🎲"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 28f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        collapsed.addView(collapsedDiceText)

        val tapHint = TextView(this).apply {
            text = "TAP"
            setTextColor(Color.parseColor("#888899"))
            textSize = 7.5f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
        }
        collapsed.addView(tapHint)

        // 2. EXPANDED HUD PANEL VIEW (Full Dice Readout + Minimize & Close Controls)
        val expanded = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            minimumWidth = dp(225)
            visibility = View.GONE
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F514141C"))
                setStroke(dp(2), Color.parseColor("#2BEE34"))
                cornerRadius = dp(22).toFloat()
            }
        }

        // Top Bar: Title + Minimize (—) + Close (✕)
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val headerTitle = TextView(this).apply {
            text = "LUDO OVERLAY"
            setTextColor(Color.WHITE)
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
        }
        headerRow.addView(headerTitle, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        // Minimize Button (—)
        val minimizeBtn = TextView(this).apply {
            text = " — "
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(8), dp(2), dp(8), dp(2))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#1D2E20"))
                setStroke(dp(1), Color.parseColor("#2BEE34"))
                cornerRadius = dp(8).toFloat()
            }
            setOnClickListener { setExpandedState(false) }
        }
        headerRow.addView(minimizeBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { rightMargin = dp(6) })

        // Close Button (✕)
        val closeBtn = TextView(this).apply {
            text = " ✕ "
            setTextColor(Color.parseColor("#FF6B6B"))
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(8), dp(2), dp(8), dp(2))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#2E1A1D"))
                setStroke(dp(1), Color.parseColor("#FF6B6B"))
                cornerRadius = dp(8).toFloat()
            }
            setOnClickListener { stopSelf() }
        }
        headerRow.addView(closeBtn)

        expanded.addView(headerRow)

        // Connection Status Line
        expandedStatusText = TextView(this).apply {
            text = "● LINKED · ROOM $pairingCode"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 10f
            typeface = Typeface.MONOSPACE
            setPadding(0, dp(4), 0, dp(8))
        }
        expanded.addView(expandedStatusText)

        // Center Dice Display (Visual Pip Face + Giant Number)
        val diceCenterRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(8), dp(8), dp(8))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#0D0D12"))
                setStroke(dp(1), Color.parseColor("#2A3B2C"))
                cornerRadius = dp(14).toFloat()
            }
        }

        val pipView = DicePipView(this)
        expandedPipView = pipView
        diceCenterRow.addView(pipView, LinearLayout.LayoutParams(dp(56), dp(56)).apply {
            rightMargin = dp(14)
        })

        expandedDiceText = TextView(this).apply {
            text = "—"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 44f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        diceCenterRow.addView(expandedDiceText)

        expanded.addView(diceCenterRow)

        // Meta & Action Row
        expandedMetaText = TextView(this).apply {
            text = "Waiting for dice roll from iPhone..."
            setTextColor(Color.parseColor("#AAAAbb"))
            textSize = 9.5f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
            setPadding(0, dp(6), 0, dp(6))
        }
        expanded.addView(expandedMetaText)

        val bottomBtnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        val collapseActionBtn = TextView(this).apply {
            text = "COLLAPSE"
            setTextColor(Color.BLACK)
            textSize = 10f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(5), dp(10), dp(5))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#2BEE34"))
                cornerRadius = dp(8).toFloat()
            }
            setOnClickListener { setExpandedState(false) }
        }
        bottomBtnRow.addView(collapseActionBtn, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            rightMargin = dp(6)
        })

        val reconnectActionBtn = TextView(this).apply {
            text = "RECONNECT"
            setTextColor(Color.WHITE)
            textSize = 10f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(5), dp(10), dp(5))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#252530"))
                setStroke(dp(1), Color.parseColor("#444455"))
                cornerRadius = dp(8).toFloat()
            }
            setOnClickListener { forceReconnect() }
        }
        bottomBtnRow.addView(reconnectActionBtn, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        expanded.addView(bottomBtnRow)

        root.addView(collapsed)
        root.addView(expanded)

        collapsedBubbleView = collapsed
        expandedPanelView = expanded
        rootBubbleContainer = root

        // Attach Drag + Tap-to-Expand / Tap-to-Collapse Gesture Handler
        val touchSlop = dp(8)
        val dragTouchListener = object : View.OnTouchListener {
            private var initialX = 0
            private var initialY = 0
            private var initialTouchX = 0f
            private var initialTouchY = 0f
            private var isDragging = false

            override fun onTouch(v: View, event: MotionEvent): Boolean {
                val p = layoutParams ?: return false
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        initialX = p.x
                        initialY = p.y
                        initialTouchX = event.rawX
                        initialTouchY = event.rawY
                        isDragging = false
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = (event.rawX - initialTouchX).toInt()
                        val dy = (event.rawY - initialTouchY).toInt()
                        if (abs(dx) > touchSlop || abs(dy) > touchSlop) {
                            isDragging = true
                        }
                        if (isDragging) {
                            val metrics = resources.displayMetrics
                            p.x = (initialX + dx).coerceIn(0, (metrics.widthPixels - dp(70)).coerceAtLeast(10))
                            p.y = (initialY + dy).coerceIn(0, (metrics.heightPixels - dp(90)).coerceAtLeast(10))
                            try {
                                windowManager?.updateViewLayout(rootBubbleContainer, p)
                            } catch (_: Exception) {
                            }
                        }
                        return true
                    }
                    MotionEvent.ACTION_UP -> {
                        if (!isDragging) {
                            // Single tap toggles Expand / Collapse!
                            setExpandedState(!isExpanded)
                        }
                        return true
                    }
                }
                return false
            }
        }

        collapsed.setOnTouchListener(dragTouchListener)
        expanded.setOnTouchListener(dragTouchListener)
        diceCenterRow.setOnTouchListener(dragTouchListener)

        try {
            windowManager?.addView(root, params)
        } catch (_: Exception) {
            rootBubbleContainer = null
        }
    }

    private fun setExpandedState(expand: Boolean) {
        mainHandler.post {
            isExpanded = expand
            if (expand) {
                collapsedBubbleView?.visibility = View.GONE
                expandedPanelView?.visibility = View.VISIBLE
            } else {
                expandedPanelView?.visibility = View.GONE
                collapsedBubbleView?.visibility = View.VISIBLE
            }
            try {
                layoutParams?.let { windowManager?.updateViewLayout(rootBubbleContainer, it) }
            } catch (_: Exception) {
            }
        }
    }

    private fun updateDiceOnUI(value: Int, seq: Int, mode: String) {
        if (value !in 1..6) return
        currentDiceValue = value

        try {
            getSharedPreferences("ludo_overlay_prefs", Context.MODE_PRIVATE)
                .edit()
                .putInt("last_dice_value", value)
                .putInt("last_dice_seq", seq)
                .putString("last_dice_mode", mode)
                .putLong("last_dice_time", System.currentTimeMillis())
                .apply()
        } catch (_: Exception) {
        }

        mainHandler.post {
            collapsedDiceText?.text = value.toString()
            collapsedDiceText?.setTextColor(Color.WHITE)

            expandedDiceText?.text = value.toString()
            expandedDiceText?.setTextColor(Color.WHITE)
            expandedPipView?.diceValue = value
            expandedMetaText?.text = "SEQ #$seq · $mode · ACK SENT"
            expandedMetaText?.setTextColor(Color.parseColor("#2BEE34"))

            val activeView = if (isExpanded) expandedDiceText else collapsedDiceText
            activeView?.animate()?.scaleX(1.35f)?.scaleY(1.35f)?.setDuration(130)?.withEndAction {
                activeView.animate()?.scaleX(1.0f)?.scaleY(1.0f)?.setDuration(130)?.start()
                collapsedDiceText?.setTextColor(Color.parseColor("#2BEE34"))
                expandedDiceText?.setTextColor(Color.parseColor("#2BEE34"))
            }?.start()
        }
    }

    private fun updateConnectionUI(statusLabel: String, isLinked: Boolean) {
        try {
            getSharedPreferences("ludo_overlay_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("last_conn_status", statusLabel)
                .putBoolean("last_conn_linked", isLinked)
                .apply()
        } catch (_: Exception) {
        }

        mainHandler.post {
            val color = if (isLinked) Color.parseColor("#2BEE34") else Color.parseColor("#FFB020")
            collapsedRoomDot?.text = "● $pairingCode"
            collapsedRoomDot?.setTextColor(color)
            expandedStatusText?.text = statusLabel
            expandedStatusText?.setTextColor(color)
        }
    }

    private fun forceReconnect() {
        updateConnectionUI("Reconnecting Room $pairingCode...", false)
        Thread {
            try {
                wsSocket?.close()
            } catch (_: Exception) {
            }
        }.start()
    }

    private fun startNetworkEngines() {
        // Engine 1: Persistent RFC-6455 TLS WebSocket Thread
        Thread {
            while (isServiceRunning.get()) {
                try {
                    runWebSocketSession()
                } catch (_: Exception) {
                }
                if (isServiceRunning.get()) {
                    try {
                        Thread.sleep(2500)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            }
        }.start()

        // Engine 2: Concurrent Fast HTTP Sync & Presence Thread (1.5s interval)
        Thread {
            while (isServiceRunning.get()) {
                try {
                    pollHttpRoomStatus()
                } catch (_: Exception) {
                }
                if (isServiceRunning.get()) {
                    try {
                        Thread.sleep(1500)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            }
        }.start()
    }

    private fun pollHttpRoomStatus() {
        val urlStr = "$serverUrl/api/link/status/$pairingCode?role=receiver&deviceId=$deviceId&deviceName=OnePlus+Overlay"
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 4000
            readTimeout = 4000
        }
        try {
            if (conn.responseCode == 200) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val controllerOnline = json.optBoolean("controllerConnected", false)
                if (controllerOnline) {
                    updateConnectionUI("● LINKED · ROOM $pairingCode", true)
                } else {
                    updateConnectionUI("● ROOM $pairingCode · WAITING IPHONE", false)
                }

                val lastMsg = json.optJSONObject("lastMessage")
                if (lastMsg != null) {
                    handleIncomingDiceJson(lastMsg)
                }
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun handleIncomingDiceJson(json: JSONObject) {
        val value = json.optInt("value", 0)
        val seq = json.optInt("seq", 1)
        val msgId = json.optString("msgId", "msg-$seq")
        val mode = json.optString("mode", "MANUAL")

        if (value !in 1..6) return
        if (seq <= lastReceivedSeq && seq != 0) return

        lastReceivedSeq = seq
        updateDiceOnUI(value, seq, mode)
        triggerVibration()
        sendAck(seq, msgId)
    }

    private fun sendAck(seq: Int, msgId: String) {
        val ackJson = JSONObject().apply {
            put("type", "DICE_ACK")
            put("code", pairingCode)
            put("seq", seq)
            put("msgId", msgId)
            put("receivedAt", System.currentTimeMillis())
            put("receiverDeviceId", deviceId)
            put("receiverDeviceName", "OnePlus Overlay")
        }

        // 1. Send over WebSocket if open
        Thread {
            try {
                wsOut?.let { sendWsTextFrame(it, ackJson.toString()) }
            } catch (_: Exception) {
            }

            // 2. Also POST to /api/link/ack to guarantee delivery confirmation
            try {
                val conn = (URL("$serverUrl/api/link/ack").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 4000
                    readTimeout = 4000
                    setRequestProperty("Content-Type", "application/json")
                }
                val wrapper = JSONObject().apply {
                    put("code", pairingCode)
                    put("ack", ackJson)
                }
                conn.outputStream.use {
                    it.write(wrapper.toString().toByteArray(StandardCharsets.UTF_8))
                }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {
            }
        }.start()
    }

    /**
     * Pure Android SDK RFC-6455 TLS WebSocket Client for real-time sub-50ms dice reception.
     */
    private fun runWebSocketSession() {
        val uri = URI(serverUrl)
        val host = uri.host ?: return
        val isSecure = uri.scheme.equals("https", ignoreCase = true)
        val port = if (uri.port != -1) uri.port else if (isSecure) 443 else 80

        val socket = if (isSecure) {
            val factory = SSLSocketFactory.getDefault() as SSLSocketFactory
            (factory.createSocket(host, port) as SSLSocket).apply {
                startHandshake()
            }
        } else {
            Socket(host, port)
        }

        socket.keepAlive = true
        wsSocket = socket

        val input = BufferedInputStream(socket.getInputStream())
        val output = BufferedOutputStream(socket.getOutputStream())
        wsOut = output

        val keyBytes = ByteArray(16)
        SecureRandom().nextBytes(keyBytes)
        val wsKey = Base64.encodeToString(keyBytes, Base64.NO_WRAP)

        val handshake = "GET /ws HTTP/1.1\r\n" +
            "Host: $host\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Key: $wsKey\r\n" +
            "Sec-WebSocket-Version: 13\r\n\r\n"

        output.write(handshake.toByteArray(StandardCharsets.UTF_8))
        output.flush()

        // Read HTTP 101 Switching Protocols headers
        val headerBuf = StringBuilder()
        while (true) {
            val b = input.read()
            if (b == -1) throw RuntimeException("EOF during WS handshake")
            headerBuf.append(b.toChar())
            if (headerBuf.endsWith("\r\n\r\n")) break
        }
        if (!headerBuf.toString().contains("101")) {
            throw RuntimeException("WS Upgrade rejected")
        }

        // Send JOIN frame
        val joinPayload = JSONObject().apply {
            put("type", "JOIN")
            put("code", pairingCode)
            put("role", "receiver")
            put("deviceId", deviceId)
            put("deviceName", "OnePlus Overlay")
        }
        sendWsTextFrame(output, joinPayload.toString())

        // Start heartbeat emitter for this socket
        Thread {
            while (isServiceRunning.get() && !socket.isClosed) {
                try {
                    Thread.sleep(12000)
                    val hb = JSONObject().apply { put("type", "HEARTBEAT") }
                    sendWsTextFrame(output, hb.toString())
                } catch (_: Exception) {
                    break
                }
            }
        }.start()

        // Read incoming RFC-6455 WebSocket frames
        while (isServiceRunning.get() && !socket.isClosed) {
            val b0 = input.read()
            val b1 = input.read()
            if (b0 == -1 || b1 == -1) break

            val opcode = b0 and 0x0F
            val isMasked = (b1 and 0x80) != 0
            var payloadLen = (b1 and 0x7F).toLong()

            if (payloadLen == 126L) {
                val hi = input.read()
                val lo = input.read()
                payloadLen = ((hi shl 8) or lo).toLong()
            } else if (payloadLen == 127L) {
                payloadLen = 0
                for (i in 0 until 8) {
                    payloadLen = (payloadLen shl 8) or (input.read().toLong() and 0xFF)
                }
            }

            val maskKey = ByteArray(4)
            if (isMasked) {
                readFully(input, maskKey)
            }

            val payload = ByteArray(payloadLen.toInt())
            readFully(input, payload)

            if (isMasked) {
                for (i in payload.indices) {
                    payload[i] = (payload[i].toInt() xor maskKey[i % 4].toInt()).toByte()
                }
            }

            if (opcode == 0x8) {
                // Close frame
                break
            } else if (opcode == 0x9) {
                // Ping -> Reply Pong
                sendWsControlFrame(output, 0xA, payload)
            } else if (opcode == 0x1) {
                // Text frame
                val text = String(payload, StandardCharsets.UTF_8)
                handleWsMessageText(output, text)
            }
        }
    }

    private fun handleWsMessageText(output: OutputStream, text: String) {
        try {
            val json = JSONObject(text)
            when (json.optString("type")) {
                "PEER_STATUS" -> {
                    val controllerConnected = json.optBoolean("controllerConnected", false)
                    if (controllerConnected) {
                        updateConnectionUI("● LINKED · ROOM $pairingCode", true)
                    } else {
                        updateConnectionUI("● ROOM $pairingCode · WAITING IPHONE", false)
                    }
                    val lastMsg = json.optJSONObject("lastMessage")
                    if (lastMsg != null) {
                        handleIncomingDiceJson(lastMsg)
                    }
                }
                "DICE_SELECT" -> {
                    handleIncomingDiceJson(json)
                }
                "TEST_PING" -> {
                    val pong = JSONObject().apply {
                        put("type", "TEST_PONG")
                        put("code", pairingCode)
                        put("timestamp", json.optLong("timestamp"))
                    }
                    sendWsTextFrame(output, pong.toString())
                }
            }
        } catch (_: Exception) {
        }
    }

    @Synchronized
    private fun sendWsTextFrame(out: OutputStream, text: String) {
        val data = text.toByteArray(StandardCharsets.UTF_8)
        sendWsControlFrame(out, 0x1, data)
    }

    @Synchronized
    private fun sendWsControlFrame(out: OutputStream, opcode: Int, data: ByteArray) {
        val frame = ByteArrayOutputStream()
        frame.write(0x80 or (opcode and 0x0F))

        val maskBit = 0x80
        when {
            data.size <= 125 -> {
                frame.write(maskBit or data.size)
            }
            data.size <= 65535 -> {
                frame.write(maskBit or 126)
                frame.write((data.size shr 8) and 0xFF)
                frame.write(data.size and 0xFF)
            }
            else -> {
                frame.write(maskBit or 127)
                val len = data.size.toLong()
                for (i in 7 downTo 0) {
                    frame.write(((len shr (i * 8)) and 0xFF).toInt())
                }
            }
        }

        val mask = ByteArray(4)
        SecureRandom().nextBytes(mask)
        frame.write(mask)

        val masked = ByteArray(data.size)
        for (i in data.indices) {
            masked[i] = (data[i].toInt() xor mask[i % 4].toInt()).toByte()
        }
        frame.write(masked)

        out.write(frame.toByteArray())
        out.flush()
    }

    private fun readFully(input: InputStream, buffer: ByteArray) {
        var offset = 0
        while (offset < buffer.size) {
            val read = input.read(buffer, offset, buffer.size - offset)
            if (read == -1) throw RuntimeException("Unexpected EOF")
            offset += read
        }
    }

    private fun triggerVibration() {
        mainHandler.post {
            try {
                rootBubbleContainer?.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            } catch (_: Exception) {
            }
        }
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    override fun onDestroy() {
        isServiceRunning.set(false)
        try {
            wsSocket?.close()
        } catch (_: Exception) {
        }
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }
        mainHandler.post {
            if (rootBubbleContainer != null) {
                try {
                    windowManager?.removeView(rootBubbleContainer)
                } catch (_: Exception) {
                }
                rootBubbleContainer = null
            }
        }
        super.onDestroy()
    }
}
