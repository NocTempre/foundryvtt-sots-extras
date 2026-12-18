/**
 * The ability groups the hero sheet lays out, in order: each group's name,
 * which list it sits in, and the abilities a new hero gets in it, by key.
 * The blank sheet's own organization is the seed; the GM's rows replace it.
 */
export default {
  id: "abilityGroups",
  page: "blank sheet",
  columns: ["key:string", "name:string", "kind:choice", "abilities:list"],
  choices: { kind: ["investigative", "general"] },
  items: { abilities: ["key:string", "name:string"] },
};
