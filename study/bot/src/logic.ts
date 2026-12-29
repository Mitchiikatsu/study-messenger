// Rules shared with the Android and iOS apps, checked by study/spec/vectors.json. Integer arithmetic only.

export interface CardState {reps: number, interval: number, ease: number, due: number}
export type Grade = "again" | "hard" | "good" | "easy"

export const newCard = (today: number): CardState => ({reps: 0, interval: 0, ease: 2500, due: today})

export function review(c: CardState, grade: Grade, today: number): CardState {
  const {reps, interval, ease} = c
  const div = (a: number, b: number) => Math.floor(a / b)
  const next = {
    again: () => ({reps: 0, ease: Math.max(1300, ease - 200), interval: 0}),
    hard: () => ({reps: reps + 1, ease: Math.max(1300, ease - 150), interval: Math.max(1, div(interval * 12, 10))}),
    good: () => ({reps: reps + 1, ease, interval: reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, div(interval * ease, 1000))}),
    easy: () => ({reps: reps + 1, ease: Math.min(3000, ease + 150), interval: reps === 0 ? 4 : Math.max(interval + 2, div(interval * ease * 13, 10000))}),
  }[grade]()
  const capped = Math.min(365, next.interval)
  return {...next, interval: capped, due: today + capped}
}

export type Phase = "idle" | "focus" | "break" | "long"
export interface TimerClock {phase: Phase, startedAt: number, endsAt: number, pausedMs: number | null}

export function remaining(t: TimerClock, now: number): number {
  if (t.phase === "idle") return 0
  if (t.pausedMs !== null) return t.pausedMs
  return Math.min(Math.max(t.endsAt - now, 0), t.endsAt - t.startedAt)
}

export interface Score {name: string, points: number}

/** answers: each person's last answer to each question, null when they gave none */
export function score(correct: number[], answers: {name: string, answers: (number | null)[]}[]): Score[] {
  return answers
    .map(a => ({name: a.name, points: correct.filter((c, i) => a.answers[i] === c).length}))
    .sort((a, b) => b.points - a.points || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

export function streak(days: number[], today: number): number {
  const active = new Set(days)
  let day = active.has(today) ? today : today - 1
  let n = 0
  while (active.has(day)) { n++; day-- }
  return n
}
