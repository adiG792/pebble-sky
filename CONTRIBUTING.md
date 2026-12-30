# Contributing

Bug reports, fixes, translations and new devices are welcome. For a larger change,
please open an issue first, so nobody does the work twice.

## Start

You need Node.js 22.13 or later. On Windows and Mac nothing else is needed to run it.

```sh
git clone https://github.com/adiG792/pebble-sky.git
cd pebble-sky
npm install
npm start
```

| Command                  | What it does                                                   |
| ------------------------ | -------------------------------------------------------------- |
| `npm run check`          | Formatting and all tests                                       |
| `npm run smoke`          | Drives the real app with a pretend AI                          |
| `npm run doctor`         | Tells you what is missing on this computer                     |
| `npm run pack`           | Builds the app in `dist/`. Needs Git, CMake and a C++ compiler |
| `npx prettier --write .` | Fixes the formatting                                           |

The Mac app you build yourself, or in a fork, has an ad hoc signature. macOS takes each
such build for a new app and asks for its permissions again. Releases are signed with one
certificate, and `npm run test:mac-signature` checks on a Mac that an update stays the same
app. To sign the releases of your own fork, delete `packaging/mac-certificate.crt`, put your
repository in `package.json`, and run `node scripts/make-mac-certificate.js`.

On Linux run the smoke test with `xvfb-run -a npm run smoke`.

## Where things are

| Folder                                                  | What's in it                                              |
| ------------------------------------------------------- | --------------------------------------------------------- |
| `app/main.js`                                           | Starts everything and decides what happens with a request |
| `app/controls`, `app/native.js`                         | Reading buttons, clicking and typing on each system       |
| `app/cli.js`, `app/ai.js` and one file for each service | The AI connections                                        |
| `app/devices.js`                                        | The [device](docs/devices.md) connection                  |
| `app/finish-check.js`, `app/record.js`                  | The check of the result, and the list of what was done    |
| `app/headless`                                          | The [terminal command](docs/cli.md)                       |
| `app/bob`                                               | Bob                                                       |
| `bin/pebble-sky-hub.js`                                 | The [hub](docs/hub.md)                                    |

[How it works](docs/how-it-works.md) follows a request through these files.

To renew the README's pictures, run these on a Mac or with `xvfb-run -a` on Linux:

```sh
npm start -- scripts/screenshots.js shots
npm start -- scripts/portraits.js shots
npm start -- scripts/pictures.js shots docs/images
```

## Please keep these

- **Stop always works.** Nothing is clicked or typed after somebody presses it.
- **Pebble asks first** before it sends, buys, deletes or moves something. A model, a
  web page or a device can't answer that question.
- **What leaves the computer is in the README.** Update it with your change.
- Words people see go through `tr()`, with Korean and both Chinese versions in
  `app/i18n.js`. A test tells you if one is missing.
- Use made-up data in tests, screenshots and issues.
