import {join} from "node:path"
import {api, bot} from "simplex-chat"
import type {T} from "@simplex-chat/types"
import {Engine, type From, type Out} from "./engine.ts"
import {load, save} from "./store.ts"

export interface Config {dir: string, name: string, tz: string, key?: string | undefined, quizMs?: number}

const MODERATORS = new Set(["moderator", "admin", "owner"])
// Only make sense when they were just sent: not replayed when the bot was offline.
const LIVE = new Set(["timer", "in", "out", "a", "flip", "again", "hard", "good", "easy", "review", "quiz", "link"])
const LIVE_MS = 2 * 60_000

const c = (label: string, keyword: string, params?: string): T.ChatBotCommand => ({type: "command", label, keyword, ...(params ? {params} : {})}) as T.ChatBotCommand
const menu = (label: string, commands: T.ChatBotCommand[]): T.ChatBotCommand => ({type: "menu", label, commands}) as T.ChatBotCommand

export const MENU: T.ChatBotCommand[] = [
  c("Study room", "room"),
  menu("Timer", [c("Show", "timer"), c("Start", "timer start"), c("Join", "timer join"), c("Pause", "timer pause"), c("Resume", "timer resume"), c("Stop", "timer stop")]),
  menu("Flashcards", [c("Decks", "deck"), c("Review a deck", "review", "<deck>"), c("Add a card", "card", "<deck> | <front> | <back>"), c("Quiz", "quiz", "<deck>")]),
  menu("Deadlines", [c("Show", "due"), c("Add", "due", "<YYYY-MM-DD> <HH:MM> <title>")]),
  menu("Notes and questions", [c("Notes", "notes"), c("Add a note", "note", "<text>"), c("Questions", "questions"), c("Park a question", "ask", "<text>")]),
  c("I'm studying", "in"), c("I'm done", "out"), c("My stats", "stats"), c("Help", "help"),
]

export interface Running {address: string, stop: () => Promise<void>}

export async function start(cfg: Config): Promise<Running> {
  const file = join(cfg.dir, "study.json")
  const engine = new Engine(load(file), {tz: cfg.tz, random: Math.random, ...(cfg.quizMs ? {quizMs: cfg.quizMs} : {})})
  let chat!: api.ChatApi

  // one thing at a time, so messages go out in order
  let queue = Promise.resolve()
  const enqueue = (work: () => Promise<void>) => {
    queue = queue.then(work).catch(e => console.error("study bot:", e instanceof Error ? e.message : e))
    return queue
  }

  async function deliver(outs: Out[], item?: T.AChatItem) {
    if (outs.length) save(file, engine.state)
    for (const o of outs) {
      const [type, id] = "group" in o.to ? ["group", o.to.group] as const : ["direct", o.to.contact] as const
      try {
        if ("ack" in o) {
          if (item) await chat.apiChatItemReaction(type as T.ChatType, id, item.chatItem.meta.itemId, true, {type: "emoji", emoji: "👍"} as T.MsgReaction)
        } else {
          // the SDK's types list only the message types it knows; the core accepts any
          await chat.apiSendMessages([type as T.ChatType, id], [{msgContent: o.content as unknown as T.MsgContent, mentions: {}}])
        }
      } catch (e) {
        console.error(`study bot: could not send to ${type} ${id}:`, e instanceof Error ? e.message : e)
      }
    }
  }

  function sender({chatInfo, chatItem}: T.AChatItem): From | undefined {
    if (chatItem.content.type !== "rcvMsgContent") return
    if (chatInfo.type === "direct") return {contact: chatInfo.contact.contactId, name: chatInfo.contact.profile.displayName}
    // groupChatScope: a private conversation between a member and the moderators
    if (chatInfo.type !== "group" || chatInfo.groupChatScope || chatItem.chatDir.type !== "groupRcv") return
    const m = chatItem.chatDir.groupMember
    return {group: chatInfo.groupInfo.groupId, member: m.memberId, name: m.memberProfile.displayName, moderator: MODERATORS.has(m.memberRole)}
  }

  async function onItem(item: T.AChatItem) {
    const from = sender(item)
    const content = item.chatItem.content
    if (!from || content.type !== "rcvMsgContent") return
    const text = content.msgContent.text ?? ""
    const cmd = /^\s*\/([a-z]+)/i.exec(text)?.[1]?.toLowerCase()
    if (!cmd) return
    if (LIVE.has(cmd) && Date.now() - Date.parse(item.chatItem.meta.itemTs) > LIVE_MS) return
    await deliver(engine.handle(from, text, Date.now()), item)
  }

  /** Command menu for the group, which only an owner can set. */
  async function offerMenu(g: T.GroupInfo) {
    if (g.membership.memberRole !== "owner" || g.groupProfile.groupPreferences?.commands?.length) return
    await chat.apiUpdateGroupProfile(g.groupId, {...g.groupProfile, groupPreferences: {...g.groupProfile.groupPreferences, commands: MENU}})
  }

  const [running, , address] = await bot.run({
    profile: {displayName: cfg.name, fullName: ""},
    dbOpts: {type: "sqlite", filePrefix: join(cfg.dir, "bot"), ...(cfg.key ? {encryptionKey: cfg.key} : {})},
    options: {
      addressSettings: {autoAccept: true, welcomeMessage: "Add me to your study group and make me a moderator. Then send /help there."},
      commands: MENU, logContacts: false,
    },
    events: {
      newChatItems: ({chatItems}) => { for (const i of chatItems) void enqueue(() => onItem(i)) },
      receivedGroupInvitation: ({groupInfo}) => { void enqueue(async () => { await chat.apiJoinGroup(groupInfo.groupId) }) },
      userJoinedGroup: ({groupInfo}) => { void enqueue(async () => {
        const ok = MODERATORS.has(groupInfo.membership.memberRole)
        await deliver([{to: {group: groupInfo.groupId}, content: {type: "text",
          text: `Hi, I'm the study bot. Send /help to see what I do.\nI run on a group member's computer and receive all messages here, but I only store study data.${ok ? "" : "\nPlease make me a moderator, so study apps can show my timers and cards."}`}}])
        await offerMenu(groupInfo)
      }) },
      memberRole: ({groupInfo}) => { void enqueue(() => offerMenu(groupInfo)) },
    },
  })
  chat = running
  const timer = setInterval(() => void enqueue(() => deliver(engine.tick(Date.now()))), 1000)
  const link = address && (address.connLinkContact.connShortLink || address.connLinkContact.connFullLink)
  return {
    address: link ?? "",
    stop: async () => {
      clearInterval(timer)
      await queue
      save(file, engine.state)
      await chat.stopChat()
      await chat.close()
    },
  }
}
