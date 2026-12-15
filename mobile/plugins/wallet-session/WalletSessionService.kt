package com.jatinvats.returndesk

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.facebook.react.bridge.Promise

/** Protect the user-initiated wallet handoff from cached-process eviction. No keys or transactions enter this service. */
class WalletSessionService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val timeout = Runnable { stopSelf() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      val manager = getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= 26) {
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Wallet confirmation", NotificationManager.IMPORTANCE_LOW))
      }
      val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
      val notification = builder
        .setSmallIcon(android.R.drawable.ic_lock_lock)
        .setContentTitle("Wallet confirmation in progress")
        .setContentText("Return Desk is keeping your wallet session open.")
        .setContentIntent(open)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      } else {
        startForeground(NOTIFICATION, notification)
      }
      handler.removeCallbacks(timeout)
      handler.postDelayed(timeout, 150_000L)
      pendingStart?.resolve(null)
      pendingStart = null
    } catch (error: Exception) {
      pendingStart?.reject("wallet-session-start", "Could not keep the wallet session open.", error)
      pendingStart = null
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int) { stopSelf() }
  override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }

  override fun onDestroy() {
    handler.removeCallbacks(timeout)
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  companion object {
    private const val CHANNEL = "return-desk-wallet"
    private const val NOTIFICATION = 4107
    @Volatile private var pendingStart: Promise? = null

    fun begin(context: Context, promise: Promise) {
      pendingStart = promise
      try {
        val intent = Intent(context, WalletSessionService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      } catch (error: Exception) {
        pendingStart = null
        promise.reject("wallet-session-start", "Open Return Desk before starting a wallet request.", error)
      }
    }
  }
}
