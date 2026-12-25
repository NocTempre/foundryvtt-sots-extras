/** Tools for the game on the web: what each does, its address, and what of it the module can bring in, blank for nothing. */
export default {
  id: "webTools",
  columns: ["name:string", "does:text", "url:url", "gives:choice"],
  choices: { gives: ["hero", "foe", "lines"] },
  reference: { icon: "fa-link", layout: "rows", shows: ["name", "does"] },
};
