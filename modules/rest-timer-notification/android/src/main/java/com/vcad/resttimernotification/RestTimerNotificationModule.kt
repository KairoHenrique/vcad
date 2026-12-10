package com.vcad.resttimernotification

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RestTimerNotificationModule : Module() {
  companion object {
    private const val CHANNEL_ID = "vcad-rest-timer-live"
    private const val NOTIFICATION_ID = 42091
  }

  override fun definition() = ModuleDefinition {
    Name("RestTimerNotification")

    Function("showCountdown") { title: String, body: String, endsAtMs: Double, paused: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      ensureChannel(context)

      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val contentIntent = launchIntent?.let {
        PendingIntent.getActivity(
          context,
          NOTIFICATION_ID,
          it,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      }

      val smallIcon = context.resources.getIdentifier(
        "notification_icon",
        "drawable",
        context.packageName
      ).takeIf { it != 0 } ?: context.applicationInfo.icon

      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(smallIcon)
        .setContentTitle(title)
        .setContentText(body)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setCategory(NotificationCompat.CATEGORY_PROGRESS)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setPriority(NotificationCompat.PRIORITY_LOW)

      if (contentIntent != null) {
        builder.setContentIntent(contentIntent)
      }

      val targetMs = endsAtMs.toLong()
      val remainingMs = targetMs - System.currentTimeMillis()
      if (!paused && remainingMs > 0L) {
        builder
          .setWhen(targetMs)
          .setShowWhen(true)
          .setUsesChronometer(true)
          .setChronometerCountDown(true)
          .setTimeoutAfter(remainingMs + 500L)
      } else {
        builder
          .setShowWhen(false)
          .setUsesChronometer(false)
      }

      try {
        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
        true
      } catch (_: SecurityException) {
        false
      }
    }

    Function("dismiss") {
      val context = appContext.reactContext ?: return@Function
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Cronômetro ao vivo",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Contagem regressiva de descanso em tempo real"
          setSound(null, null)
          enableVibration(false)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
      }
    }
  }
}
