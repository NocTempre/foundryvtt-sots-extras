/** The factions a hero may have as Allies or Enemies: the name, the imported Allegiance it stands for, and the land it is in, blank for home. Every imported Allegiance is the seed; the GM's rows replace it. */
export default {
  id: "factions",
  page: "SotS p. 220",
  columns: ["name:string", "uuid:link", "land:string"],
};
