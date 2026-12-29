# Study protocol, version 1

Study features are ordinary SimpleX messages. Nothing here changes SimpleX's protocol or encryption.

## Roles

- **Bot**: a group member that keeps the shared state and answers commands. It is the only source of truth.
- **Any client**: sends plain-text commands such as `/timer start`. The official app and our apps send exactly the same text.
- **Our apps**: additionally draw native UI from the data attached to the bot's messages.

Actions are always plain text; only the bot sends structured messages. So there is one input path, and an official-app
user can do everything.

## Envelope

The bot sends a message content object with a type the official apps do not know:

```json
{
  "type": "x.study",
  "text": "Focus 25 min, round 1. Ends 18:25.",
  "study": {"v": 1, "kind": "timer", "id": "t-7", "rev": 3, "at": 1798569000000, "body": {}}
}
```

| Field | Rule |
| --- | --- |
| `text` | Required and complete on its own. Official apps show only this. Never JSON |
| `v` | Integer. A client that does not know the version shows `text` |
| `kind` | See below. Unknown kind: show `text` |
| `id` | Identifies the object within the group |
| `rev` | Integer, increases with each change to the object |
| `at` | Bot's clock, Unix milliseconds. Newer means a higher `at`, then a higher `rev`. Ignore anything not newer than what you have, so a bot that lost its data can start again from 1 |
| `body` | Depends on `kind`. Ignore unknown fields |

The whole object must encode to at most 12000 bytes of UTF-8. SimpleX's own limit is 13380 bytes.

### Trust

Any member can send any JSON. A client draws native UI only when the message comes from a member whose role is
`moderator`, `admin` or `owner`; otherwise it shows `text`. So a study bot must be made a moderator or higher. In a
direct chat, the contact must have `peerType: "bot"`. All strings are untrusted: length-limited, never rendered as HTML.
A message that fails validation is shown as `text`.

## Kinds

Times are Unix milliseconds. Strings are at most 500 characters unless stated.

| `kind` | `body` |
| --- | --- |
| `room` | `topic`, `goal`, `studying`: up to 50 names who sent `/in`. Apps also count the people on a running timer |
| `timer` | `phase`: `idle`/`focus`/`break`/`long`; `round`; `startedAt`; `endsAt`; `pausedMs`: remaining ms or `null`; `focusMin`; `breakMin`; `people`: up to 50 names |
| `deck` | `name`; `total`; `part`; `parts`; `cards`: list of `{id, front, back}` |
| `due` | `items`: list of `{id, title, at, done}`; `remind`: id of the item this message is a reminder for, or `null` |
| `quiz` | `question`; `options`: 2 to 6 strings; `closesAt`; `answered`: count; `closed`; `correct`: index, or `null` until closed; `scores`: list of `{name, points}`, highest first |
| `notes` | `items`: list of `{id, text, by}` |
| `questions` | `items`: list of `{id, text, by, open}` |
| `stats` | `name`, `focusMin`, `sessions`, `streak`, `reviews`, `quizPoints` |

`due`, `notes` and `questions` carry the 20 most relevant items. A deck is split over several messages with the same `id`
and `rev`; a client uses it once it has every `part` from 1 to `parts`.

`correct` is never sent before the quiz closes, so a modified client cannot reveal it.

## Timer

The bot sends a message at each change. Clients compute, and never store, the remaining time:

- running: `clamp(endsAt - now, 0, endsAt - startedAt)`
- paused: `pausedMs`
- idle: 0

Defaults: focus 25, break 5, long break 15 after every 4th focus round. The timer stops after that long break, so it does
not run all night. A focus round counts for everyone in `people` when it ends.

## Spaced repetition

Each card has `{reps, interval, ease, due}`. New card: `{0, 0, 2500, today}`. `interval` is in days, `ease` in
thousandths, `due` is a day number (days since 1970-01-01 in the learner's time zone). All arithmetic is integer, division
rounds down, so every platform gives the same answer.

| Grade | `reps` | `ease` | `interval` |
| --- | --- | --- | --- |
| again | 0 | max(1300, ease - 200) | 0 |
| hard | +1 | max(1300, ease - 150) | max(1, interval * 12 / 10) |
| good | +1 | unchanged | reps 0: 1; reps 1: 3; else max(interval + 1, interval * ease / 1000) |
| easy | +1 | min(3000, ease + 150) | reps 0: 4; else max(interval + 2, interval * ease * 13 / 10000) |

The table uses the values *before* the review. `interval` is capped at 365, then `due = today + interval`.

In our apps progress stays on the device. For official-app users, the bot keeps it, and only for them.

## Quiz scoring

One answer counts per person: the last one before closing. A correct answer is 1 point. Scores sort by points, then name.

## Streaks

A day counts when the learner finished a focus round, reviewed a card or answered a quiz. The streak is the number of
consecutive such days ending today, or ending yesterday if today has none yet.

## Commands

| Command | Effect |
| --- | --- |
| `/help` | List commands |
| `/room` | Show the room |
| `/topic <text>`, `/goal <text>` | Set the topic or today's goal |
| `/in`, `/out` | Say you started or stopped studying |
| `/timer` | Show the timer |
| `/timer start [focus] [break]`, `/timer pause`, `/timer resume`, `/timer skip`, `/timer stop` | Control it |
| `/timer join`, `/timer leave` | Take part |
| `/deck`, `/deck <name>` | List decks; show one |
| `/card <deck> \| <front> \| <back>` | Add a card, creating the deck if needed |
| `/deletecard <card id>` | Delete a card |
| `/review <deck>`, `/flip`, `/again`, `/hard`, `/good`, `/easy` | Review cards |
| `/due` | List deadlines |
| `/due <YYYY-MM-DD> [HH:MM] <title>` | Add one (23:59 if no time) |
| `/done <id>`, `/undue <id>` | Mark it done; delete it |
| `/quiz <deck> [count]` | Quiz made from a deck's cards |
| `/a <letter>` | Answer the open quiz |
| `/ask <text>`, `/questions`, `/solved <id>` | Park a question for later |
| `/note <text>`, `/notes`, `/unnote <id>` | Pinned notes and resources |
| `/stats` | Your own numbers |
| `/tz <zone>` | Time zone for deadlines, such as `Asia/Kolkata` |
| `/link`, then `/link <code>` | Connect your direct chat with the bot to a group |

Deleting something needs its author or a moderator. The bot answers at most 20 commands a minute from one person. Commands
that only make sense now (timer, `/in`, `/out`, quiz answers) are ignored when they are over 2 minutes old, which happens when
the bot was offline.

**Linking.** `/link` in a direct chat returns a one-time code, valid for 10 minutes. Posting `/link <code>` in the group
connects the two, so reviews and quiz answers can be private. The code is made in the private chat and spent in the group, so
someone who sees it in the group cannot use it.

## What the bot can see

The bot is a group member, so it receives every message in the group, on the computer it runs on. It acts only on
commands, and stores only study data, never other messages. Run it on a device the group trusts.

## Shared test vectors

`study/spec/vectors.json` is run by the bot, Android and iOS tests. Change it together with this document.
