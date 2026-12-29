# MonkGuard

**MonkGuard: calm focus for your Mac.**

Switches off reels, shorts and games on a Mac during the hours you choose, and
you control it from your phone.

> **No cloud. No account. No telemetry. Free.**
> Your settings and history never leave your Mac. Optional: add your own Claude
> API key to judge unclear videos.

Works for a child's Mac, or for your own when you keep losing an hour to Shorts.
Each Mac serves its own admin page, which you open from any phone or laptop on
the same wifi. There is no server to set up.

**Looking after more than one account or Mac?** See the
[admin guide](#admin-guide-more-accounts-and-more-macs).

---

## Set it up

Three steps, a few minutes, on the Mac you want to guard. You need
[Node.js](https://nodejs.org) 18 or newer installed first.

**1. Install it.** Open the Terminal app and paste this:

```bash
npm install -g monkguard
monk install
```

If npm stops with `EACCES`, run `sudo npm install -g monkguard` instead, then
`monk install` without `sudo`.

It prints a PIN. Write it down — it is the only one you get, and it is not
stored anywhere you can read later.

**2. Say yes to one macOS question.** The first time MonkGuard looks at a
browser tab, macOS asks whether it may control Safari or Chrome. Click **OK**.
It needs this to see whether the page on screen is a Shorts feed or a maths
lesson.

Missed it? Open **System Settings → Privacy & Security → Automation** and switch
your browsers on under MonkGuard.

**3. Open it on your phone.** The install prints an address like
`http://10.0.0.42:8787`. Type it into your phone's browser, on the same wifi,
and enter the PIN.

If another app is already using port 8787, MonkGuard takes the next free one and
prints that instead. `monk address` shows the address again at any time.

That is the whole setup. It starts again by itself every time the Mac is
switched on.

### Install it as an app (optional)

Press **Install as an app** on the page. Your browser does not let a page on your
wifi install itself, so the button shows where to click: **Install page as app** in
Chrome, **Add to Dock** in Mac Safari, **Add to Home Screen** on a phone. Open the
`.local` address first, so the app keeps working when the Mac's IP address changes.

---

## Admin guide: more accounts and more Macs

One copy of MonkGuard guards one macOS account. There is no central server: each
guarded account has its own PIN, limits and admin page, all on your home network.

```text
Your phone or laptop --+-- http://anyas-mac.local:8787    (Anya's Mac)
 (same home wifi)      +-- http://study-mac.local:8787    (the study Mac)
```

**Each Mac needs**

- [Node.js](https://nodejs.org) 18.17 or newer, installed for all users (the
  installer from nodejs.org does this).
- An administrator account for you, and a **standard** account for each child, so
  they cannot remove it.
- To be on your home wifi while you install. The network you install on is the
  one whose devices may open the page.

### Guard a child's account

Log in to your administrator account, open Terminal and run:

```bash
sudo env PATH="$PATH" npx monkguard@latest install-for anya
```

- `anya` is the child's short account name (`ls /Users` lists them). Name several
  to set them up together: `install-for anya ravi`.
- It asks for your own password, then prints a PIN and an address for each
  account. Write them down; each PIN is shown once.
- A second account on the same Mac gets the next free port, such as 8788.
- An account that is logged out starts at its next login.
- The first time it reads a browser tab, macOS asks that account whether
  MonkGuard may control Safari or Chrome. Click **OK** while logged in as them,
  or have them do it.

It puts one copy of the program in `/usr/local/lib/monkguard`, which only an
administrator can change.

### Another Mac

Run the same command on that Mac. To do it from your own desk, switch on
**Remote Login** there (System Settings > General > Sharing), connect with
`ssh -t yourname@anyas-mac.local`, and run the command in that window.

### Open the admin pages

On any phone or laptop on the same wifi, open `http://<mac-name>.local:<port>`
and enter that account's PIN. The `.local` address keeps working when the IP
address changes. Use **Install as an app** to keep each page one click away.

### Update

Run the install command again on each Mac. PINs, settings and coins are kept, and
running accounts restart on the new version by themselves.

```bash
sudo env PATH="$PATH" npx --prefer-online monkguard@latest install-for anya
```

The admin page shows the running version beside its title. If npm says `ETARGET`
just after a new release, wait a few minutes and try again.

### Address, PIN, removal

An account set up with `install-for` has no `monk` command, so run these from
your administrator account:

```bash
# where is its admin page?
sudo -u anya -H "$(command -v node)" /usr/local/lib/monkguard/dist/index.js address

# forgotten PIN: set a new one
sudo -u anya -H "$(command -v node)" /usr/local/lib/monkguard/dist/index.js set-pin <new-pin>

# remove it (while they are logged in; add --purge to delete settings too)
sudo launchctl asuser "$(id -u anya)" sudo -u anya -H "$(command -v node)" /usr/local/lib/monkguard/dist/index.js uninstall
```

### A phone or laptop cannot open the page

- Check it is on the same wifi as the Mac, not a guest network.
- New router or wifi name? On the guarded Mac itself, open
  `http://127.0.0.1:8787` (use that account's port), then **More > Trust the
  network I am on now**.
- If the Mac's firewall is on, allow MonkGuard (or `node`) to receive connections.

---

## Using it

The page has one card at the top that tells you what is happening right now:

> **Blocking now**
> Reels, games and long videos are stopped until 4:00 PM
>
> Pause blocking for  `15 min`  `1 hour`  `Until 10 PM`

A **pause** allows everything for that long, then blocking comes back by itself.
It does not change the setting below, so "Always" is still "Always" afterwards.
**Resume blocking now** ends a pause early.

Underneath, one setting decides when it blocks at all:

| | |
|---|---|
| **My schedule** | Blocks except during the free times you set. The normal choice. |
| **Always** | Blocks all day, ignoring the schedule. |
| **Never** | Blocks nothing until you change it back. |

**Free time windows** is where you say when the rules are off — after school,
weekend mornings, whatever suits. Inside a window nothing is enforced at all.
Everything outside them is focus time.

**Blocked sites** (under *Limits*) shows the five sites most families care about,
with the rest of the built-in list one tap away and searchable. Type any site
address into the box to add your own, and remove it again when you like.

**Coins** turn good time into fun time. Watching a learning video, or reading on a
reading site (Wikipedia, Britannica, NCERT and others, with your own to add), earns
coins, and 1 coin buys 1 minute of fun video. You set one number on the Coins card:
how many minutes of good work earn a coin, from 1 to 10 (or Off). The break and
time-used-up screens show the coins stacked in gold, with links to things to read.
When the day's fun video is used up, your child can spend coins there on more minutes.
A small 🧘 counter in the menu bar shows the balance; it has no Quit entry. Coins never
buy reels, games or breaks, and a paused video earns nothing.

**Certificates.** A day on which your child earns coins and uses none gets a Day
certificate. Seven days back to back get a Weekly one. A day with coins used, or with
nothing earned, starts the run again. They are shown on the break screen, and from
**My coins and certificates** in the menu bar.

**Cash.** A coin can also be handed in for money, at your price (starting at $0.50, at
most $10 a week; both are yours to change, and a price of 0 switches cash off). Your
child asks on the Mac, you pay by hand and press **I paid it**, or **Decline** and the
coins go back. MonkGuard never moves money. Remember that time in a listed app counts
while the mouse moves, so keep a weekly limit you are happy to pay. The admin page shows
how many coins were watched, taken as cash or kept.

**A message.** Type one on the admin page and it appears at the top right of the Mac
once somebody is there, and on the coins screen.

**Making things pays 1:1.** Claude, Antigravity and ChatGPT are on the exceptions list
with a coin time of 1 minute: every minute in them, while typing or moving the mouse,
earns a whole coin. Beside every entry on that list you choose its own time, or no coins.

Visiting a page is not enough. Front pages and searches never count, a page pays
nothing for its first minute, counting stops after a minute without scrolling or
typing, and one page pays for at most 10 minutes a day. It cannot tell whether your
child understood what was on the page.

**Messages** are a gentle word at the top right of the screen, such as "You are the
creator of your future": one after every 5 minutes of fun video or games (free time
included), and one when something blocked is opened. It closes itself after a few
seconds. Change the words on the admin page, or remove them all to switch it off.

**Banned and open right now** lists every banned app and tab that is open on the
Mac at this moment: a game, Firefox, a reel, a game site in a browser tab. Press
**Close** and it is closed straight away. Only what is on that list can be closed,
so the page cannot be used to stop anything else.

---

## What it actually does

During focus time, on that Mac:

- **Reels and shorts stop.** YouTube Shorts, Instagram Reels, TikTok, Facebook
  Reels. The page is replaced with a calm screen saying when it comes back.
- **Games stop.** Installed games get a warning first — *"closing in 60 seconds,
  save your game now"* — then close. Browser games like Poki and CrazyGames are
  blocked too.
- **Chess is allowed.** The Mac's Chess app and `chess.com/play/online` are on the
  **Exceptions (allowed list)** from the start. Add any other app or site you are happy
  with, or remove these. Each entry has its own coin time; chess starts with none.
- **Long video sessions get a break.** After 25 minutes of watching in a row,
  five minutes off, however much daily time is left.
- **Fun video has a limit for each part of the day** (30 minutes to start with).
  The day has four parts of six hours, from midnight, and time left unused does not
  carry over. You can switch it to one limit a day. Lessons do not
  count against it.
- **Songs are free.** Listening to music is not screen time, so it is unlimited.
  A music video is watching, so that is counted. You can change which.

It can tell a maths lesson from a Fortnite montage by reading the video's title
and channel, with no AI needed.

When it sees an app it does not recognise behaving like a game, it does **not**
close it. It asks you, once, with two buttons. Your answer sticks.

---

## Questions people ask

**Two children, two Macs, or several accounts?**
Each is set up and controlled separately. See the
[admin guide](#admin-guide-more-accounts-and-more-macs).

**Can my child just quit it?**
It restarts within seconds. More usefully, you see the gap: *"MonkGuard was not
running for 6 minutes at 7:12 PM"*. If they know the Mac's admin password they
can remove anything, so the real answer is to give them a standard macOS
account, not an administrator one.

**Why does it close Firefox?**
Firefox gives no way to see which page is open, so during focus time it cannot
be checked — it is closed instead, with a note asking them to use Safari or
Chrome. You can switch this off.

**Does it work when I'm away from home?**
Your phone needs to be on the same wifi as the Mac. There is no cloud, by
design: a family tool should not need a company's servers to tell a laptop to
pause YouTube.

**What if I take the Mac to a café?**
Then only the Mac itself can open the page. MonkGuard answers other devices
only on the network you told it is home, so a laptop on a public network cannot
be poked at by strangers. You do not have to remember to switch anything off.

**I forgot the PIN.**
On the Mac itself: `monk set-pin <new-pin>`. For an account you set up with
`install-for`, see [Address, PIN, removal](#address-pin-removal).

**How do I remove it?**
`monk uninstall`, or `monk uninstall --purge` to delete its settings
and history too. Nothing is left behind.

---

## Is it safe to run?

- **Nothing leaves the Mac.** No accounts, no telemetry, no servers. The only
  outside request is asking YouTube for a video's title, so it can tell a lesson
  from a prank. If you choose to add a Claude API key, titles it cannot decide
  are also sent to Claude.
- **Your PIN is never sent over the wifi**, not even when you log in. The page
  proves it knows the PIN without transmitting it, so there is nothing to
  capture.
- **Only your home network** can reach the page, and only devices on it.
- **No third-party code at run time.** It runs on Node.js alone; TypeScript is
  used only to build it.

---

## For developers

```bash
git clone https://github.com/sandipsahoo2k2/monkguard.git && cd monkguard
npm install && npm test        # 211 tests, no real browser or apps needed
node dist/index.js probe       # one detection pass, printed
```

The detection logic is pure and lives in `src/domain`, behind small interfaces
in `src/domain/ports.ts`. macOS only appears in `src/platform/macos`, and the two
are joined in one place, `src/app/wiring.ts` — which is why the rules are tested
with fakes and no simulator.

The lists worth contributing to are in `src/domain/patterns.ts`: shorts
patterns, game sites, learning sites, music markers and the keyword weights.
A new rule is a file in `src/domain/rules/` plus one line in its `index.ts`.

---

## License

Created and owned by [Sandeep Sahoo](https://github.com/sandipsahoo2k2).

| You may | You may not |
|---|---|
| Use it, at home or anywhere, free | Sell it, changed or unchanged |
| Read, copy and change the code | Charge for a product, hosting or support whose value mainly comes from it |
| Share it, or your changes, for free | Remove the owner's notices or pass it off as your own |
| Contribute back ([how](CONTRIBUTING.md)) | Use the MonkGuard name for your own version |

This table is a summary. The [LICENSE](LICENSE) file is what counts: Apache 2.0
with the Commons Clause. Because it forbids selling, this is "source-available"
rather than open source in the OSI sense. For commercial permission, ask the
owner.
