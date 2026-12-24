/** Making a hero, step by step, as the book's quick reference lists it, each with what the walk through the steps checks. */
export default {
  id: "heroSteps",
  page: "SotS p. 11",
  columns: ["step:string", "text:text", "check:choice"],
  choices: { check: ["profession", "character", "investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "gear", "grit", "start", "heroName"] },
  reference: { icon: "fa-list-ol", layout: "rows" },
};
