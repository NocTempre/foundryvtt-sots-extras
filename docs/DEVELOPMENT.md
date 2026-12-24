# Development

What may ship and what may not is in [IP.md](IP.md); where each value is kept and edited is in [TABLES.md](TABLES.md).

## From source

A clone has no compiled compendium until it is built. Clone it into Foundry's `Data/modules` under the module's own name:

```sh
git clone https://github.com/NocTempre/foundryvtt-sots-extras.git sots-extras
cd sots-extras
npm install
npm run build:packs
```

## Checks

Node 24 or later. `npm install` also points git at .githooks. `npm run check` runs the first three layers; a commit runs it on the staged files alone.

| Layer | Command | What it proves | Where |
| --- | --- | --- | --- |
| Static analysis | `npm run static` | each file is sound: ESLint, types, Stylelint | the config files |
| Unit | `npm test`, `npm run coverage` | the pure functions are right | `tests/` |
| Convention | `npm run conventions` | the code keeps this project's own rules: manifest, lang, register, names, values and tables | `tests/conventions/`, `tools/validate.mjs`, `tools/lint-*.mjs` |
| Integration | `npm run integration` | the module's functions work with Foundry's and the system's documents on both seats, called without the windows | `tools/e2e/integration/` |
| End to end | `npm run e2e` | a GM and a player can do it on screen; runs the integration specs too | `tools/e2e/` |

### Which live tests to run, and when

- A piece of work runs `npm run check` and only the live tests of what it touches. `npm run live-for` names them for what is not committed yet, `npm run live-for -- <commit>` for all since that commit; add `--run` to run them.
- It lists the files it can't place. Pick the tests for those by hand, or say that none was run.
- The whole live suite (`npm run e2e`) runs once a release, on the final build. It starts only with `SOTS_RELEASE` set to the version. A test that fails there is fixed and run again alone.

The last two layers need a live Foundry 14 world (see tools/e2e/seat.mjs). ESLint holds a file written since v2026.12.23 to every strict rule in `tools/strict-new.mjs`; older files keep the ones in `tools/strict-rules.mjs`. If it asks for the tag, run `git fetch --tags`. A convention test joins `check` once the code keeps its rule; a rule the code still breaks is reported, never listed as an exception.
