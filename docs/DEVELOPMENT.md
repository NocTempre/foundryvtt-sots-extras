# Development

What may ship and what may not is in [IP.md](IP.md); where each value is kept and edited is in [TABLES.md](TABLES.md).

## From source

A clone has no compiled compendium until it is built. Clone it into Foundry's `Data/modules` under the module's own name:

```sh
git clone https://github.com/NocTempre/foundryvtt-sots-extras.git sots-extras && cd sots-extras && npm install && npm run build:packs
```

## Checks

Node 24 or later. `npm install` also points git at .githooks. `npm run check` runs the first three layers; a commit runs it on the staged files alone.

| Layer | Command | What it proves | Where |
| --- | --- | --- | --- |
| Static analysis | `npm run static` | each file is sound: ESLint, types, Stylelint, what the live tests ask of the scripts, and no code or words nothing uses | the config files |
| Unit | `npm test`, `npm run coverage` | the pure functions are right | `tests/` |
| Convention | `npm run conventions` | the code keeps this project's own rules: manifest, lang, register, names, values and tables | `tests/conventions/`, `tools/validate.mjs`, `tools/lint-*.mjs` |
| Integration | `npm run integration` | the module's functions work with Foundry's and the system's documents on both seats, called without the windows | `tools/e2e/integration/` |
| Smoke | `npm run smoke` | every button of every window, card and menu, pressed left and right as the GM and as a player, leaves both consoles without a warning or an error | `tools/e2e/smoke/` |
| End to end | `npm run e2e` | a GM and a player can do it on screen; runs the integration specs too | `tools/e2e/` |
| Antagonist | the `antagonist` agent, once per piece of work | it holds against someone who never saw the code | `tests/antagonist/` |

The builder writes the first six with the work. **The antagonist** then gets a packet in `aia-tmp/antagonist/<topic>/`: a README with the user's ask word for word and their rulings since, the book pages, and pictures of the running windows in each state they have, stopped and failed too, at 1366 by 768 (the approved drawing until they run). Never code, a test, or how it was built. Start it with the packet's path alone, as a fresh agent and never a fork; where `antagonist` is not on the list of agents, start a general one on the text of `.claude/agents/antagonist.md`. Try every case it writes. A real flaw becomes a test that fails, tagged `@antagonist.<topic>.<n>`, and only then a fix. `tests/antagonist/<topic>.json` keeps the answer to each case, and `npm run check` holds it to that (`tests/conventions/antagonist.test.mjs` has its fields). A fix with nothing new to see or do needs no antagonist.

### Which live tests to run, and when

- A piece of work runs `npm run check` and only the live tests of what it touches. `npm run live-for` names them for what is not committed yet, `npm run live-for -- <commit>` for all since that commit; add `--run` to run them. It also gives the command for the smoke of the windows that changed.
- It lists the files it can't place. Pick the tests for those by hand, or say that none was run.
- The whole smoke, then the whole live suite (`npm run e2e`), run once a release, on the final build. The suite starts only with `SOTS_RELEASE` set to the version, and plays every adventure an import brings from its first scene to its last (`tools/e2e/play-book.mjs`). A test that fails there is fixed and run again alone.

**The smoke** presses what deletes and resets too, and empties the world it runs in: a throwaway world, named by its id in `SMOKE_WORLD`. Buttons that differ only in their row, an id or a number are one button; another page or state makes another, and what one window's turn pressed is not pressed again in the next of the same run. It fails on a word in either console, on a window no press reached, and on a button never pressed. `aia-tmp/smoke/report.md` lists every press and what was said, beside a picture of each window; it grows as the smoke runs, so one that is cut off leaves it too. A new window goes in `tools/e2e/windows.mjs`, or `npm run check` fails; a button it can't reach needs something made for it in `tools/e2e/smoke/rich.mjs`, never an exception. The world is put back as it was each time a window is opened anew. Windows that open on a like world share one, put back and compared between them. `SMOKE_BUTTONS="Ask for|Roll once"` presses only the buttons whose line in the report holds one of those words, straight by the way an earlier run in `aia-tmp/smoke` came to them, and adds them to that run's report; `-g` narrows it to a window. Servers named in `CAPTURE_ORIGIN` with commas between share the windows out, each with its own `SMOKE_WORLD`, in the same order. The live layers need a live Foundry 14 world (see tools/e2e/seat.mjs). ESLint holds every file to the strict rules in `tools/strict-new.mjs`. A convention test joins `check` once the code keeps its rule; a rule the code still breaks is reported, never listed as an exception.
