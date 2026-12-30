# Security

Pebble Sky sees your screen and can click and type, so please report problems with
care.

**[Report a vulnerability privately](https://github.com/adiG792/pebble-sky/security/advisories/new).**
Include the version, your system and steps with made-up data. Leave out keys,
recordings and pictures of your own screen. Fixes go into the latest release.

Good things to report: a way around a question Pebble should ask, input after Stop,
data sent somewhere the README doesn't mention, a way into the device or hub
connection, or a download that differs from its checksum.

## How the Mac app is signed

Every release for the Mac carries the same self-made certificate, so macOS recognises an
update and keeps what you allowed. Its public half is in
[`packaging/mac-certificate.crt`](packaging/mac-certificate.crt). Apple didn't check it, so
it doesn't replace the checksum. To see it on an installed app:
`codesign -d -r- "/Applications/Pebble Sky.app"`.

The key is only in this repository's GitHub secrets. An app signed with it could use what
you allowed Pebble Sky, so a report that it leaked is urgent.

## Before you let it act

An AI can misread a request, choose the wrong button, or follow instructions hidden
in a web page. Pebble checks actions on your computer and asks before important
ones, but it can't know the result of every click.

- Watch it work, and close windows it shouldn't see.
- Start with **Only show me** in Settings › Ask before if you want to see what it
  would do. The app itself holds back every click of the AI then.
- “It’s done” and the check of the result are the opinion of an AI that looks at a
  picture. Look yourself when it matters.
- Settings › More › What Pebble did shows each step afterwards. If you keep that
  list, it's a file that only your user can read, but it isn't encrypted.
- Press Escape, or Stop, to end everything. What was already clicked stays.
- Only connect a server you trust to see your screen.
- Only turn on devices or the hub on a network you trust. Neither connection is
  encrypted.
