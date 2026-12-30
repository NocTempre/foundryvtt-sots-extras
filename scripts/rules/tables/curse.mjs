/** What makes a curse stronger or weaker, and by how many points; dies marks what a dying sorcerer alone can do, at the cost of their life. */
export default {
  id: "curse",
  page: "SotS p. 122",
  columns: ["name:string", "points:integer", "dies:boolean"],
  reference: { icon: "fa-skull", layout: "rows", signed: ["points"] },
};
