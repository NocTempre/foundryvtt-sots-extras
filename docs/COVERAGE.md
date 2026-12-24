# Rules coverage

`tests/coverage/rules.json` has a row for every rule in the books, by its page and paragraph: `core.24.10` is page 24, paragraph 10 of the core book, `lf` is the Losing Face primer, `btl` Brought to Light and `pbos` Pillars Built on Sand. It holds no word of any of them. For an adventure it also has a row for each scene, stat block, map and table to import.

| State | What it means |
| --- | --- |
| `named` | Built, and a live test shows it |
| `built` | Built, with no test that shows it |
| `missing` | Not built yet |
| `table` | Left to the GM or the players, with a reason |
| `advice` | No rule: guidance, an example, a repeat or the setting |
| `phase4` `phase5` | Brought to Light and Pillars Built on Sand: to import or to build in their own phase, which holds up no release |

- A live test carries the ids of the rules it shows as tags: `{ tag: ["@core.24.10"] }`. Write them out; nothing runs the test to read them. `tests/coverage/setting.json` names what each paragraph of the setting lands on, and `setting.spec.mjs` checks each one.
- `npm run check` fails when a row and the tags disagree, or a row has no page, state, test or reason.
- `npm run coverage:rules -- <report.json>...` is for a release. It reads the reports of the whole live suite, and fails while a rule is missing, has no test, or has none that passed.
- `npm run live-for` uses the same tags to name the tests a change needs ([DEVELOPMENT.md](DEVELOPMENT.md)).
