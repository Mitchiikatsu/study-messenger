package chat.simplex.common.study

const val STUDY_REMINDER_MS = 60 * 60 * 1000L

/** Sets, or with a null time removes, a notification made by this device itself, so that it works without a connection. */
expect fun setStudyReminder(id: String, at: Long?, title: String)
