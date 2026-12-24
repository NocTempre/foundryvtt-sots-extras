/**
 * The ability groups the hero sheet lays out, in order: each group's name,
 * which list it sits in, the colour its dots are marked with, its icon (a game-icons name or an image path), and the abilities a new hero gets in it, by key.
 * The colour and the icon are edited in the Style window. The blank sheet's own organization is the seed; the GM's rows replace it.
 */
export default {
  id: "abilityGroups",
  page: "blank sheet",
  columns: ["key:string", "name:string", "kind:choice", "color:color", "icon:string", "abilities:list"],
  styled: ["color", "icon"],
  choices: { kind: ["investigative", "general"] },
  items: { abilities: ["key:string", "name:string"] },
};
