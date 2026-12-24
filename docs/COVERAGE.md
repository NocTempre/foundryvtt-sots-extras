# Rules coverage

`tests/coverage/rules.json` has a row for every rule in the core book and the Losing Face primer, by its page and paragraph (`core.24.10` is page 24, paragraph 10). It holds no word of either book.

| State | What it means |
| --- | --- |
| `named` | Built, and a live test shows it |
| `built` | Built, with no test that shows it |
| `missing` | Not built yet |
| `table` | Left to the GM or the players, with a reason |
| `advice` | No rule: guidance, an example, a repeat or the setting |

- A live test carries the ids of the rules it shows as tags: `{ tag: ["@core.24.10"] }`. Write them out; nothing runs the test to read them. `tests/coverage/setting.json` names what each paragraph of the setting lands on, and `setting.spec.mjs` checks each one.
- `npm run check` fails when a row and the tags disagree, or a row has no page, state, test or reason.
- `npm run coverage:rules -- <report.json>...` is for a release. It reads the reports of the whole live suite, and fails while a rule is missing, has no test, or has none that passed.
- `npm run live-for` uses the same tags to name the tests a change needs ([DEVELOPMENT.md](DEVELOPMENT.md)).
