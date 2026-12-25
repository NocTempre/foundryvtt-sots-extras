/** How dangerous a foe is, a level a row: its tracks and its attack bonus where the book prints one number, what else it says of each, and a picture of one. */
export default {
  id: "dangerLevels",
  page: "SotS p. 155",
  columns: ["name:string", "tracks:integer", "bonus:integer", "defenses:text", "attack:text", "specials:text", "img:image"],
  reference: { icon: "fa-dragon", layout: "rows", gm: true },
};
