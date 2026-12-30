<p align="center">
  <img src="docs/images/banner.png" alt="Pebble Sky. Say it or type it, and your computer does it. Bob, its mascot, waves." width="100%">
</p>

<p align="center">
  A free, open-source AI assistant that uses your Mac or Windows PC for you.<br>
  It asks first when it matters, checks its work, and shows you every step.
</p>

<p align="center">
  <a href="https://github.com/adiG792/pebble-sky/releases/latest"><img src="https://img.shields.io/github/v/release/adiG792/pebble-sky?label=download&color=8b5cf6" alt="Latest release"></a>
  <a href="https://github.com/adiG792/pebble-sky/actions/workflows/ci.yml"><img src="https://github.com/adiG792/pebble-sky/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8b5cf6" alt="MIT license"></a>
</p>

<p align="center">
  <b>
  <a href="#install">Install</a> &nbsp;·&nbsp;
  <a href="#what-it-does">What it does</a> &nbsp;·&nbsp;
  <a href="#choose-your-ai">Your AI</a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="#documentation">Docs</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">What’s new</a>
  </b>
</p>

<p align="center">
  <img src="docs/images/teaser.gif" alt="You type a request. Pebble Sky asks before it sends, then lists every step it took." width="720"><br>
  <sub>Staged with the app’s own screens and made-up data.</sub>
</p>

## Install

**1. Paste one line.** It downloads the latest release, compares it with its checksum, and
opens the app.

On a **Mac**, in Terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/adiG792/pebble-sky/main/install.sh | sh
```

On **Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/adiG792/pebble-sky/main/install.ps1 | iex
```

**2. Choose your AI.** Setup finds what you have, such as Claude Code or ChatGPT.

**3. Say what you want.** Press **Control–Space** or click Bob.

You need macOS 13 or later, or Windows 10 or 11. Run the same line again to update. You can
read [`install.sh`](install.sh) and [`install.ps1`](install.ps1) first.

<details>
<summary><b>Or download it yourself</b></summary>

Get the file from the [latest release](https://github.com/adiG792/pebble-sky/releases/latest):

| Your computer | File |
|---|---|
| **Mac** with Apple silicon (M1 or later) | `Pebble-Sky-…-mac-arm64.dmg` |
| **Mac** with Intel | `Pebble-Sky-…-mac-x64.dmg` |
| **Windows** | `Pebble-Sky-…-win-x64-Setup.exe` |

The apps have no paid certificate, so your computer warns you about a file from a browser.

- **Mac:** open the `.dmg` and drag Pebble Sky to Applications. Open it, and choose **Done**
  when macOS says that it can't check the app. Go to **System Settings › Privacy &
  Security**, scroll down, and choose **Open Anyway**. You only do this once.
- **Windows:** run the `Setup.exe`. If Windows protects your PC, choose **More info**, then
  **Run anyway**.

To check a download, compare it with `SHA256SUMS.txt` on the release page:
`shasum -a 256 FILE` on a Mac, or `Get-FileHash FILE` in PowerShell.

</details>

<details>
<summary>Turn on “Click and type” on macOS 27</summary>

Apple moved this switch. Depending on your version, look in **System Settings › Privacy &
Security** for:

| macOS | Where |
|---|---|
| 26 and earlier | **Accessibility** |
| 27.0 to 27.2 | **Device Control and Data Access** |
| 27.3 and later | **System & App Protection Override** |

On 27.3, press **+** below the list, choose Pebble Sky, choose **Override System
Protections**, press **OK** at each line, then **Allow System & App Protection Override**,
enter your password, and choose **Modify Settings**.

If a switch is on and Pebble still says it's off, remove Pebble Sky from the list with
**−** and add it again.

</details>

<details>
<summary>When macOS asks for permissions again</summary>

What you allow stays allowed when you update, from 0.11.2 on. **The update to 0.11.2 itself
asks for everything once more:** the microphone, the screen, and clicking and typing. Older
versions each had a different signature, so macOS took every update for a new app. Now they
all carry the same one.

Two questions can still come back, and Pebble can't change that:

- About once a month, macOS asks whether Pebble may go on seeing your screen. It asks this
  about every app that does.
- After an update, macOS may ask for your login password once, so Pebble can read the API
  keys you saved.

</details>

## What it does

- **“Reply to Sam that Friday works.”** It finds the button, writes the text, and asks
  before it sends.
- **“Where do I turn on captions?”** It points to the place on your screen.
- **“Where did I go over budget?”** It reads the sheet in front of you and explains it.
- **“Open Calculator”, “Scroll down”, “Click Save”.** These run on your computer right
  away, without an AI.

You see its pointer move, so you can follow every step. Keep talking while it works and
it follows what you say now. **Escape stops everything.**

### You stay in charge

<p align="center"><img src="docs/images/charge.png" alt="Settings: when Pebble asks, how it checks its work, and what it did" width="100%"></p>

- **Choose when it asks.** Only when it matters, before every click, or never. With **Only
  show me**, the AI points and explains, and you do the clicking.
- **It checks its work.** After longer tasks it looks once more. If a part is missing, it
  goes back and does it. If it can't tell, it says so.
- **See what it did.** Settings lists your last requests with every step, what you allowed,
  and how many pictures of your screen went to which AI. The list stays on your computer.
- **Mute it with one press.** The microphone is off until you turn it on again. On a Mac,
  the microphone key of the keyboard does it too, without interrupting Pebble's work. It
  can also ignore a video or music that your computer plays.

*Mute is new in 0.11.1.*

## Choose your AI

You can switch any time.

<p align="center"><img src="docs/images/setup-ai.png" alt="Setup: choose your AI" width="640"></p>

| What you have | How it works |
|---|---|
| **Claude Code, Antigravity or Muse** in your terminal | If `claude`, `agy` or `muse` is signed in on this computer, choose it and start. No key |
| **ChatGPT** | Sign in with your account |
| **An API key** | OpenAI, Google, OpenRouter, Vercel, DeepSeek and more |
| **A Raspberry Pi or a PC that is always on** | It runs the small [Pebble Sky hub](docs/hub.md), and all your computers share its AI |
| **Your own server** | Anything with a `/v1/chat/completions` address and a model that sees pictures |
| **Nothing** | A private model on this computer. One 1.9 GB download, and no account |

<details>
<summary>About using a Claude, Google, Meta or ChatGPT plan</summary>

Pebble Sky starts the official tool that you installed and signed in to. It never sees
your password or token. Requests count toward your plan, and the provider's terms apply
to you. Providers may limit how a personal plan is used with other apps. If you're not
sure, or for work, use an API key.

</details>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
    <img src="docs/images/how-it-works-light.svg" alt="You ask. Pebble looks at the screen, your AI decides, Pebble makes sure, then clicks and types and looks again. After longer tasks it checks the result." width="100%">
  </picture>
</p>

Your AI only suggests steps. Pebble decides whether they run: it looks at what's really
under the pointer, asks you when it matters, and stops when you take over. The AI can't
answer that question for you, and neither can a web page.
[More about how it works](docs/how-it-works.md)

## What’s in this repository

| Part | What it does | Start here |
|---|---|---|
| **The app** | Bob, the bar and setup, for Mac and Windows | [Install](#install) |
| **The terminal command** | Runs a request from a script, with limits and a record. From source | [`docs/cli.md`](docs/cli.md) |
| **The hub** | Shares the AI of a Raspberry Pi or a PC that is always on | [`docs/hub.md`](docs/hub.md) |
| **Devices** | A button or a light on your desk that works with Pebble | [`docs/devices.md`](docs/devices.md) |

## Make it yours

<p align="center"><img src="docs/images/settings.png" alt="Settings, switching AI, and devices" width="100%"></p>

Choose its shortcut and how fast it moves, and give it your own instructions. It speaks
English, 한국어, 简体中文 and 繁體中文.

Small devices can start it listening and show when it's working or needs you.
[The protocol](docs/devices.md) fits on a page, and you can try it in a terminal today with
[`examples/device.js`](examples/device.js). A separate open-source project with the files to
make your own charm is planned. It will be linked here.

## Privacy

There is no account for Pebble Sky and no tracking.

| What | Where it goes |
|---|---|
| Your voice | Turned into text on this computer on Mac and Windows. A live model that you choose hears you directly |
| What your computer plays | Nowhere. Pebble only listens to it if you turn that on, to remove it from your voice |
| Keys you press | Nowhere. On a Mac, Pebble only looks for the microphone key, to mute itself |
| Pictures of your screen | To the AI you chose, only when a request needs one or to check its result |
| Quick commands, like “Scroll down” | Nowhere |
| What Pebble did | Nowhere. It's gone when you quit, unless you choose to keep it on this computer. It has no pictures, and only the length of what was typed |
| Keys | In your system's protected storage |

With the private model on this computer, nothing leaves it. Pebble asks before it sends,
buys, deletes or moves something. An AI can still make mistakes, so watch it work and read
[what to know before you let it act](SECURITY.md#before-you-let-it-act).

## Good to know

- This is an early version. Muse was tested without a real Meta account, so please
  [tell us](https://github.com/adiG792/pebble-sky/issues) how it goes.
- The check of the result works with Claude Code, Antigravity, Muse, API keys and your own
  server. It isn't there yet for ChatGPT, live conversations and the private model.
- Volume, music, dark mode and battery work without an AI on the Mac only.
- While Pebble runs on a Mac, the microphone key mutes Pebble instead of starting Dictation.
  Settings › Voice gives it back. If your F-keys work as function keys, press Fn with it.
  Without that key, use ⇧⌘M in the bar.
- Ignoring what your computer plays needs macOS 14.2 or Windows 11. macOS asks you to allow
  “System Audio Recording” for it.
- On Windows for ARM the app runs in emulation, and the private model is slow.
- Linux runs from source. There is no download yet.

## Run it from source

You need [Node.js](https://nodejs.org) 22.13 or later.

```sh
git clone https://github.com/adiG792/pebble-sky.git
cd pebble-sky
npm install
npm start
```

`npm run doctor` tells you if something is missing. On a Mac started this way, the
permissions belong to your terminal app. To give them to Pebble instead, start it with
`open -n node_modules/electron/dist/Electron.app --args "$PWD"` and allow **Electron**.
Without `npm run servers`, voice needs an AI that hears you.

## Documentation

| Topic | Where |
|---|---|
| How a request runs, and what keeps it safe | [How it works](docs/how-it-works.md) |
| Requests from a terminal or a script | [The terminal command](docs/cli.md) |
| Sharing one AI between your computers | [The hub](docs/hub.md) |
| Making a device | [Devices](docs/devices.md) |
| Before you let it act, and reporting a problem | [Security](SECURITY.md) |
| Changing the app or a translation | [Contributing](CONTRIBUTING.md) |

## Credits and license

[MIT](LICENSE). Pebble Sky is built on [Opensky](https://github.com/saadkamal/opensky) by
Saad Kamal and contributors, and Bob's 3D character is by Sourav Dey. Their notices are in
the [license](LICENSE). Speech uses
[whisper.cpp](https://github.com/ggml-org/whisper.cpp), and the private model uses
[llama.cpp](https://github.com/ggml-org/llama.cpp).

Checking the result, the record, adjustable limits and asking a busy service again were
inspired by [NOCA](https://github.com/NVIDIA/NOCA), a research toolkit by NVIDIA. No code or
artwork from it is used here.

Pebble Sky is an independent project. It isn't made or endorsed by Pebble smartwatch makers,
Anthropic, Google, Meta, NVIDIA, OpenAI, Apple or Microsoft. Their names belong to them.
