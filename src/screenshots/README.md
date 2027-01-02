# Screenshot harness

The existing tool captures **real app screens**, not drawn substitutes:
client Home, Roman chat, active workout logging, food logging, coach messages,
coach Overview, then the shopping list, a recipe, "Book a session" and a coach's
program week. `screens.ts` is the single target/size manifest consumed
by the app and both drivers. Its captions hold the owner-approved option A
for the first six (`MOCK-STORESHOTS-` 1, 3, 5, 7, 9, 11; owner #162-3); those of
07 to 10 are proposed (`id: null`). Captures have no
caption, frame, device illustration or marketing overlay.

All pictures, in a checkout of the commit they are for:

```bash
node scripts/capture-screenshots-web.js
```

## Isolation and navigation

Only `EXPO_PUBLIC_SCREENSHOT_MODE=1` activates the fixture adapter and demo
storage. App mounts `ScreenshotNavigator`, which reads
`tgp://screenshot/<slug>` (web: `/screenshot/<slug>`), seeds the target role,
and supplies nested initial state to the **shipping ClientNavigator or
CoachNavigator**. All six possible client tabs are represented by the real
navigation type; flags still decide which exist. Coach tabs are never replaced
or forced on: the selected store profile's `coachTabsV2` decides the bar.
Roman must be enabled in that profile; its canned history makes no AI call.
Network data is invented. Never use this mode on a personal/production install.
Fixture matching ignores URL query strings; handlers keep the original request.
Capture-only realtime adapters never join live channels, on either platform.
The production Metro alias still removes the harness and fixtures entirely.
Web-only adapters cover SQLite and unused native payment/support SDKs; no selected
screen or navigation bar is substituted.

## CI proof / web review

The Store capture CI job uses `eas.json` production profile env (including
inherited env), starts Expo locally, and runs the existing web driver. It checks
distinct screen content, missing fixtures, runtime errors and PNG header sizes,
then uploads **30 raw PNGs** (ten pages, three sizes), `evidence.json` (captions separate) and Metro logs.
The driver takes every frame in US English and in UTC, at 5:00 pm on May 2, 2026,
on any machine: the page's clock stands still, then moves on 900 ms before the
picture so a fade (the unread "1" on the coach's Messages tab) ends.
Web frames are react-native-web renders, **not native/device proof**.

A run that would give a wrong picture fails instead:

- Every page is taken only when its main texts are on it (`readyText` and
  `alsoReadyText` in `screens.ts`; a demo number that changes is changed there too).
- A page that says something "did not load", "could not" be read or is "unavailable",
  or that asks to "try again" or to "finish setting up", is no picture (`TROUBLE` in
  the script). The run names the sentence.
- Every image on the page has loaded whole, Roman's face is on the three pages that
  have it (`face` in `screens.ts`), and no font of the page is damaged.
- The run stops when something else already answers on port 8081: that could be
  the Expo of another checkout.
- The pictures of an earlier run are removed before the first new one.

On a busy machine the first start can take longer than the three minutes a page gets.
That page then fails and says so; run it again.

For an equivalent local run after `npm ci` (Playwright is not in
package.json; this is the workflow's own line):

```bash
SCREENSHOT_PROFILE=production npm exec --yes --package=playwright@1.58.2 -- sh -c '
  playwright install --with-deps chromium
  export NODE_PATH="$(dirname "$(dirname "$(command -v playwright)")")"
  node scripts/capture-screenshots-web.js'
```

Outputs: `screenshots/web/{1320x2868,1206x2622,1080x1920}/<slug>.png`.
1320×2868 fills Apple's large-display iPhone slot; 1206×2622 fills the
medium-display slot. 1080×1920 is Google Play's phone size.
An existing Expo server may be selected with `SCREENSHOT_WEB_URL`; start it
with the selected profile's flags and screenshot mode yourself in that case.
Remote EAS environment values are not read: supply any store-build flag
overrides in the shell, particularly `EXPO_PUBLIC_FF_COACH_TABS_V2`, if used.
The driver does not silently enable that flag.

## The upload set

- **App Store: the 1320×2868 set from the web capture in CI**, the
  `raw-store-frames` artifact of the "Real app store frames" check.
- **The medium-display slot: all pictures, or none.** Apple's page (Screenshot
  specifications, read on 12-22-2026) lists "at least one screenshot for iPhone with
  Dynamic Island (medium display)" as required, and also says that a size with no
  pictures of its own gets the larger ones, scaled. So upload the 1320×2868 set first
  and leave the medium slot empty. If App Store Connect then asks for medium pictures,
  upload the whole 1206×2622 set, in the same order. Never one alone: what is in
  that slot is all that people see on those iPhones (14 Pro, 15, 16, 17 and the Pro
  models up to 18 Pro) and on the smaller ones, which take theirs from it. At that
  width the "Community" label is cut on the client pictures and the earnings amount of
  06 sits behind the tab bar.
- **Take it again from the exact commit of the store build.** The check runs only
  on a pull request that touches this folder, the capture scripts or `App.tsx`, so
  a change to a screen does not renew the pictures by itself. Open every picture
  at full size before the upload.
- **Ten is all that Apple takes**, in the order of `screens.ts`.
- **Google Play: the 1080×1920 set, two to eight of the ten.** Its page (Preview
  assets, read on 1-1-2027) takes PNG without alpha, no side over 2.3 times the
  other, and asks for at least four of 1080×1920 or more at 9:16 to show an app in
  its own lists. These are opened with `?store=google`: the Steps tile of `01-home`
  (under the fold today) then names Health Connect, not Apple Health.
- **No other company's name in a picture.** The restaurant menus stay out for that.

## Native capture (macOS, no EAS)

**Not the upload set.** The script sets the status bar to 9:41 but not the phone's
day or time zone, so its frames carry the simulator's own date and hour, beside
chat from May 1 and meals logged up to 4:30 pm. Use it to look at the screens on a
simulator.

On a dedicated simulator, install/start a development app with the **same
public feature flags as the store build**, plus screenshot mode, using Expo's
local simulator workflow. Do this on both iPhone 16 Pro Max (1320×2868) and
iPhone 16 Pro (1206×2622). The release binary intentionally has no harness.
Keep Metro running, then:

```bash
bash scripts/capture-screenshots.sh
```

The existing native driver cold-launches each target and switches client/coach
fixtures automatically. It rejects missing apps and wrong PNG dimensions
(no stretching or resizing) or with alpha, and sets a clean 9:41 status bar. Outputs: `screenshots/ios/<size>/<slug>.png`.
If Metro needs longer, set `SCREENSHOT_SETTLE=20`. Inspect all
20 frames: correct screen, content loaded, no development overlays, full real
navigation bar, no caption. Native capture requires this visual check; a
fixed settle delay alone is not proof of screen readiness.
No EAS build/update, production service or store upload is part of either driver.

### The walk on a simulated iPhone (`iphone simulator walk`)

`.github/workflows/ios-simulator-walk.yml` builds the app on a Mac at GitHub, with the
switches of the store build and the made-up data of this folder, and goes through it as a
client and as a coach. It starts by hand only: Actions, "iPhone simulator walk", Run
workflow, pick a branch, the phone (large, small, both), the walk (all, client, coach)
and the text size. One download, kept 14 days: `index.html` with the phones side by
side, one full-size picture per step, one video per phone and walk, `walk.json`,
`missing.txt` (what the stand-in had no answer for).

**What a green walk proves.** Every step found its button by name and the page it leads
to, on iOS itself: the real iPhone keyboard and number pad, the phone's own fonts and
safe areas, real scrolling, on an iPhone 16 Pro Max and on an iPhone SE (375 by 667).
A search that finds nothing is red (`to` in `roads.js`).
What is cut, covered or misplaced shows in the pictures, and a person has to look at
them: a walk does not judge how a page looks.
A road that stops is walked once more from its start, as a person would who was not heard.
The walk is red when it stops twice; what stopped once is named at the top of `index.html`,
with a link to the picture of what stood there. A chat box is empty at each start (`seed.ts`):
the app keeps a message that was not sent, and a second try would type into the middle of it.
A new phone that answers no link at all is replaced once by another new one; a picture of
what stood on it (`no-start-large.png`) is in the download.

**What it does not prove.** Nothing about the camera, notices from outside, Sign in with
Apple, Apple Health, paying, speed, or the live server. The data is made up, the clock
stands at May 2, 5 pm (`clock.ts`), Roman's answer is a fixed text, and the machine
cannot reach the live hosts: they are pointed at the machine itself, and the walk
refuses to start the app when one of them still answers from outside.

**A new step** is one line in `scripts/ios-walk/roads.js`. It finds things by testID or
by the name a screen reader says, never by place. After an act it
waits for words that only the act brings: iOS calls a button visible that the keyboard
covers, and a tap there presses a key instead. If it writes something, the stand-in
has to remember it: `doing.ts` for a client, `coaching.ts` for a coach.
`scripts/__tests__/iosSimulatorWalk.test.js` fails on a page or an id that is not in the app.
