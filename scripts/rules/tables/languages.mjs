/** The languages a hero may pick from; any other is typed. One may take ranks, counted over an ability and an Ally together; blank takes none. */
export default {
  id: "languages",
  page: "SotS p. 235",
  columns: ["name:string", "ranks:integer", "ability:string", "ally:string", "text:text"],
};
