import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {test} from "node:test"
import {remaining, review, score, streak} from "../src/logic.ts"
import {encode, parse} from "../src/protocol.ts"

const v = JSON.parse(readFileSync(new URL("../../spec/vectors.json", import.meta.url), "utf8"))

test("spaced repetition vectors", () => {
  for (const {card: [reps, interval, ease, due], grade, today, want} of v.review) {
    const r = review({reps, interval, ease, due}, grade, today)
    assert.deepEqual([r.reps, r.interval, r.ease, r.due], want, `${grade} on ${[reps, interval, ease, due]}`)
  }
})
test("timer vectors", () => { for (const x of v.remaining) assert.equal(remaining(x.timer, x.now), x.want) })
test("quiz score vectors", () => { for (const x of v.score) assert.deepEqual(score(x.correct, x.answers), x.want) })
test("streak vectors", () => { for (const x of v.streak) assert.equal(streak(x.days, x.today), x.want) })
test("envelope vectors", () => { for (const x of v.parse) assert.equal(parse(x.content) !== undefined, x.valid, x.name) })
test("encode refuses oversized and textless messages", () => {
  assert.throws(() => encode("notes", "n", 1, 1, {items: ["é".repeat(7000)]}, "x"))
  assert.throws(() => encode("notes", "n", 1, 1, {}, ""))
})
