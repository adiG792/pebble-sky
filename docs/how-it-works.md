# How it works

This page follows a request through Pebble Sky, for people who want to know what
happens on their computer and for those who want to change it.

## The life of a request

1. **You ask.** By voice, in the bar, or with a [device](devices.md). Speech turns
   into text on your computer, unless you chose a live model.
   While it's muted, the microphone itself is off. In Settings, you can have
   Chromium take what the computer plays out of the sound before anything listens to it.
   The microphone key of a Mac arrives through an event tap. It looks only at the
   number of each key, keeps this one, and is gone as soon as Pebble quits or crashes.
   (`app/mic-key.js`)
2. **Pebble does what it can by itself.** “Scroll down”, “Open Calculator” or “Click
   Save” run right away. No AI is asked and no picture leaves the computer.
   (`app/commands.js`, `app/reflex.js`)
3. **Pebble looks.** Otherwise it takes one picture of the screen, without its own bar
   in it, and sends it with your words to the AI you chose.
4. **Your AI decides.** It answers, or it calls the one tool it has, `desktop`, with
   one to eight steps. For each step it says whether it pays, deletes, sends, moves,
   runs or agrees to something. If a target is small, it can ask for a close-up first.
5. **Pebble makes sure.** A wrong or incomplete call never runs. See below.
6. **It clicks and types**, then looks again and goes on from step 4. A click needs a
   picture from after the last change, so a list of steps stops there.
7. **It checks the result.** When the AI says that it's done after a longer task,
   Pebble looks once more.

## What keeps it safe

The AI only suggests steps. The app decides, and nothing that an AI, a web page or a
device says can change that.

- **It asks you.** The app reads the real name of the button under the pointer, the
  app in front and the key. That and what the AI says decide if a step matters. The AI
  can only add a question, never remove one. (`app/controls/cost.js`)
- **A yes is for one step.** Before the click, Pebble compares the place with the
  picture that the AI saw. If the button moved or another window came forward, it
  looks again instead. (`app/controls/guard.js`)
- **Only show me.** With this choice in Settings › Ask before, every step that isn't a
  mark on the screen is held back, whatever the AI was told.
  (`app/show-only.js`)
- **You can take over.** Typing or pressing Escape stops it. Nothing is sent after
  that.
- **It doesn't go on forever.** After 20 looks for one request it pauses and asks you
  to have a look. Settings › More › Longer tasks changes that to 10 or 40.

## Checking the result

An AI can say “Done” while a part is still missing. After three or more turns of
clicking and typing, Pebble asks one more question, in a conversation of its own:

- It sends your request, the steps that really ran, what the AI said, and a new
  picture. The answer can only be words. A step in it is ignored.
- **Done:** you get the answer.
- **Something is missing:** the AI goes back to work once and does only that. If it's
  still missing afterwards, you hear about it.
- **It can't tell:** you hear that too. Some results don't show on a screen.
- If the check fails or takes too long, you get the answer as if there had been none.

Starting to type or click yourself during the check isn't a pause. Pebble just doesn't
do anything more after that.

It costs one more request to your AI. Settings › More › Longer tasks turns it off or on
for every task. ChatGPT, live models and the private model run a request in their own
way and don't have it yet. (`app/finish-check.js`)

## When a service is busy

If a service is overloaded or restarting, or the connection breaks before an answer
starts, Pebble asks again, up to twice within 15 seconds. That's safe because nothing
was clicked for that request yet. Over a limit it only waits if the service says how
long, up to 10 seconds. A wrong key or a missing model is reported at once.
(`app/retry.js`)

## What Pebble did

Settings › More › What Pebble did lists the last 50 requests with the time, the steps,
the questions you answered, the result of the check, and how many pictures of your
screen went to which AI. It has no pictures, and of typed text only the length.

It's only in memory until you turn on **Keep it after quitting**. Then it's in
`record.json` next to Pebble's settings, readable only by your user. Turning it off
deletes the file. (`app/record.js`)
