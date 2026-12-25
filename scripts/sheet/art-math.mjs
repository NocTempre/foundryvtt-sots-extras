/**
 * The files of the world's own art, told apart by their name and not by their
 * type: a media optimizer may turn a PNG into a WebP and leave the rest.
 */

/** A picture in the world's own folder, inside a longer text: its place and name, then its type. */
const ART = /(?<stem>worlds\/[^/"'\\\s?]+\/sots-extras\/[^"'\\\s?()<>]+)\.(?<type>[a-z\d]+)(?![\w.])/giu;

/** A picture's path without its type, or the query that tells one cut from the next. */
export const stemOf = (/** @type {string} */ path) => path.replace(/\?.*$/u, "").replace(/\.[a-z\d]+$/iu, "");

/** A text with the type left off each of the world's pictures in it, so that a file of another type reads the same. */
export const typeless = (/** @type {string} */ text) => text.replaceAll(ART, "$<stem>");

/**
 * A text in which every picture that is gone, and stands there under another type, has its new path.
 * @param {string} text
 * @param {string[]} files the pictures that are there
 */
export function follow(text, files) {
  const now = new Map(files.map((path) => [stemOf(path), path]));
  const there = new Set(files);
  return text.replaceAll(ART, (path) => (there.has(path) ? path : now.get(stemOf(path)) ?? path));
}
