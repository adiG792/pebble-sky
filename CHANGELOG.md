# Changes

## 0.11.2

- **The microphone key of a Mac's keyboard mutes Pebble** while Pebble runs, in any
  app. Pebble goes on with what it's doing. The key starts Dictation again when you
  quit Pebble, or if you turn this off in Settings › Voice. It needs no new
  permission.
- **Your Mac remembers what you allowed.** Every update used to make macOS forget the
  microphone, the screen, and clicking and typing. From now on all versions carry the
  same signature, so what you allow stays. **This update asks for all of it one last
  time.**
- Pebble doesn't take back a permission that you gave a moment ago. That could happen if
  you turned on the screen in System Settings and pressed Turn on access in Pebble
  before a restart.

## 0.11.1

- **Marks sit where they belong on a Mac.** Boxes and labels were too low by the
  height of the menu bar. Clicks were always in the right place.
- **Mute.** One press on the microphone in the bar turns it off, and one more turns
  it on again. ⇧⌘M or Ctrl+Shift+M in the bar and Pebble's menu do the same. It
  stays muted until you change it. A press on the bar while Pebble works also pauses
  the request, like any click there.
- **It can ignore what your computer plays,** so a video or music isn't taken for
  your voice. Pebble offers it once, and it's in Settings › Voice. It needs macOS
  14.2 or Windows 11. macOS asks you to allow it, and the sound is never saved or
  sent.

## 0.11.0

- **Pebble checks its work.** After longer tasks it looks once more before it says
  it's done. If a part is missing, it does that part. If it can't tell from the
  screen, it says so. Settings › More › Longer tasks changes when it checks. It
  works with Claude Code, Antigravity, Muse, API keys and your own server.
- **What Pebble did** in Settings › More lists your last requests with their steps,
  what you allowed, and how many pictures went to which AI. It stays on your
  computer and is gone when you quit, unless you choose to keep it.
- **Only show me**, a new choice in Ask before: your AI points and explains, and
  can't click or type.
- A service that is busy for a moment gets asked again, up to twice, before Pebble
  gives up. Nothing was clicked for a request like that, so nothing runs twice.
- You choose after how many looks at the screen Pebble pauses: 10, 20 or 40.
- One line in a terminal installs or updates the app on Mac and Windows.
- The terminal command works with Claude Code, Antigravity and Muse, has limits
  (`--looks`, `--minutes`), a record (`--record`), `--show`, and `--doctor`, which
  tells you what is missing.
- Models that send their steps as text inside a call work now.

## 0.10.1

- Setup goes on after you choose Claude, Antigravity or Muse. It used to start
  over from the first page.
- Setup names all three, also when only one is installed, and shows the install
  command for your computer with a Copy button.
- Muse is found where its Windows installer puts it.

## 0.10.0

The first public release.

- Works with the AI you have: ChatGPT, Claude Code, Antigravity, Muse, an API key,
  your own server, or a model on your computer.
- The hub shares the AI that is signed in on a Raspberry Pi or an always-on PC.
- Small devices on your network can start a request and show how it's going.
- Downloads for Mac and Windows.
