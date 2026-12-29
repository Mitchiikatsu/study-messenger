# Web version: options

Nothing is built. This waits for your decision.

| Option | Effort | Privacy cost |
| --- | --- | --- |
| 1. No web; desktop app instead | None beyond the desktop build | None: same core, same encryption |
| 2. **Desktop app linked to the phone** (already in SimpleX) | None | None: the phone holds the chats, and the desktop talks to it directly on the same Wi-Fi |
| 3. Web page in front of a core on your own always-on PC | Weeks: login, sessions, all screens again | High: that PC holds everyone's messages readable, and whoever controls the page can read them |
| 4. Same, on a VPS | Same | Very high: the hosting company could read everything. This breaks end-to-end encryption in practice |
| 5. The core inside the browser (WebAssembly) | Months, and may fail: the Haskell core, its database and its raw TLS connections do not run in a browser | Moderate: keys live in browser storage, and the site could serve altered code at any visit |

**Recommendation: options 1 and 2.** They give a large screen with no privacy loss. Options 3 and 4 give up what makes this
app worth using.
