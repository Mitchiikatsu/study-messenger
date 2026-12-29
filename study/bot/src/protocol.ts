// Study protocol v1 envelope. See STUDY_PROTOCOL.md.

export const VERSION = 1
export const TYPE = "x.study"
export const MAX_BYTES = 12000
export const KINDS = ["room", "timer", "deck", "due", "quiz", "notes", "questions", "stats"] as const
export type Kind = (typeof KINDS)[number]

export interface Study {v: number, kind: Kind, id: string, rev: number, at: number, body: Record<string, unknown>}
export interface StudyContent {type: typeof TYPE, text: string, study: Study}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)
const isTime = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0

export function encode(kind: Kind, id: string, rev: number, at: number, body: Record<string, unknown>, text: string): StudyContent {
  const content: StudyContent = {type: TYPE, text, study: {v: VERSION, kind, id, rev, at, body}}
  if (!text) throw new Error("study message needs text")
  if (byteLength(content) > MAX_BYTES) throw new Error(`study message is over ${MAX_BYTES} bytes`)
  return content
}

export const byteLength = (x: unknown): number => Buffer.byteLength(JSON.stringify(x), "utf8")

/** The study data of a message content, or undefined when the client must show the plain text. */
export function parse(content: unknown): Study | undefined {
  if (!isObject(content) || content.type !== TYPE || typeof content.text !== "string" || !content.text) return
  const s = content.study
  if (!isObject(s) || s.v !== VERSION || !(KINDS as readonly unknown[]).includes(s.kind)) return
  if (typeof s.id !== "string" || !s.id || !isTime(s.rev) || !isTime(s.at) || !isObject(s.body)) return
  if (byteLength(content) > MAX_BYTES) return
  return s as unknown as Study
}
