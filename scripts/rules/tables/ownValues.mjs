/** The GM's own entries for the pick lists of a roll's board, beside the ones the rules give. Not the book's. */
export default {
  id: "ownValues",
  columns: ["list:choice", "name:string", "adds:integer"],
  choices: { list: ["cover", "range", "band", "surprised", "ownCover", "name", "dazed", "harder", "others"] },
};
