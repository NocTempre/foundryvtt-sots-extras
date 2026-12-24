/**
 * HTML as nodes to look through: nothing in it runs or loads.
 * @param {string} html
 */
export const bodyOf = (html) => new DOMParser().parseFromString(html, "text/html").body;
