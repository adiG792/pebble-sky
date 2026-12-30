# The terminal command

`pebble-sky-cli` runs a request without the app's windows. It's for scripts and for
trying things out, and it comes with the [source](../README.md#run-it-from-source).

```sh
npm run doctor                                     # is everything ready?
npm run cli -- --provider claude "Open the calendar and tell me what's on Friday"
```

`--doctor` clicks and types nothing. If something is missing, it names it, such as a
program that Linux needs or an AI to use:

```
✓ Screen capture: The test picture was discarded.
✓ Display: 1280 × 800 · 100%
✓ Keyboard focus: The active window was identified.
✓ Pointer: Position checked without clicking.
✓ Your AI: Installed: claude. Add --provider claude.
```

## Choose an AI

| `--provider`                      | What it needs                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `claude`, `agy`, `muse`           | The tool, installed and signed in. `--model quick` or `careful`                              |
| `chatgpt`                         | The Codex CLI, signed in with `codex login`                                                  |
| `ollama`                          | Ollama with a model that sees pictures                                                       |
| `openrouter`                      | `OPENROUTER_API_KEY`                                                                         |
| `vercel`                          | `AI_GATEWAY_API_KEY`                                                                         |
| `custom`, such as [a hub](hub.md) | `PEBBLE_SKY_CUSTOM_BASE_URL` and `--model`. If it has a key, `PEBBLE_SKY_CUSTOM_API_KEY` too |

With one of the keys set, you can leave out `--provider`. Commands like “scroll down”
need no AI at all.

## Options

| Option          | What it does                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `--show`        | The AI only points and explains. It can't click or type                                                                 |
| `--check WHEN`  | [Checks the result](how-it-works.md#checking-the-result): `never`, `long` (after longer tasks, the default) or `always` |
| `--looks N`     | Stops a request after this many looks at the screen. 20 without it                                                      |
| `--minutes N`   | Stops a request after this time                                                                                         |
| `--record FILE` | Adds one line of JSON for each request: the steps, the pictures sent and the end                                        |
| `--json`        | Prints every event as a line of JSON                                                                                    |
| `--slow`        | Moves the pointer slowly                                                                                                |

Without a request it reads one from each line of its input. It ends with 0 if all went
well, 1 if a request failed, 2 for a wrong option, and 130 after Ctrl+C. Press Ctrl+C
once to cancel a request and twice to leave.

## It still asks you

Clicks and most keys of an AI wait for you. The command shows the steps and a new code
each time, and reads your answer from the terminal itself. A script or the AI can't
type it, so without a terminal nothing is clicked. There is no option that turns this
off.

The record holds no typed text, only its length. Your requests are in it, and the file
is readable only by your user.
