// WCAG contrast of the colour pairs the apps use. Text needs 4.5, shapes and large text 3.
import {readFileSync} from "node:fs"
const {color} = JSON.parse(readFileSync(new URL("../../design-tokens.json", import.meta.url), "utf8"))
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const pairs = [["ink", "background"], ["ink", "surface"], ["inkSoft", "background"], ["inkSoft", "surface"], ["action", "background"], ["action", "surface"],
  ["action", "received"], ["action", "sent"], ["onAction", "action"], ["onSent", "sent"], ["onSent", "sentQuote"], ["onReceived", "received"], ["onReceived", "receivedQuote"],
  ["focus", "surface"], ["onFocus", "focus"], ["rest", "surface"], ["onRest", "rest"], ["danger", "surface"], ["danger", "background"]]
let bad = 0
for (const [mode, c] of Object.entries(color)) for (const [f, b] of pairs) {
  const r = ratio(c[f], c[b])
  if (r < 4.5) { bad++; console.log(`${mode}: ${f} on ${b} is ${r.toFixed(2)}`) }
}
console.log(bad ? `${bad} pairs below 4.5` : `all ${pairs.length * 2} pairs are at least 4.5`)
process.exit(bad ? 1 : 0)
