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

| Table | Read by | Milestone |
| --- | --- | --- |
| Health bands | damage, band status | 1 |
| Morale bands | damage, band status | 1 |
| Malus costs | foe sheet | 1 |
| Advancement costs | advancement log | later |
| Lifestyle and Repute | wealth ledger | later |
| Sanctum caps | sanctum sheet | later |
