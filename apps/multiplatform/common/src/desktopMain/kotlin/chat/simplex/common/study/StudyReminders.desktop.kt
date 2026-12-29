package chat.simplex.common.study

import chat.simplex.common.platform.ntfManager
import chat.simplex.common.views.helpers.generalGetString
import chat.simplex.res.*
import kotlinx.coroutines.*

private val pending = mutableMapOf<String, Job>()

// On a computer reminders only live as long as the app does
actual fun setStudyReminder(id: String, at: Long?, title: String) {
  pending.remove(id)?.cancel()
  if (at == null) return
  pending[id] = CoroutineScope(Dispatchers.Default).launch {
    delay((at - System.currentTimeMillis()).coerceAtLeast(0))
    ntfManager.showMessage(generalGetString(MR.strings.study_reminder_title), title)
  }
}
