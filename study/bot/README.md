# Study bot

Gives a SimpleX group study rooms, a shared timer, flashcards, quizzes, deadlines, notes and parked questions. Works for
everyone in the group, including people with the official app. Messages and commands: `../../STUDY_PROTOCOL.md`.

## Run it

Needs Node.js 22.18 or later. On a computer the group trusts, because the bot receives every message in the group:

```powershell
npm ci
npm start
```

It prints its address. Then:

1. Connect to that address in the app.
2. Add the bot to the group and make it a **moderator**. Without this, our apps show its messages as plain text.
3. Send `/help` in the group.

| Setting (environment variable) | Meaning |
| --- | --- |
| `STUDY_BOT_KEY` | Encrypts the bot's message database. Set it, and keep it: without it the data cannot be opened |
| `STUDY_BOT_DIR` | Data folder, default `data`. Back it up while the bot is stopped |
| `STUDY_BOT_TZ` | Time zone for deadlines until a group sets its own, such as `Asia/Kolkata` |
| `STUDY_BOT_NAME` | Display name |

Features work only while the bot runs. After a pause it sends overdue reminders, and ignores timer commands that are more than
2 minutes old.

## Tests

`npm test` runs the unit tests, `npm run check` the type check, and `npm run e2e` a real bot and two real clients in a group over
SimpleX's public servers (about 90 seconds; needs internet).
