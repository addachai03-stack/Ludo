package com.ludomaster.controller

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * MainActivity for Ludo Master Companion (Universal Android 8–15+ Edition)
 * - Works immediately in In-App Live Dice Receiver Mode WITHOUT requiring optional permissions.
 * - Explains why each optional permission (Overlay, Notifications, Battery Keep-Alive) is needed
 *   before requesting it, and never crashes if any optional permission is denied.
 * - Supports OnePlus, Samsung, Xiaomi/Redmi, Vivo, Oppo, Realme, Motorola, and Google Pixel.
 */
class MainActivity : Activity() {

    private val OVERLAY_PERMISSION_REQ_CODE = 1234
    private val NOTIFICATION_PERMISSION_REQ_CODE = 1235
    private val DEFAULT_SERVER_URL = "https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app"
    private val DEFAULT_ROOM_CODE = "UXME8K"

    private val uiHandler = Handler(Looper.getMainLooper())
    private lateinit var prefs: SharedPreferences

    // In-App Live Dice HUD Views
    private lateinit var inAppDicePipView: DicePipView
    private lateinit var inAppDiceNumberText: TextView
    private lateinit var inAppDiceMetaText: TextView
    private lateinit var inAppConnectionText: TextView

    // Permission Status Views
    private lateinit var overlayPermBadge: TextView
    private lateinit var grantOverlayBtn: Button
    private lateinit var notifPermBadge: TextView
    private lateinit var grantNotifBtn: Button
    private lateinit var batteryBadge: TextView

    // Room & Control Views
    private lateinit var codeInput: EditText
    private lateinit var serverInput: EditText
    private lateinit var statusText: TextView

    private val hudPollRunnable = object : Runnable {
        override fun run() {
            syncInAppHudFromPrefs()
            uiHandler.postDelayed(this, 600)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        prefs = getSharedPreferences("ludo_overlay_prefs", Context.MODE_PRIVATE)
        var initialRoom = prefs.getString("room_code", DEFAULT_ROOM_CODE) ?: DEFAULT_ROOM_CODE
        val initialServer = prefs.getString("server_url", DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL

        // Deep link support (ludomaster://join?room=UXME8K)
        intent?.data?.let { uri ->
            val qRoom = uri.getQueryParameter("room") ?: uri.getQueryParameter("code")
            if (!qRoom.isNullOrBlank()) {
                initialRoom = qRoom.trim().uppercase()
                prefs.edit().putString("room_code", initialRoom).apply()
            }
        }

        val scrollView = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#141414"))
            isFillViewport = true
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#141414"))
            setPadding(dp(18), dp(24), dp(18), dp(28))
            gravity = Gravity.CENTER_HORIZONTAL
        }

        // App Title
        val title = TextView(this).apply {
            text = "LUDO MASTER COMPANION"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 21f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        root.addView(title)

        val subtitle = TextView(this).apply {
            text = "Universal Android 8–15 · In-App HUD & Optional Floating Bubble"
            setTextColor(Color.parseColor("#9999AA"))
            textSize = 11.5f
            gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, dp(16))
        }
        root.addView(subtitle)

        // ====================================================================
        // CARD 1: LIVE IN-APP DICE RECEIVER HUD (NO OPTIONAL PERMISSIONS NEEDED)
        // ====================================================================
        val hudCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = roundedBox("#18221A", "#2BEE34", dp(2), dp(16).toFloat())
            gravity = Gravity.CENTER_HORIZONTAL
        }

        inAppConnectionText = TextView(this).apply {
            text = "● IN-APP LIVE DICE DISPLAY (ROOM $initialRoom)"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 11f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
        }
        hudCard.addView(inAppConnectionText)

        val diceRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(6))
        }

        inAppDicePipView = DicePipView(this).apply {
            diceValue = 6
        }
        diceRow.addView(inAppDicePipView, LinearLayout.LayoutParams(dp(64), dp(64)).apply {
            rightMargin = dp(16)
        })

        inAppDiceNumberText = TextView(this).apply {
            text = "—"
            setTextColor(Color.WHITE)
            textSize = 44f
            typeface = Typeface.DEFAULT_BOLD
        }
        diceRow.addView(inAppDiceNumberText)

        hudCard.addView(diceRow)

        inAppDiceMetaText = TextView(this).apply {
            text = "Waiting for iPhone Controller dice selection..."
            setTextColor(Color.parseColor("#BBBBCC"))
            textSize = 11f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.CENTER
        }
        hudCard.addView(inAppDiceMetaText)

        root.addView(hudCard, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(14) })

        // ====================================================================
        // CARD 2: ROOM PAIRING & LAUNCH CONTROLS (IN-APP OR FLOATING OVERLAY)
        // ====================================================================
        val roomCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = roundedBox("#1C1C24", "#333340", dp(1), dp(16).toFloat())
        }

        val roomHeader = TextView(this).apply {
            text = "ROOM PAIRING CODE (DEFAULT: UXME8K)"
            setTextColor(Color.parseColor("#AAAAAA"))
            textSize = 11f
            typeface = Typeface.MONOSPACE
            setPadding(0, 0, 0, dp(6))
        }
        roomCard.addView(roomHeader)

        val codeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        codeInput = EditText(this).apply {
            setText(initialRoom)
            hint = "UXME8K"
            setHintTextColor(Color.parseColor("#555566"))
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 19f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = roundedBox("#121216", "#2BEE34", dp(1), dp(10).toFloat())
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }
        codeRow.addView(codeInput, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        val resetUxmeBtn = Button(this).apply {
            text = "UXME8K"
            textSize = 11f
            setTextColor(Color.parseColor("#2BEE34"))
            background = roundedBox("#18281A", "#2BEE34", dp(1), dp(10).toFloat())
            setOnClickListener {
                codeInput.setText(DEFAULT_ROOM_CODE)
                Toast.makeText(this@MainActivity, "Room reset to UXME8K", Toast.LENGTH_SHORT).show()
            }
        }
        codeRow.addView(resetUxmeBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { leftMargin = dp(8) })

        roomCard.addView(codeRow)

        val serverLabel = TextView(this).apply {
            text = "SERVER URL:"
            setTextColor(Color.parseColor("#777788"))
            textSize = 10f
            typeface = Typeface.MONOSPACE
            setPadding(0, dp(10), 0, dp(4))
        }
        roomCard.addView(serverLabel)

        serverInput = EditText(this).apply {
            setText(initialServer)
            setTextColor(Color.parseColor("#CCCCCC"))
            textSize = 11f
            setSingleLine(true)
            background = roundedBox("#121216", "#2A2A35", dp(1), dp(8).toFloat())
            setPadding(dp(10), dp(6), dp(10), dp(6))
        }
        roomCard.addView(serverInput)

        statusText = TextView(this).apply {
            text = "Choose Floating Bubble Mode or In-App Receiver Mode below:"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 11.5f
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(10))
        }
        roomCard.addView(statusText)

        // Button A: Start Floating Bubble (Explains & requests SYSTEM_ALERT_WINDOW if needed)
        val launchFloatingBtn = Button(this).apply {
            text = "LAUNCH FLOATING DICE BUBBLE (OVERLAY)"
            setTextColor(Color.BLACK)
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox("#2BEE34", "#2BEE34", dp(1), dp(12).toFloat())
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setOnClickListener { handleStartFloatingBubbleRequested() }
        }
        roomCard.addView(launchFloatingBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(8) })

        // Button B: Start In-App Receiver (Works WITHOUT Overlay Permission!)
        val launchInAppBtn = Button(this).apply {
            text = "START IN-APP RECEIVER (NO OVERLAY PERMISSION)"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox("#162818", "#2BEE34", dp(1), dp(12).toFloat())
            setPadding(dp(14), dp(11), dp(14), dp(11))
            setOnClickListener { startReceiverService(requireOverlay = false) }
        }
        roomCard.addView(launchInAppBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(8) })

        // Button C: Open Full Ludo Master Game in Browser
        val openGameBtn = Button(this).apply {
            text = "PLAY LUDO MASTER BOARD GAME"
            setTextColor(Color.WHITE)
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox("#242430", "#44445A", dp(1), dp(12).toFloat())
            setPadding(dp(14), dp(10), dp(14), dp(10))
            setOnClickListener { openLudoGameInBrowser() }
        }
        roomCard.addView(openGameBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(8) })

        // Button D: Stop Service
        val stopBtn = Button(this).apply {
            text = "STOP RECEIVER / CLOSE OVERLAY"
            setTextColor(Color.parseColor("#FF8888"))
            textSize = 11.5f
            background = roundedBox("#2A1C1C", "#663333", dp(1), dp(10).toFloat())
            setPadding(dp(12), dp(9), dp(12), dp(9))
            setOnClickListener { stopOverlay() }
        }
        roomCard.addView(stopBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        root.addView(roomCard, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(14) })

        // ====================================================================
        // CARD 3: OPTIONAL PERMISSIONS & OEM COMPATIBILITY CENTER
        // ====================================================================
        val permCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            background = roundedBox("#1C1C24", "#333340", dp(1), dp(16).toFloat())
        }

        val permTitle = TextView(this).apply {
            text = "OPTIONAL PERMISSIONS & DEVICE SETTINGS"
            setTextColor(Color.parseColor("#2BEE34"))
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dp(6))
        }
        permCard.addView(permTitle)

        // 1. Overlay Permission Row
        overlayPermBadge = TextView(this).apply {
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(4), 0, dp(2))
        }
        permCard.addView(overlayPermBadge)

        val overlayReason = TextView(this).apply {
            text = "Purpose: Needed ONLY if you want the floating dice bubble displayed on top of other apps."
            setTextColor(Color.parseColor("#AAAAAA"))
            textSize = 11f
            setPadding(0, 0, 0, dp(6))
        }
        permCard.addView(overlayReason)

        grantOverlayBtn = Button(this).apply {
            textSize = 11.5f
            typeface = Typeface.DEFAULT_BOLD
            setOnClickListener { showOverlayPermissionExplanationDialog(false) }
        }
        permCard.addView(grantOverlayBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(10) })

        // 2. Notification Permission Row (Android 13+)
        notifPermBadge = TextView(this).apply {
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(4), 0, dp(2))
        }
        permCard.addView(notifPermBadge)

        val notifReason = TextView(this).apply {
            text = "Purpose: Shows the active room status and quick 'Close Overlay' button in the notification bar."
            setTextColor(Color.parseColor("#AAAAAA"))
            textSize = 11f
            setPadding(0, 0, 0, dp(6))
        }
        permCard.addView(notifReason)

        grantNotifBtn = Button(this).apply {
            textSize = 11.5f
            typeface = Typeface.DEFAULT_BOLD
            setOnClickListener { showNotificationPermissionExplanationDialog() }
        }
        permCard.addView(grantNotifBtn, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { bottomMargin = dp(10) })

        // 3. Battery Optimization / Background Keep-Alive Row
        batteryBadge = TextView(this).apply {
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(4), 0, dp(2))
        }
        permCard.addView(batteryBadge)

        val batteryReason = TextView(this).apply {
            text = "Purpose: Prevents OnePlus, Samsung, Xiaomi, Vivo, Oppo & Realme battery savers from pausing the live WebSocket connection."
            setTextColor(Color.parseColor("#AAAAAA"))
            textSize = 11f
            setPadding(0, 0, 0, dp(6))
        }
        permCard.addView(batteryReason)

        val batteryBtn = Button(this).apply {
            text = "OPEN BATTERY & APP INFO SETTINGS"
            textSize = 11.5f
            setTextColor(Color.WHITE)
            background = roundedBox("#242430", "#44445A", dp(1), dp(10).toFloat())
            setOnClickListener { showBatteryOptimizationExplanationDialog() }
        }
        permCard.addView(batteryBtn)

        val oemHelpText = TextView(this).apply {
            text = "Android 13/14/15 Tip (OnePlus / Samsung / Xiaomi / Vivo / Oppo / Pixel):\nIf 'Display over other apps' is greyed out after installing via APK, open Android Settings → Apps → Ludo Master Overlay → tap the ⋮ menu (top-right) → tap 'Allow restricted settings'."
            setTextColor(Color.parseColor("#9999AA"))
            textSize = 10.5f
            setPadding(0, dp(12), 0, 0)
        }
        permCard.addView(oemHelpText)

        root.addView(permCard, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ))

        scrollView.addView(root)
        setContentView(scrollView)

        refreshPermissionUI()
        syncInAppHudFromPrefs()
    }

    override fun onResume() {
        super.onResume()
        refreshPermissionUI()
        uiHandler.post(hudPollRunnable)
    }

    override fun onPause() {
        super.onPause()
        uiHandler.removeCallbacks(hudPollRunnable)
    }

    private fun syncInAppHudFromPrefs() {
        val lastVal = prefs.getInt("last_dice_value", 0)
        val lastSeq = prefs.getInt("last_dice_seq", 0)
        val lastMode = prefs.getString("last_dice_mode", "MANUAL") ?: "MANUAL"
        val connStatus = prefs.getString("last_conn_status", null)
        val connLinked = prefs.getBoolean("last_conn_linked", false)

        if (!connStatus.isNullOrBlank()) {
            inAppConnectionText.text = connStatus
            inAppConnectionText.setTextColor(
                if (connLinked) Color.parseColor("#2BEE34") else Color.parseColor("#FFB020")
            )
        }

        if (lastVal in 1..6) {
            inAppDicePipView.diceValue = lastVal
            inAppDiceNumberText.text = lastVal.toString()
            inAppDiceNumberText.setTextColor(Color.parseColor("#2BEE34"))
            inAppDiceMetaText.text = "RECEIVED DICE [$lastVal] · SEQ #$lastSeq · $lastMode · ACK SENT"
            inAppDiceMetaText.setTextColor(Color.parseColor("#2BEE34"))
        }
    }

    private fun hasOverlayPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else {
            true
        }
    }

    private fun hasNotificationPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= 33) {
            try {
                checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED
            } catch (_: Exception) {
                true
            }
        } else {
            true
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                pm?.isIgnoringBatteryOptimizations(packageName) == true
            } catch (_: Exception) {
                false
            }
        } else {
            true
        }
    }

    private fun refreshPermissionUI() {
        // 1. Overlay Permission Status
        if (hasOverlayPermission()) {
            overlayPermBadge.text = "✓ Overlay Permission: GRANTED"
            overlayPermBadge.setTextColor(Color.parseColor("#2BEE34"))
            grantOverlayBtn.text = "✓ OVERLAY ENABLED (TAP TO REVIEW IN SETTINGS)"
            grantOverlayBtn.setTextColor(Color.parseColor("#2BEE34"))
            grantOverlayBtn.background = roundedBox("#162818", "#2BEE34", dp(1), dp(10).toFloat())
        } else {
            overlayPermBadge.text = "○ Overlay Permission: NOT ENABLED (Optional)"
            overlayPermBadge.setTextColor(Color.parseColor("#FFB020"))
            grantOverlayBtn.text = "ENABLE 'DISPLAY OVER OTHER APPS' (OPTIONAL)"
            grantOverlayBtn.setTextColor(Color.BLACK)
            grantOverlayBtn.background = roundedBox("#FFB020", "#FFB020", dp(1), dp(10).toFloat())
        }

        // 2. Notification Permission Status
        if (hasNotificationPermission()) {
            notifPermBadge.text = "✓ Notification Permission: GRANTED"
            notifPermBadge.setTextColor(Color.parseColor("#2BEE34"))
            grantNotifBtn.text = "✓ NOTIFICATIONS ENABLED"
            grantNotifBtn.setTextColor(Color.parseColor("#2BEE34"))
            grantNotifBtn.background = roundedBox("#162818", "#2BEE34", dp(1), dp(10).toFloat())
        } else {
            notifPermBadge.text = "○ Notification Permission: NOT ENABLED (Optional)"
            notifPermBadge.setTextColor(Color.parseColor("#FFB020"))
            grantNotifBtn.text = "ENABLE STATUS NOTIFICATIONS (ANDROID 13+)"
            grantNotifBtn.setTextColor(Color.WHITE)
            grantNotifBtn.background = roundedBox("#242430", "#FFB020", dp(1), dp(10).toFloat())
        }

        // 3. Battery Status
        if (isIgnoringBatteryOptimizations()) {
            batteryBadge.text = "✓ Background Keep-Alive: UNRESTRICTED"
            batteryBadge.setTextColor(Color.parseColor("#2BEE34"))
        } else {
            batteryBadge.text = "○ Background Keep-Alive: STANDARD (Tap below if connection drops)"
            batteryBadge.setTextColor(Color.parseColor("#CCCCCC"))
        }
    }

    private fun showOverlayPermissionExplanationDialog(launchAfterGrant: Boolean) {
        AlertDialog.Builder(this)
            .setTitle("Why Overlay Permission Is Needed")
            .setMessage(
                "Ludo Master uses 'Display over other apps' (SYSTEM_ALERT_WINDOW) ONLY to show the movable floating dice bubble on top of another game.\n\n" +
                "• If you grant it: The compact dice bubble floats on screen.\n" +
                "• If you deny or skip it: You can still use the Live In-App Dice Receiver right inside this screen without any crash."
            )
            .setPositiveButton("Open Android Settings") { _, _ ->
                openOverlayPermissionSettings()
            }
            .setNeutralButton("Use In-App Mode Instead") { _, _ ->
                startReceiverService(requireOverlay = false)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showNotificationPermissionExplanationDialog() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (hasNotificationPermission()) {
                Toast.makeText(this, "Notifications are already enabled.", Toast.LENGTH_SHORT).show()
                return
            }
            AlertDialog.Builder(this)
                .setTitle("Why Notification Permission Is Needed")
                .setMessage(
                    "Android 13+ uses POST_NOTIFICATIONS to show the active room status and a quick 'Close Overlay' button in your notification shade while the receiver service is running.\n\n" +
                    "If denied, the receiver and floating bubble will still work normally."
                )
                .setPositiveButton("Allow Notifications") { _, _ ->
                    try {
                        requestPermissions(
                            arrayOf("android.permission.POST_NOTIFICATIONS"),
                            NOTIFICATION_PERMISSION_REQ_CODE
                        )
                    } catch (_: Exception) {
                        openAppDetailsSettings()
                    }
                }
                .setNegativeButton("Skip", null)
                .show()
        } else {
            Toast.makeText(this, "Enabled automatically on Android 8–12.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showBatteryOptimizationExplanationDialog() {
        AlertDialog.Builder(this)
            .setTitle("Background Connection Keep-Alive")
            .setMessage(
                "Phones from OnePlus, Samsung, Xiaomi/Redmi, Vivo, Oppo, and Realme may pause background WebSocket connections when switching apps.\n\n" +
                "In the next screen, select 'Battery' → 'Unrestricted' (or 'Don't optimize') for Ludo Master Overlay."
            )
            .setPositiveButton("Open App Settings") { _, _ ->
                openAppDetailsSettings()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun openOverlayPermissionSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                startActivityForResult(intent, OVERLAY_PERMISSION_REQ_CODE)
            } catch (_: Exception) {
                try {
                    startActivityForResult(
                        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
                        OVERLAY_PERMISSION_REQ_CODE
                    )
                } catch (_: Exception) {
                    openAppDetailsSettings()
                }
            }
        }
    }

    private fun openAppDetailsSettings() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
        } catch (_: Exception) {
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS))
            } catch (_: Exception) {
            }
        }
    }

    private fun openLudoGameInBrowser() {
        val code = codeInput.text.toString().trim().uppercase().ifEmpty { DEFAULT_ROOM_CODE }
        val serverUrl = serverInput.text.toString().trim().ifEmpty { DEFAULT_SERVER_URL }.trimEnd('/')
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("$serverUrl/?match=$code"))
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "Could not open browser", Toast.LENGTH_SHORT).show()
        }
    }

    private fun handleStartFloatingBubbleRequested() {
        if (!hasOverlayPermission()) {
            showOverlayPermissionExplanationDialog(launchAfterGrant = true)
            return
        }
        startReceiverService(requireOverlay = true)
    }

    private fun startReceiverService(requireOverlay: Boolean) {
        val code = codeInput.text.toString().trim().uppercase().ifEmpty { DEFAULT_ROOM_CODE }
        val serverUrl = serverInput.text.toString().trim().ifEmpty { DEFAULT_SERVER_URL }

        if (code.length < 4) {
            Toast.makeText(this, "Room code must be 4-8 characters (e.g. UXME8K)", Toast.LENGTH_SHORT).show()
            return
        }

        prefs.edit()
            .putString("room_code", code)
            .putString("server_url", serverUrl)
            .apply()

        val intent = Intent(this, OverlayService::class.java).apply {
            action = "ACTION_START_OVERLAY"
            putExtra("PAIRING_CODE", code)
            putExtra("SERVER_URL", serverUrl)
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (_: Exception) {
            try {
                startService(intent)
            } catch (_: Exception) {
            }
        }

        if (requireOverlay && hasOverlayPermission()) {
            statusText.text = "✓ Floating Bubble Active (Room: $code)! Switch to your game now."
            statusText.setTextColor(Color.parseColor("#2BEE34"))
            Toast.makeText(this, "Floating Dice Bubble Active (Room $code)!", Toast.LENGTH_LONG).show()
        } else {
            statusText.text = "✓ In-App Live Receiver Active (Room: $code)! Dice rolls will appear above."
            statusText.setTextColor(Color.parseColor("#2BEE34"))
            Toast.makeText(this, "In-App Receiver Active for Room $code!", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        refreshPermissionUI()
        if (requestCode == NOTIFICATION_PERMISSION_REQ_CODE) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (granted) {
                Toast.makeText(this, "Status notifications enabled!", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(
                    this,
                    "Notification permission skipped. App continues to work normally.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        refreshPermissionUI()
        if (requestCode == OVERLAY_PERMISSION_REQ_CODE) {
            if (hasOverlayPermission()) {
                startReceiverService(requireOverlay = true)
            } else {
                statusText.text = "Overlay permission not granted — using In-App Live Receiver Mode instead."
                statusText.setTextColor(Color.parseColor("#FFB020"))
                startReceiverService(requireOverlay = false)
            }
        }
    }

    private fun stopOverlay() {
        try {
            stopService(Intent(this, OverlayService::class.java))
        } catch (_: Exception) {
        }
        statusText.text = "Receiver & Floating Overlay Stopped."
        statusText.setTextColor(Color.parseColor("#CCCCCC"))
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    private fun roundedBox(bgHex: String, strokeHex: String, strokePx: Int, radiusPx: Float): GradientDrawable {
        return GradientDrawable().apply {
            setColor(Color.parseColor(bgHex))
            setStroke(strokePx, Color.parseColor(strokeHex))
            cornerRadius = radiusPx
        }
    }
}
