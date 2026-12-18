# Table base plan

Row tables for the rules values: blocks of rows the GM edits in play.
Reuses the acks-extras column model; not its engine (no compendium, no
RollTable storage, no re-import digests). Deleted when slice 2 lands.

## Declaration

One literal-only file per table under `scripts/rules/tables/`, as
[TABLES.md](TABLES.md) asks. The acks catalog form:

```js
export default {
  id: "lifestyle",
  page: "SotS p. 127",
  columns: ["name:string", "cost:integer", "repute:integer"],
  choices: {},            // key -> allowed values, for choice columns
  items: {},              // key -> item column specs, for list columns
};
```

Types: `string`, `integer`, `number`, `boolean`, `choice`, `list`. A list
column nests one level: its items are columns, never lists.

## Slices

1. `scripts/rules/table-schema.mjs`: parse specs to columns, `fits`,
   `columnProblems`, `rowOf` (a stored row made whole). Pure, unit tested.
2. `scripts/rules/table-store.mjs`: rows live in the `rules` world setting
   under `tables`; `getTable(id)` (world rows, else the shipped seed, else
   none), `setTable(id, rows)` as the one write path. `setRules` must keep
   `tables`. A grid per table in the rules form.
3. Ability work: `abilityGroups` (group key, name, kind, abilities as a list
   of key, name, talent). The table holds membership and order; the talent
   only seeds new copies. Seeded from `scripts/sheet/layout.mjs`.

Lifestyle moves to rows with slice 2. Difficulty and the bands stay flat keys
unless the owner asks.
