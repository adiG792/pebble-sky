<p align="center">
  <img src="assets/icon.png" width="128" alt="">
</p>

<h1 align="center">Pebble Sky</h1>

<p align="center">
  <b>Say it or type it, and your computer does it.</b><br>
  A free, open-source assistant for Mac and Windows that sees your screen, clicks and types,<br>
  and works with the AI you already have.
</p>

<p align="center">
  <a href="https://github.com/adiG792/pebble-sky/releases/latest"><img src="https://img.shields.io/github/v/release/adiG792/pebble-sky?label=download&color=8b5cf6" alt="Latest release"></a>
  <a href="https://github.com/adiG792/pebble-sky/actions/workflows/ci.yml"><img src="https://github.com/adiG792/pebble-sky/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8b5cf6" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/images/hero.png" alt="Bob, the Pebble Sky bar and its settings" width="100%">
</p>

## Download

| Your computer | Download |
|---|---|
| **Mac** with Apple silicon (M1 or later) | [`Pebble-Sky-0.10.1-mac-arm64.dmg`](https://github.com/adiG792/pebble-sky/releases/download/v0.10.1/Pebble-Sky-0.10.1-mac-arm64.dmg) |
| **Mac** with Intel | [`Pebble-Sky-0.10.1-mac-x64.dmg`](https://github.com/adiG792/pebble-sky/releases/download/v0.10.1/Pebble-Sky-0.10.1-mac-x64.dmg) |
| **Windows** | [`Pebble-Sky-0.10.1-win-x64-Setup.exe`](https://github.com/adiG792/pebble-sky/releases/download/v0.10.1/Pebble-Sky-0.10.1-win-x64-Setup.exe) |

You need macOS 13 or later, or Windows 10 or 11.
The [release page](https://github.com/adiG792/pebble-sky/releases/latest) also has
`.zip` files and checksums. The apps have no paid certificate, so your computer warns
you the first time. [Installing](#install) takes about a minute.

## What it does

Press **Control–Space** or click Bob, and say what you want.

- **“Reply to Sam that Friday works.”** It finds the button, writes the text, and asks
  before it sends.
- **“Where do I turn on captions?”** It points to the place on your screen.
- **“Where did I go over budget?”** It reads the sheet in front of you and explains it.
- **“Open Calculator”, “Scroll down”, “Click Save”.** These run on your computer right
  away, without an AI.

You see its pointer move, so you can follow every step. Keep talking while it works and
it follows what you say now. **Escape stops everything.**

## Choose your AI

Setup looks for what you have. You can switch any time.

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

## Install

### Mac

1. Open the `.dmg` and drag Pebble Sky to Applications.
2. Open it. macOS says that it can't check the app. Choose **Done**.
3. Go to **System Settings › Privacy & Security**, scroll down, and choose
   **Open Anyway** next to Pebble Sky. You only do this once.
4. Setup asks for the microphone, clicking and typing, and seeing the screen.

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

After an update, macOS may ask for these permissions again, because the app has no Apple
certificate. If a switch is on and Pebble still says it's off, remove Pebble Sky from the
list with **−** and add it again.

</details>

### Windows

1. Run the `Setup.exe`. If Windows protects your PC, choose **More info**, then
   **Run anyway**.
2. Pebble Sky opens by itself and shows you around.

### Check a download

Compare it with `SHA256SUMS.txt` on the release page: `shasum -a 256 FILE` on a Mac, or
`Get-FileHash FILE` in PowerShell.

## Make it yours

<p align="center"><img src="docs/images/settings.png" alt="Settings, switching AI, and devices" width="100%"></p>

Choose what Pebble asks before doing, its shortcut, how fast it moves, and give it your own
instructions. It speaks English, 한국어, 简体中文 and 繁體中文.

## Build a charm for it

Pebble Sky has an open connection for small devices: a button that starts it listening, a
light that shows when it's working or needs you. [The protocol](docs/devices.md) fits on a
page, and you can try it in a terminal today with
[`examples/device.js`](examples/device.js).

A separate open-source project with the files to make your own charm is planned. It will be
linked here.

## Privacy

There is no account for Pebble Sky and no tracking.

| What | Where it goes |
|---|---|
| Your voice | Turned into text on this computer on Mac and Windows. A live model that you choose hears you directly |
| Pictures of your screen | To the AI you chose, only when a request needs one |
| Quick commands, like “Scroll down” | Nowhere |
| Keys | In your system's protected storage |

With the private model on this computer, nothing leaves it. Pebble asks before it sends,
buys, deletes or moves something. An AI can still make mistakes, so watch it work and read
[what to know before you let it act](SECURITY.md#before-you-let-it-act).

## Good to know

- This is an early version. Muse was tested without a real Meta account, so please
  [tell us](https://github.com/adiG792/pebble-sky/issues) how it goes.
- Volume, music, dark mode and battery work without an AI on the Mac only.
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

On a Mac started this way, the permissions belong to your terminal app. To give them to
Pebble instead, start it with
`open -n node_modules/electron/dist/Electron.app --args "$PWD"` and allow **Electron**.
Without `npm run servers`, voice needs an AI that hears you.

[CONTRIBUTING.md](CONTRIBUTING.md) shows where everything is.

## Credits and license

[MIT](LICENSE). Pebble Sky builds on open-source work by Saad Kamal and contributors, and
Bob's 3D character is by Sourav Dey. Their notices are in the [license](LICENSE). Speech uses
[whisper.cpp](https://github.com/ggml-org/whisper.cpp), and the private model uses
[llama.cpp](https://github.com/ggml-org/llama.cpp).

Pebble Sky is an independent project. It isn't made or endorsed by Pebble smartwatch makers,
Anthropic, Google, Meta, OpenAI, Apple or Microsoft. Their names belong to them.
