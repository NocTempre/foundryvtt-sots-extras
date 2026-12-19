/**
 * The Health bands, unharmed first: each band's name, how far below 0 it
 * starts, and what it adds to General test Difficulties. The first band has
 * no start; the last is out of the scene.
 */
export default {
  id: "healthBands",
  page: "LF p. 9",
  columns: ["name:string", "edge:integer", "penalty:integer"],
  fixed: 4,
  none: { edge: [0] },
  reference: { icon: "fa-heart-pulse", layout: "bands" },
};
