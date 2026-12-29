// Draws the main screens from design-tokens.json. Usage: node study/design/mockup.mjs <out.html>
import {readFileSync, writeFileSync} from "node:fs"
const root = new URL("../../", import.meta.url)
const t = JSON.parse(readFileSync(new URL("design-tokens.json", root), "utf8"))
const font = (f, w) => `@font-face{font-family:AH;font-weight:${w};src:url(data:font/ttf;base64,${readFileSync(new URL(`study/design/fonts/AtkinsonHyperlegible-${f}.ttf`, root)).toString("base64")})}`
const vars = c => Object.entries(c).map(([k, v]) => `--${k}:${v}`).join(";")
const s = t.type.size
const avatar = (l, bg, fg) => `<span class="av" style="background:${bg};color:${fg}">${l}</span>`
const ruler = (total, left, cls) => `<div class="ruler ${cls}" role="img" aria-label="${left} of ${total} minutes left">${Array.from({length: total + 1}, (_, i) => `<i class="${i % 5 ? "" : "five"} ${total - i > left ? "gone" : ""}"></i>`).join("")}</div>`
const row = (a, name, msg, time, n, extra = "") => `<div class="row">${a}<div class="grow"><b>${name}</b><p>${msg}</p>${extra}</div><div class="end"><small>${time}</small>${n ? `<em>${n}</em>` : ""}</div></div>`

const list = `<header><h1>Chats</h1><span class="btn">New chat</span></header>
<div class="search">Search</div>
${row(avatar("O", "var(--rest)", "var(--onRest)"), "Organic chem", "Ben: I'll take the alkenes", "18:04", 3, `<span class="chip focus">Focus, 14 min left</span>`)}
${row(avatar("M", "var(--action)", "var(--onAction)"), "Mia", "See you at the library", "17:40", 1)}
${row(avatar("S", "var(--focus)", "var(--onFocus)"), "Stats resit", "Essay draft is due tomorrow at 18:00", "16:12", 0)}
${row(avatar("B", "var(--sent)", "var(--onSent)"), "Ben", "Thanks, that proof makes sense now", "Tue", 0)}
${row(avatar("S", "var(--receivedQuote)", "var(--ink)"), "Study bot", "Review finished.", "Tue", 0)}`

const chat = `<header class="bar"><span class="back">‹</span>${avatar("O", "var(--rest)", "var(--onRest)")}<div class="grow"><b>Organic chem</b><small>4 members</small></div></header>
<section class="pin"><div class="line"><span>Alkenes and addition</span><span class="btn small">Join timer</span></div>
<mark>Finish chapter 4 problems</mark>${ruler(25, 14, "focus")}<div class="line soft"><span>Focus, round 2 of 4</span><span>Mia and Ben, 14 min left</span></div></section>
<div class="msgs"><div class="msg in"><small>Mia</small>Does Markovnikov apply to HBr with peroxide?</div>
<div class="msg out">No, that one goes the other way. Radical mechanism.</div>
<div class="msg in"><small>Ben</small>Can we quiz on this at 7?</div>
<div class="card"><div class="line soft"><span>Question 2 of 5</span><span>41 s</span></div><b>Which carbon does Br add to in HBr with peroxide?</b>
<div class="opt on"><kbd>A</kbd>The less substituted one</div><div class="opt"><kbd>B</kbd>The more substituted one</div><div class="opt"><kbd>C</kbd>Either, at random</div></div></div>
<footer><span class="field">Message</span><span class="btn">Send</span></footer>`

const timer = `<header class="bar"><span class="back">‹</span><div class="grow"><b>Timer</b><small>Organic chem</small></div></header>
<div class="big"><p class="soft">Focus, round 2 of 4</p><div class="time">14:07</div>${ruler(25, 14, "focus tall")}<p class="soft">Break at 18:25</p></div>
<div class="with">${avatar("M", "var(--action)", "var(--onAction)")}${avatar("B", "var(--sent)", "var(--onSent)")}<span>Mia and Ben are in</span></div>
<div class="btns"><span class="btn wide">Join</span><span class="btn quiet">Pause</span><span class="btn quiet">Skip</span></div>
<h2>Due next</h2><div class="due"><b>Essay draft</b><span>Tomorrow, 18:00</span></div><div class="due"><b>Lab report 3</b><span>Fri 8 Jan, 23:59</span></div>`

const review = `<header class="bar"><span class="back">‹</span><div class="grow"><b>Alkenes</b><small>12 cards left today</small></div></header>
<div class="index"><div class="top">What does Markovnikov's rule predict?</div><p>Hydrogen adds to the carbon that already has more hydrogens.</p></div>
<p class="soft mid">How well did you know it?</p>
<div class="grades"><span><b>Again</b><small>today</small></span><span><b>Hard</b><small>8 days</small></span><span class="pick"><b>Good</b><small>17 days</small></span><span><b>Easy</b><small>24 days</small></span></div>
<h2>Your week</h2><div class="week">${["M", "T", "W", "T", "F", "S", "S"].map((d, i) => `<span class="${i < 4 ? "did" : ""}">${d}</span>`).join("")}</div><p class="soft">4 days in a row. Only on this phone.</p>`

const screens = [["Chats", list], ["Group with a study room", chat], ["Timer", timer], ["Flashcards", review]]
const set = mode => `<section class="mode ${mode}"><h3>${mode === "light" ? "Light" : "Dark"}</h3><div class="phones">${screens.map(([n, h]) => `<figure><div class="phone">${h}</div><figcaption>${n}</figcaption></figure>`).join("")}</div></section>`
writeFileSync(process.argv[2], `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Study Messenger design</title><style>
${font("Regular", 400)}${font("Bold", 700)}
*{box-sizing:border-box;margin:0}body{font:${s.body}px/${t.type.lineHeight.body} AH,system-ui}
.light{${vars(t.color.light)}}.dark{${vars(t.color.dark)}}
.mode{background:var(--line);color:var(--ink);padding:24px}.mode h3{font-size:${s.heading}px;margin-bottom:16px}
.phones{display:flex;flex-wrap:wrap;gap:24px}figure{width:360px;max-width:100%}figcaption{padding-top:8px;font-size:${s.label}px;color:var(--ink)}
.phone{height:720px;background:var(--background);border-radius:22px;overflow:hidden;display:flex;flex-direction:column}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 16px 12px}h1{font-size:${s.title}px;line-height:1.15}h2{font-size:${s.heading}px;margin:24px 16px 8px}
.bar{background:var(--surface);padding:12px 16px 12px 8px}.back{font-size:28px;line-height:1;width:28px;text-align:center;color:var(--action)}.bar small{display:block;color:var(--inkSoft)}
small{font-size:${s.small}px;line-height:1.3}.grow{flex:1;min-width:0}.soft{color:var(--inkSoft);font-size:${s.label}px}
.btn{background:var(--action);color:var(--onAction);border-radius:${t.radius.control}px;padding:10px 16px;font-weight:700;font-size:${s.label}px;white-space:nowrap;text-align:center}.btn.small{padding:6px 12px}
.quiet{background:none;color:var(--action);box-shadow:inset 0 0 0 1.5px var(--line)}.wide{flex:1}
.search{margin:0 16px 8px;background:var(--surface);border-radius:${t.radius.control}px;padding:10px 14px;color:var(--inkSoft)}
.av{width:${t.density.avatar}px;height:${t.density.avatar}px;border-radius:${t.radius.avatarPercent}%;display:grid;place-items:center;font-weight:700;font-size:20px;flex:none}.bar .av{width:38px;height:38px;font-size:17px}
.row{display:flex;gap:12px;padding:11px 16px;min-height:${t.density.chatRow}px}.row p{color:var(--inkSoft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.end{text-align:right;color:var(--inkSoft)}
.end em{display:block;margin:4px 0 0 auto;font-style:normal;font-weight:700;font-size:${s.small}px;background:var(--action);color:var(--onAction);border-radius:7px;padding:2px 7px;width:max-content}
.chip{display:inline-block;margin-top:4px;font-size:${s.small}px;font-weight:700;color:var(--focus)}
.pin{background:var(--surface);padding:4px 16px 12px;border-bottom:1px solid var(--line)}.line{display:flex;justify-content:space-between;align-items:center;gap:8px}.pin .line:first-child{font-weight:700}
mark{background:linear-gradient(var(--sent),var(--sent)) 0 60%/100% 78% no-repeat;color:var(--onSent);padding:1px 6px;margin-left:-6px;border-radius:3px}
.ruler{display:flex;justify-content:space-between;align-items:flex-start;height:20px;margin:12px 0 6px;border-top:2px solid var(--c);--c:var(--focus)}.ruler i{width:2px;height:8px;background:var(--c)}.ruler i.five{height:16px}.ruler i.gone{background:var(--line)}
.tall{height:44px;margin:24px 0 8px}.tall i{height:18px;width:3px}.tall i.five{height:38px}
.msgs{flex:1;padding:12px 12px 0;display:flex;flex-direction:column;gap:8px;overflow:hidden}.msg{max-width:82%;padding:8px 12px;border-radius:${t.radius.bubble}px}
.in{background:var(--received);color:var(--onReceived);border-bottom-left-radius:${t.radius.bubbleTail}px;align-self:flex-start}.in small{display:block;font-weight:700;color:var(--action)}.out{background:var(--sent);color:var(--onSent);border-bottom-right-radius:${t.radius.bubbleTail}px;align-self:flex-end}
.card{background:var(--surface);border-radius:${t.radius.card}px;padding:12px;display:grid;gap:7px}.opt{display:flex;gap:10px;align-items:center;padding:7px 10px;border-radius:8px;box-shadow:inset 0 0 0 1.5px var(--line)}.opt.on{box-shadow:inset 0 0 0 2px var(--action)}kbd{font:700 ${s.label}px AH;color:var(--action);width:14px}
footer{display:flex;gap:8px;padding:12px}.field{flex:1;background:var(--surface);border-radius:${t.radius.control}px;padding:9px 14px;color:var(--inkSoft)}
.big{padding:28px 16px 4px;text-align:center}.time{font-size:72px;font-weight:700;line-height:1;margin-top:6px;font-variant-numeric:tabular-nums}
.with{display:flex;align-items:center;gap:8px;padding:12px 16px}.btns{display:flex;gap:8px;padding:0 16px}.due{display:flex;justify-content:space-between;padding:12px 0;margin:0 16px;border-top:1px solid var(--line)}
.index{background:var(--surface);border-radius:${t.radius.card}px;margin:20px 16px;min-height:236px}.top{padding:20px 16px 14px;font-weight:700;font-size:${s.heading}px;line-height:1.25;border-bottom:2px solid var(--focus)}.index p{padding:16px;font-size:18px}
.mid{text-align:center;margin-bottom:10px}.grades{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:0 16px}.grades span{display:grid;text-align:center;padding:9px 0;border-radius:${t.radius.control}px;background:var(--surface)}.grades small{color:var(--inkSoft)}.grades .pick{background:var(--action);color:var(--onAction)}.pick small{color:inherit}
.week{display:flex;gap:8px;margin:0 16px 8px}.week span{flex:1;text-align:center;padding:8px 0;border-radius:6px;background:var(--surface)}.week .did{background:var(--sent);color:var(--onSent);font-weight:700}.week+p{margin:0 16px}
</style>${set("light")}${set("dark")}</html>`)
