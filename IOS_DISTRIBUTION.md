# Getting the app onto an iPhone

iOS apps cannot be built on Windows. `.github/workflows/study-ios.yml` builds ours on GitHub's Macs once the fork is on
GitHub: it runs the study tests in a simulator and produces `app-unsigned.ipa`. macOS runners are free for public
repositories. The workflow has **not been run yet**, so nothing about the iOS app is tested.

| | (a) Free Apple ID | (b) Paid developer account | (c) Official app + bot |
| --- | --- | --- | --- |
| Cost | Free | 99 USD a year | Free |
| Our design and native study UI | Yes | Yes | No, study features work as text |
| Lasts | 7 days, then must be re-signed | Ad hoc: up to a year. TestFlight: 90 days per build | Forever |
| Needs a computer | Every week | You: per release. Friend: never | Never |
| Notifications when closed | No | Possible with our own notification server | **Yes, instant** |
| If it lapses | App will not open until re-signed. Chats stay | Same | - |
| Effort | High, weekly | Medium, once | None |

**Recommendation: start with (c) today.** It needs no build, has real notifications, and everything in the bot works.
Choose (b) if your friend wants our app; a chat app that dies every week and stays silent when closed, as in (a), is only
good for trying it out.

## (a) Free Apple ID

1. Download `app-unsigned.ipa` from the workflow run.
2. On your friend's own computer, install it with a signing tool such as Sideloadly or AltStore, using **their** Apple ID.
   These are third-party programs that ask for the Apple ID; a separate Apple ID is safer.
3. On the iPhone: Settings > General > VPN & Device Management > trust the ID. Settings > Privacy & Security > Developer
   Mode: on.
4. Repeat step 2 within 7 days, always with the same Apple ID and without deleting the app.

Limits: 3 such apps on one phone, and a small number of new app IDs a week. Our app uses 3 IDs (the app, the notification
extension and the share extension). Reading the shared chat database needs App Groups, which free accounts have, but
whether the signing tool sets the group up correctly is untested.

## (b) Paid account

1. Enrol at developer.apple.com, in your own name.
2. Set `ios.team` and the final `ios.bundle` in `study/brand.properties`, then run `node study/scripts/rebrand.mjs`.
3. In the developer portal register `<bundle>`, `<bundle>.SimpleX-NSE`, `<bundle>.SimpleX-SE` and the App Group
   `group.<bundle>`.
4. Choose one:
   - **TestFlight, internal tester** (simplest for one friend): add them as a user in App Store Connect. No review. Upload
     a new build at least every 90 days; they update in the TestFlight app.
   - **Ad hoc**: register the phone's UDID (100 iPhones a year), install the signed IPA. Lasts until the profile expires,
     up to a year.
5. Certificates and profiles go in GitHub's encrypted secrets, never in the repository. The signing step for the workflow
   is written once you choose this.

## Push notifications

Not in this build, in any option except (c).

- SimpleX's notification servers send as SimpleX's own app and team. Apple rejects that for any other app, so a rebranded
  app cannot use them.
- Our own needs all of: the paid account; an APNs key; our own `ntf-server` with the app name and team ID changed in its
  source; and an iOS core rebuilt with our server's address, which is compiled in
  (`_defaultNtfServers`, `src/Simplex/Chat/Library/Commands.hs`). That is a one-line core change, not cryptography, but it is
  the only one this fork would make, so it waits for your decision.

**Without push**, messages arrive at once while the app is open. When it is closed, iOS decides when to let it check,
from about every 20 minutes to not at all, and never after it is swiped away. Timer ends and deadlines still notify on time:
they are scheduled on the phone, once the app has seen them.
