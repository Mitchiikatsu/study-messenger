package chat.simplex.common.study

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import chat.simplex.common.platform.androidAppContext
import chat.simplex.common.views.helpers.generalGetString
import chat.simplex.res.*

private const val CHANNEL = "study_reminders"

private fun intent(id: String, title: String) = PendingIntent.getBroadcast(
  androidAppContext, id.hashCode(),
  Intent(androidAppContext, StudyReminderReceiver::class.java).putExtra("id", id).putExtra("title", title),
  PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
)

// Inexact on purpose: exact alarms need another permission, and a few minutes do not matter an hour before a deadline.
actual fun setStudyReminder(id: String, at: Long?, title: String) {
  val alarms = androidAppContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
  if (at == null) alarms.cancel(intent(id, title)) else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(id, title))
}

/** Alarms are lost when the phone restarts, so they are set again then. */
class StudyReminderReceiver: BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
      StudyStore.pendingReminders().forEach { (id, item) -> setStudyReminder(id, item.at - STUDY_REMINDER_MS, item.title) }
      return
    }
    if (android.os.Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    val title = intent.getStringExtra("title") ?: return
    val id = intent.getStringExtra("id") ?: return
    val manager = NotificationManagerCompat.from(context)
    manager.createNotificationChannel(NotificationChannel(CHANNEL, generalGetString(MR.strings.study_reminders_channel), NotificationManager.IMPORTANCE_HIGH))
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
    manager.notify(id.hashCode(), NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(context.resources.getIdentifier("ntf_icon", "drawable", context.packageName))
      .setContentTitle(generalGetString(MR.strings.study_reminder_title))
      .setContentText(title)
      // the deadline's name stays hidden on a locked screen
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
      .setAutoCancel(true)
      .build())
  }
}
