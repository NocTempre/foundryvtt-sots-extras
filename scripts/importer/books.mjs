/**
 * The game's books as the importer's shelf lists them, and where to get each
 * from its publisher. A book with no register yet stands on the shelf with
 * its Import button stamped Coming Soon.
 */

/** @type {{id: string, label: string, buy: string, free?: boolean}[]} in the order they stand; `id` is the register's and the saved PDF's name */
export const BOOKS_SOLD = [
  // Pelgrane's page of free adventures: pay what you want
  { id: "lf", label: "Losing Face", buy: "https://pelgranepress.com/2020/04/15/pay-what-you-want-for-free-rpg-day-adventures/", free: true },
  { id: "core", label: "Swords of the Serpentine", buy: "https://pelgranepress.com/product/swords-of-the-serpentine/" },
  { id: "btl", label: "Brought to Light", buy: "https://pelgranepress.com/product/brought-to-light/" },
  { id: "pbos", label: "Pillars Built on Sand", buy: "https://pelgranepress.com/product/pillars-built-on-sand/" },
  // the core book's maps in a PDF each, without their labels and with them
  { id: "citymap", label: "City map without labels", buy: "https://pelgranepress.com/product/swords-of-the-serpentine/" },
  { id: "citymaplabels", label: "City map with labels", buy: "https://pelgranepress.com/product/swords-of-the-serpentine/" },
  { id: "worldmap", label: "World map without labels", buy: "https://pelgranepress.com/product/swords-of-the-serpentine/" },
  { id: "worldmaplabels", label: "World map with labels", buy: "https://pelgranepress.com/product/swords-of-the-serpentine/" },
];
