// The real bot and two real SimpleX clients in one group, over SimpleX's public servers. Run: npm run e2e
// The clients use the unmodified core that the official apps use, so what they receive is what those apps receive.
import assert from "node:assert/strict"
import {mkdirSync, mkdtempSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {api, core} from "simplex-chat"
import type {T} from "@simplex-chat/types"
import {start} from "../src/bot.ts"
import {parse} from "../src/protocol.ts"

const dir = mkdtempSync(join(tmpdir(), "study-e2e-"))
const t0 = Date.now()
const log = (s: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s ${s}`)
type Got = {text: string, content: any, group: boolean}

async function client(name: string) {
  const chat = await api.ChatApi.init({type: "sqlite", filePrefix: join(dir, name)}, core.MigrationConfirmation.YesUp)
  const got: Got[] = []
  const events: string[] = []
  const seen: Record<string, any> = {}
  chat.onAny(e => { events.push(e.type); seen[e.type] = e })
  chat.on("newChatItems", ({chatItems}) => {
    for (const {chatInfo, chatItem} of chatItems) if (chatItem.content.type === "rcvMsgContent") {
      const content = chatItem.content.msgContent as any
      got.push({text: content.text, content, group: chatInfo.type === "group"})
    }
  })
  const user = await chat.apiCreateActiveUser({displayName: name, fullName: ""})
  await chat.startChat()
  const until = async <X>(what: string, f: () => X | undefined | false, ms = 60_000): Promise<X> => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 100))) { const x = f(); if (x) return x }
    throw new Error(`${name}: no ${what}; events: ${[...new Set(events)].join(", ")}; last text: ${got.at(-1)?.text}`)
  }
  const message = (re: RegExp) => until(`message ${re}`, () => { const i = got.findIndex(m => re.test(m.text)); return i >= 0 && got.splice(i, 1)[0] })
  return {chat, user, got, seen, until, message, close: async () => { await chat.stopChat(); await chat.close() }}
}

let failed = false
const open: {close: () => Promise<void>}[] = []
try {
  mkdirSync(join(dir, "bot"))
  const [bot, alice, ben] = await Promise.all([start({dir: join(dir, "bot"), name: "Study bot", tz: "UTC", quizMs: 12_000}), client("alice"), client("ben")])
  open.push(alice, ben, {close: bot.stop})
  log("bot and two clients started")

  await alice.chat.apiConnectActiveUser(bot.address)
  const contact = await alice.until("bot contact", () => alice.seen.contactConnected?.contact as T.Contact)
  assert.equal(contact.profile.peerType, "bot")
  const group = await alice.chat.apiNewGroup(alice.user.userId, {displayName: "Study", fullName: ""} as T.GroupProfile)
  const link = await alice.chat.apiCreateGroupLink(group.groupId, "member" as T.GroupMemberRole)
  await alice.chat.apiAddMember(group.groupId, contact.contactId, "moderator" as T.GroupMemberRole)
  await alice.message(/I'm the study bot/)
  log("bot joined the group")
  await ben.chat.apiConnectActiveUser(link)
  const mine = await ben.until("group", () => ben.seen.userJoinedGroup?.groupInfo as T.GroupInfo)
  await ben.until("connection to the bot", () => ben.seen.connectedToGroupMember || ben.seen.joinedGroupMember, 60_000)
  log("ben joined the group")

  const say = (who: typeof alice, text: string) => who.chat.apiSendTextMessage(["group" as T.ChatType, who === alice ? group.groupId : mine.groupId], text)
  const both = async (re: RegExp) => Promise.all([alice.message(re), ben.message(re)])

  await say(alice, "/topic Organic chemistry")
  const [a, b] = await both(/^Topic: Organic chemistry/)
  assert.deepEqual(a.content, b.content)
  assert.equal(parse(b.content)?.kind, "room")
  assert.deepEqual((parse(b.content)!.body as any).topic, "Organic chemistry")
  log("structured message arrived whole, with readable text")

  await say(ben, "/timer start 25 5")
  const [timer] = await both(/ben started the timer/)
  assert.equal((parse(timer.content)!.body as any).phase, "focus")
  for (const [q, x] of [["1+1", "2"], ["2+2", "4"], ["3+3", "6"]]) { await say(alice, `/card Sums | ${q} | ${x}`); await both(/^Added card/) }
  await say(alice, "/deck Sums"); assert.equal((parse((await both(/^Sums: 3 cards/))[1].content)!.body as any).cards.length, 3)
  await say(alice, "/due 2099-01-15 18:00 Essay draft"); await both(/Added deadline .*Essay draft/)
  await say(ben, "/note https://example.org"); await both(/^Notes/)
  await say(ben, "/ask Why does ice float?"); await both(/^Questions/)
  await say(ben, "/in"); await both(/ben started studying/)
  await say(ben, "/stats"); await both(/^ben\nStreak/)
  log("timer, decks, deadlines, notes, questions, presence and stats work")

  await alice.chat.apiSendTextMessage(["direct" as T.ChatType, contact.contactId], "/link")
  const code = /\/link (\d{6})/.exec((await alice.message(/^Post this/)).text)![1]
  await say(alice, `/link ${code}`); await both(/is linked to this group/); await alice.message(/^Linked/)
  await alice.chat.apiSendTextMessage(["direct" as T.ChatType, contact.contactId], "/review Sums")
  assert.equal((await alice.message(/3 cards left/)).group, false)
  log("private review works through a linked direct chat")

  await say(alice, "/quiz Sums 1")
  const [question] = await both(/^Question 1 of 1/)
  assert.equal((parse(question.content)!.body as any).correct, null)
  await say(ben, "/a A")
  await ben.until("reaction to the answer", () => ben.seen.chatItemReaction)
  const [result] = await Promise.all([alice, ben].map(c => c.until("quiz result", () => c.got.find(m => /^Answer: .*\nFinal score/.test(m.text)), 60_000)))
  assert.equal((parse(result!.content)!.body as any).scores.length, 1)
  log("quiz ran and closed with results")
  for (const m of [...alice.got, ...ben.got]) assert.ok(!/[{}]/.test(m.text), `raw JSON in text: ${m.text}`)
  log("PASS")
} catch (e) {
  failed = true
  console.error("FAIL", e)
} finally {
  await Promise.allSettled(open.map(o => o.close()))
  rmSync(dir, {recursive: true, force: true})
  process.exit(failed ? 1 : 0)
}
