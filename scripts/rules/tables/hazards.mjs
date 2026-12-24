/** What falls and fires do: damage for each story or the like, or a die's Damage Modifier with its least, and how much luck or care changes it; the track it hurts, Health where it names none; and whether Armor or Grit helps, which it does against no damage but an attack's (p. 75) unless the hazard says so. */
export default {
  id: "hazards",
  page: "SotS p. 88",
  columns: ["kind:string", "name:string", "each:integer", "modifier:integer", "least:integer", "step:integer", "track:string", "armor:boolean"],
};
