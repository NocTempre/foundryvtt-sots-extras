/** What keeps burning once it is on someone: the Difficulty of the Athletics test that puts it out, and for how many rounds, a number or dice; until it is put out where that is blank. An item that starts a fire names its row by the key, and its damage die has the row's Damage Modifier. */
export default {
  id: "burns",
  page: "SotS p. 89",
  keyed: true,
  columns: ["key:string", "name:string", "difficulty:integer", "rounds:string", "modifier:integer"],
};
