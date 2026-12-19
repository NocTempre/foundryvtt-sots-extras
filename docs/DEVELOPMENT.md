# Development

What may ship and what may not is in [IP.md](IP.md); where each value is kept
and edited is in [TABLES.md](TABLES.md).

## From source

A clone has no compiled compendium until it is built. Clone it into Foundry's
`Data/modules` under the module's own name:

```sh
git clone https://github.com/NocTempre/foundryvtt-sots-extras.git sots-extras
cd sots-extras
npm install
npm run build:packs
```

## Checks

Node 24 or later.

```sh
npm install      # also points git at .githooks
npm run check    # lint, types, styles, validator, unit tests
npm run e2e      # Playwright against a live Foundry 14 world (see tools/e2e/env.mjs)
```
