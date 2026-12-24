/**
 * The colours the sheets mark things with: each by the key a sheet reads it
 * by, a label, the colour, and an icon: a game-icons name or an image path.
 * The GM edits it in the Style window.
 */
export default {
  id: "palette",
  page: "",
  columns: ["key:string", "label:string", "color:color", "icon:string"],
  styled: ["key", "label", "color", "icon"],
};
