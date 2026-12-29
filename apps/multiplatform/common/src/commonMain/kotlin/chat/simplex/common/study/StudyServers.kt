package chat.simplex.common.study

import chat.simplex.common.BuildConfigCommon
import chat.simplex.common.model.*
import chat.simplex.common.platform.*
import chat.simplex.common.views.helpers.withLongRunningApi

private fun addresses(s: String) = s.split(' ', ',').filter { it.isNotBlank() }

/**
 * New profiles use the group's own servers when the build names some (study/brand.properties).
 * Done once for each profile, so what people change later in Network & servers stays.
 */
fun useStudyServers() {
  val smp = addresses(BuildConfigCommon.SMP_SERVERS)
  val xftp = addresses(BuildConfigCommon.XFTP_SERVERS)
  val userId = chatModel.currentUser.value?.userId
  if ((smp.isEmpty() && xftp.isEmpty()) || userId == null || chatModel.remoteHostId() != null) return
  val done = StudyStore.userKey(null, userId) + (smp + xftp).joinToString(" ")
  if (done in StudyStore.data.servers) return
  withLongRunningApi {
    val servers = chatController.getUserServers(null) ?: return@withLongRunningApi
    val next = withStudyServers(servers, smp, xftp)
    val errors = chatController.validateServers(null, next)?.first
    if (chatModel.currentUser.value?.userId == userId && errors?.isEmpty() == true && chatController.setUserServers(null, next)) StudyStore.serversSet(done)
    else Log.e(TAG, "useStudyServers: not set, $errors")
  }
}

/** Adds [smp] and [xftp] servers, and turns off the other servers for each kind that was given. */
fun withStudyServers(all: List<UserOperatorServers>, smp: List<String>, xftp: List<String>): List<UserOperatorServers> {
  fun ours(old: List<UserServer>, new: List<String>) =
    old.map { if (it.server in new) it.copy(enabled = true, deleted = false) else if (new.isEmpty()) it else it.copy(enabled = false) } +
        new.filter { n -> old.none { it.server == n } }.map { UserServer(remoteHostId = null, serverId = null, server = it, preset = false, enabled = true, deleted = false) }
  val own = all.find { it.operator == null } ?: UserOperatorServers(null, emptyList(), emptyList())
  return all.filter { it.operator != null }.map { it.copy(smpServers = ours(it.smpServers, smp).filter { s -> s.server !in smp || s.serverId != null }, xftpServers = ours(it.xftpServers, xftp).filter { s -> s.server !in xftp || s.serverId != null }) } +
      own.copy(smpServers = ours(own.smpServers, smp), xftpServers = ours(own.xftpServers, xftp))
}

/** The core puts SimpleX's own support contact in every new profile. They do not support this app, so it is hidden until someone connects to it. */
fun withoutPresetContact(chats: List<Chat>): List<Chat> = chats.filterNot {
  val info = it.chatInfo
  info is ChatInfo.Direct && info.contact.activeConn == null && info.contact.profile.displayName == "Ask SimpleX Team"
}
