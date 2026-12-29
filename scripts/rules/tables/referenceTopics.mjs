/** Where each quick reference stands: the button in the scene controls, that button's icon, and the page of its window. A button's pages and the buttons themselves stand in the order of the rows; tables on one page stand under each other. Not the book's. */
export default {
  id: "referenceTopics",
  columns: ["topic:string", "icon:choice", "page:string", "shows:choice"],
  choices: {
    icon: ["gauge-high", "hand-fist", "hat-wizard", "coins", "circle-question", "list-ol", "heart-pulse", "brain", "dice-d6", "wand-sparkles", "skull", "dragon", "user-plus", "link", "book", "star"],
    shows: ["difficulty", "healthBands", "moraleBands", "damageSteps", "investigativeDamage", "dangerLevels", "sorcerySteps", "corruption", "corruptionArea", "corruptionStages", "curse", "investigativeList", "generalList", "buildPoints", "lifestyle", "coins", "howToPlay", "webTools", "heroSteps"],
  },
};
