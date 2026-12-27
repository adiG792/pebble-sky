# Connect a small device

A button on your desk, a charm with a light, a microcontroller you soldered
yourself: anything on your network that can open a WebSocket can work with Pebble
Sky. It can start Pebble listening, send it a request, stop it, and show how the
request is going.

> A separate open-source project with the files to make your own charm is
> planned. It will be linked here. You don't need it to build something now:
> everything a device needs is on this page.

## What a device can and can't do

- It can start listening, stop, and send a request as text.
- It gets one of six states and a few words about the request. It never gets your
  screen, your voice or your files.
- It can't approve anything. What Pebble asks before doing, it still asks on the
  computer.

Devices are off until you turn them on. Only addresses on your own network and
Tailscale are answered, and web pages are refused.

The connection isn't encrypted. Someone who can record the traffic on your network
could copy a device's token and send requests with it. Use it on a network you
trust, and remove a device you no longer have.

## Try it without any hardware

1. In Pebble Sky open **Settings › More › Devices**, turn it on and choose to pair
   a device. You see an address and a six-digit code.
2. In a checkout of this project, after `npm install`:

   ```sh
   node examples/device.js 192.168.1.20:47615 123456
   ```

3. Press Enter to make Pebble listen, type `s` to stop, or type a request.

[`examples/device.js`](../examples/device.js) is short, and it is a complete
device. Next time, start it without the code.

## Protocol 1

Everything is JSON over HTTP and WebSocket, on port `47615`.

### Find it

`GET /v1` answers `{"app": "Pebble Sky", "protocol": 1}`.

### Pair once

```http
POST /v1/pair

{"code": "123456", "name": "Desk charm"}
```

The answer is `{"id": "…", "token": "…", "protocol": 1}`. Save the token on the
device. Pebble keeps only a hash of it, so it can't be shown again.

A code works once and for five minutes. Five wrong tries end it. Errors look like
`{"error": "wrong_code"}`:

| Error              | Meaning                                                |
| ------------------ | ------------------------------------------------------ |
| `not_pairing`      | No code is open. Choose to pair again                  |
| `wrong_code`       | The code is different                                  |
| `too_many_devices` | Ten devices are paired. Remove one                     |
| `not_allowed`      | The address isn't on your network, or a web page asked |

### Connect

Open a WebSocket to `/v1/connect` with the header `Authorization: Bearer TOKEN`.
Pebble sends a hello and the current state:

```json
{"type": "hello", "app": "Pebble Sky", "protocol": 1, "computer": "my-mac"}
{"type": "state", "state": "idle", "text": ""}
```

### Send

| Message                                       | What happens                                           |
| --------------------------------------------- | ------------------------------------------------------ |
| `{"type": "listen"}`                          | Pebble listens, like pressing its shortcut             |
| `{"type": "ask", "text": "open my calendar"}` | Pebble does this. Up to 500 characters                 |
| `{"type": "stop"}`                            | Everything stops                                       |
| `{"type": "ping"}`                            | Nothing. For devices that can't answer WebSocket pings |

### Receive

`{"type": "state", "state": "working", "text": "Clicking New event"}`, whenever it
changes. `text` has at most 120 characters and may be empty.

| State       | An idea for a light                               |
| ----------- | ------------------------------------------------- |
| `idle`      | Off                                               |
| `listening` | Breathing white                                   |
| `working`   | Slow violet                                       |
| `needs_you` | Amber. Pebble waits for an answer on the computer |
| `done`      | Green for a second                                |
| `failed`    | Red for a second                                  |

Treat a state you don't know as `idle`, and ignore messages you don't know, so
your device keeps working with later versions.

### Stay connected

- Pebble sends a WebSocket ping every 30 seconds. A device that doesn't answer is
  disconnected before the next one.
- Reconnect after a drop, waiting 1 second and then twice as long each time, up to
  30 seconds.
- More than 30 messages in 10 seconds close the connection.
- A `401` when connecting means that the device was removed. Pair again.
