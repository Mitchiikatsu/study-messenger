import SimpleXChat

private func addresses(_ s: String) -> [String] { s.split(whereSeparator: { $0 == " " || $0 == "," }).map(String.init) }

/// New profiles use the group's own servers when the build names some (study/brand.properties).
/// Done once for each profile, so what people change later in Network & servers stays.
func useStudyServers() {
    let smp = addresses(StudyBrand.smpServers), xftp = addresses(StudyBrand.xftpServers)
    guard !(smp.isEmpty && xftp.isEmpty), let userId = ChatModel.shared.currentUser?.userId else { return }
    let done = StudyStore.userKey(userId) + (smp + xftp).joined(separator: " ")
    if StudyStore.shared.data.servers.contains(done) { return }
    Task {
        do {
            let next = withStudyServers(try await getUserServers(), smp, xftp)
            let (errors, _) = try await validateServers(userServers: next)
            guard ChatModel.shared.currentUser?.userId == userId, errors.isEmpty else { return logger.error("useStudyServers: not set") }
            try await setUserServers(userServers: next)
            await MainActor.run { StudyStore.shared.serversSet(done) }
        } catch {
            logger.error("useStudyServers: \(responseError(error))")
        }
    }
}

/// Adds `smp` and `xftp` servers, and turns off the other servers for each kind that was given.
func withStudyServers(_ all: [UserOperatorServers], _ smp: [String], _ xftp: [String]) -> [UserOperatorServers] {
    func known(_ old: [UserServer], _ new: [String]) -> [UserServer] {
        old.map { server in
            var s = server
            if new.contains(s.server) { s.enabled = true; s.deleted = false } else if !new.isEmpty { s.enabled = false }
            return s
        }
    }
    func missing(_ old: [UserServer], _ new: [String]) -> [UserServer] {
        new.filter { n in !old.contains { $0.server == n } }.map { UserServer(serverId: nil, server: $0, preset: false, tested: nil, enabled: true, deleted: false) }
    }
    let own = all.first { $0.operator == nil } ?? UserOperatorServers(operator: nil, smpServers: [], xftpServers: [], chatRelays: [])
    return (all.filter { $0.operator != nil } + [own]).map { group in
        var g = group
        g.smpServers = known(group.smpServers, smp)
        g.xftpServers = known(group.xftpServers, xftp)
        if group.operator == nil {
            g.smpServers += missing(group.smpServers, smp)
            g.xftpServers += missing(group.xftpServers, xftp)
        }
        return g
    }
}

/// The core puts SimpleX's own support contact in every new profile. They do not support this app, so it is hidden until someone connects to it.
func withoutPresetContact(_ chats: [ChatData]) -> [ChatData] {
    chats.filter {
        if case let .direct(contact) = $0.chatInfo { contact.activeConn != nil || contact.profile.displayName != "Ask SimpleX Team" } else { true }
    }
}
