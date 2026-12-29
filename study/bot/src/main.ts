import {mkdirSync} from "node:fs"
import {start} from "./bot.ts"
import {validZone} from "./time.ts"

const env = process.env
const tz = env.STUDY_BOT_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone
if (!validZone(tz)) throw new Error(`STUDY_BOT_TZ is not a time zone: ${tz}`)
const dir = env.STUDY_BOT_DIR || "data"
mkdirSync(dir, {recursive: true, mode: 0o700})
if (!env.STUDY_BOT_KEY) console.warn("STUDY_BOT_KEY is not set: the bot's message database is not encrypted on this disk.")

const running = await start({dir, tz, name: env.STUDY_BOT_NAME || "Study bot", key: env.STUDY_BOT_KEY})
console.log(`Study bot is running. Connect to it, then add it to your group:\n${running.address}`)
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void running.stop().then(() => process.exit(0)))
