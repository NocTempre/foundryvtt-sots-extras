/**
 * The stages of a corrupted place: what each does, how it heals and what it
 * costs to cleanse, in words; then the same as numbers for the GM's buttons:
 * the Morale it takes from whoever comes in, by day and after dark, whether
 * Grit counts, whether only who lingers is hurt, whether it possesses, and the
 * points that lower it a stage, from which ability and how many at a time.
 */
export default {
  id: "corruptionStages",
  page: "SotS p. 119",
  columns: ["stage:string", "effect:text", "heals:text", "cleanse:text", "loss:integer", "dark:integer", "grit:boolean", "lingers:boolean", "possess:boolean", "ability:string", "cost:integer", "least:integer"],
  reference: { icon: "fa-biohazard", layout: "rows", shows: ["stage", "effect", "heals", "cleanse"] },
};
