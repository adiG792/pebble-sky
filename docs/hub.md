# Use a Raspberry Pi or an always-on PC

If Claude Code, Antigravity or Muse is signed in on a Raspberry Pi, a home server
or a PC that is always on, your other computers can use it. The hub is one small
program for that. It needs [Node.js](https://nodejs.org) 22.13 or later and
nothing else.

## Set it up

1. On the Pi or PC, install one of the tools and sign in to it in a terminal:
   [Claude Code](https://code.claude.com/docs/en/setup) (`claude`),
   [Antigravity](https://antigravity.google/docs/cli/) (`agy`) or Muse (`muse`).
2. Download `Pebble-Sky-…-hub.zip` from the
   [latest release](https://github.com/adiG792/pebble-sky/releases/latest), unzip
   it, and in that folder run:

   ```sh
   node bin/pebble-sky-hub.js
   ```

   In a checkout of the whole project, `npm run hub` does the same. The hub shows
   an address and a key.

3. In Pebble Sky on your computer choose **Connect your own server** and enter the
   address and the key. Then choose a model:

   | Model                                           | Good for                           |
   | ----------------------------------------------- | ---------------------------------- |
   | `claude-quick`, `agy-quick`, `muse-quick`       | Most requests                      |
   | `claude-careful`, `agy-careful`, `muse-careful` | Long tasks. Uses more of your plan |

   You only see the tools that are installed on the hub.

## Keep it running

On a Raspberry Pi or another Linux computer, save this as
`~/.config/systemd/user/pebble-sky-hub.service`, with the folder where you put it:

```ini
[Unit]
Description=Pebble Sky hub

[Service]
ExecStart=/usr/bin/env node %h/Pebble-Sky-hub/bin/pebble-sky-hub.js
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure

[Install]
WantedBy=default.target
```

Then:

```sh
systemctl --user enable --now pebble-sky-hub
loginctl enable-linger "$USER"
journalctl --user -u pebble-sky-hub    # shows the address and the key
```

If Antigravity asks for a sign-in although it has one, add
`Environment=SSH_CONNECTION=1` under `[Service]`. Without a desktop session it
otherwise looks for a keyring.

## Options

```
--port 47616       the port
--host 0.0.0.0     the address to listen on. 127.0.0.1 is this computer only
--config FILE      where the key is kept (~/.config/pebble-sky/hub.json)
```

Delete the key file and restart the hub to get a new key.

## Safety

- Whoever has the key can use your AI plan. Don't share it.
- The connection is plain HTTP. On a network you share with others, somebody could
  read it, including pictures of your screen. Use it at home, or through a VPN such
  as Tailscale. Never forward the port from the internet.
- The tools run without a shell and can't change files. They see what Pebble Sky
  sends, and answer with text or one action.

The hub speaks the usual `/v1/chat/completions` format, so any other server with a
model that sees pictures and can call tools works in the same place.
