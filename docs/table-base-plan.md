# Table base plan

Row tables for the rules values: blocks of rows the GM edits in play.
Reuses the acks-extras column model; not its engine (no compendium, no
RollTable storage, no re-import digests). Deleted when slice 3 lands.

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

Types: `string`, `integer`, `number`, `boolean`, `choice`, `color`, `list`.
A list column nests one level: its items are columns, never lists. `fixed: n`
makes a table of n named rows (`Row<n>` labels), never added or removed;
`none` names the rows a column has no cell in.

## Slices

1. Landed: `scripts/rules/table-schema.mjs` (columns, `fits`, `rowOf`).
2. Landed: `scripts/rules/table-store.mjs`. Rows live in the `rules` world
   setting under `tables`; `getTable(id)` reads the GM's rows, else a seed
   given by `seedTable(id, fn)`; `setTable(id, rows)` in rules.mjs is the one
   write path. Each table is a grid in the rules form. Lifestyle is the first.
3. Ability work: `abilityGroups` (group key, name, kind, abilities as a list
   of key, name, talent). The table holds membership and order; the talent
   only seeds new copies. Seeded from `scripts/sheet/layout.mjs`.

Difficulty, the bands and the sheet colours are tables too. The register
names a table cell `<table>.<row>.<column>`.
