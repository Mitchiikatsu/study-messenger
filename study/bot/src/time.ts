function parts(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  })
  const p = Object.fromEntries(f.formatToParts(ms).map(x => [x.type, +x.value]))
  return {y: p.year!, mo: p.month!, d: p.day!, h: p.hour!, mi: p.minute!, s: p.second!}
}

const pad = (n: number) => String(n).padStart(2, "0")
const DAY = 86_400_000

export function validZone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", {timeZone: tz}); return true } catch { return false }
}

export function dayNumber(ms: number, tz: string): number {
  const p = parts(ms, tz)
  return Date.UTC(p.y, p.mo - 1, p.d) / DAY
}

export function clock(ms: number, tz: string): string {
  const p = parts(ms, tz)
  return `${pad(p.h)}:${pad(p.mi)}`
}

export function dateTime(ms: number, tz: string): string {
  const p = parts(ms, tz)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}`
}

/** Unix time of a wall-clock time in a zone, or undefined when the date does not exist. */
export function fromLocal(date: string, time: string, tz: string): number | undefined {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date)
  const t = /^(\d{1,2}):(\d\d)$/.exec(time)
  if (!m || !t || +t[1]! > 23 || +t[2]! > 59) return
  const want = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +t[1]!, +t[2]!)
  if (new Date(want).toISOString().slice(0, 10) !== date) return
  const offset = (ms: number) => { const p = parts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - ms }
  // the offset at the guess can differ from the one at the result around a clock change
  const guess = want - offset(want)
  return want - offset(guess)
}
