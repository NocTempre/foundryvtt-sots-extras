/** The kinds of montage told round the table: each with the parts of its round in order, what a part asks, and who tells it. A scene or a beat names its kind by the key. */
export default {
  id: "montage",
  page: "SotS p. 217",
  keyed: true,
  columns: ["key:string", "name:string", "page:string", "parts:list"],
  items: { parts: ["label:string", "asks:text", "who:choice"] },
  choices: { who: ["nextPlayer", "samePlayer", "playerOrGm"] },
};
