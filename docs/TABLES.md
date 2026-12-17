# Rules tables

Decided before the first feature reads one. Values come from the user's book;
only the schema ships.

- One literal-only schema file per table: columns, shape, whether it is
  rolled. Code derives everything else from it.
- A feature declares, as data, which tables an update reads. The table loads
  at the start of that update; a missing table refuses once with a clear
  message.
- An object at rest stores what it needs (a foe's thresholds, a hero's band).
  One keeper recomputes stored values when their table changes. Sheets read
  stored values only.

Every value arrives by import from the user's copy, or typed by hand; the
module ships only the schema and a page reference. Off-sheet tables go by a
neutral key (docs/IP.md).

| Table | Read by | Source | Phase |
| --- | --- | --- | --- |
| Health bands | damage, band status | Losing Face primer | 1 |
| Morale bands | damage, band status | Losing Face primer | 1 |
| Difficulty quick reference | test card hint | Losing Face primer | 1 |
| table4 (foe pool costs) | foe sheet | Losing Face foes | 1 |
| Advancement costs | advancement log | core book | 2 |
| Lifestyle and table6 | wealth ledger | core book | 2 |
| table7 (group holdings) | its sheet | a web post | 3+ |
