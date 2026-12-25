/**
 * The one form an instruction in a guide takes, and its reader. A numbered
 * step holds sentences of FORMS and nothing else: **bold** is what the control
 * shows (… for a part that varies), `code` is typed, and a picture indented under a step is the window as
 * that step leaves it. guide.mjs does what they say. The forms are those of
 * acks-extras, so both modules' guides read alike; `controls`, `tool`,
 * `choose`, `slide`, `cast`, `coin` and the row a `type` may name are this module's additions.
 */

/** @typedef {{does: string, what: string, where: string, on: string}} Act `what` the sentence names or types, `where` the field it is under, `on` the row it is in */
/** @typedef {{n: number, text: string, shots: string[], acts: Act[], unread: string[]}} Step `unread`: its sentences in no form */

/** @type {Record<string, RegExp>} each sentence a step may hold, by what it does */
export const FORMS = {
  sidebar: /^Open the \*\*(?<what>[^*]+)\*\* sidebar tab\.$/u,
  controls: /^Open the \*\*(?<what>[^*]+)\*\* scene controls\.$/u,
  tool: /^Press the \*\*(?<what>[^*]+)\*\* tool\.$/u,
  toolEdit: /^Right-click the \*\*(?<what>[^*]+)\*\* tool\.$/u,
  tab: /^Open the \*\*(?<what>[^*]+)\*\* tab\.$/u,
  press: /^Press \*\*(?<what>[^*]+)\*\*(?: on \*\*(?<on>[^*]+)\*\*)?\.$/u,
  cast: /^Press \*\*(?<what>[^*]+)\*\* in the row of cards\.$/u,
  card: /^Press \*\*(?<what>[^*]+)\*\* on the last card\.$/u,
  right: /^Right-click \*\*(?<what>[^*]+)\*\*\.$/u,
  bar: /^Press \*\*(?<what>[^*]+)\*\* in the scene bar\.$/u,
  barMenu: /^Right-click \*\*(?<what>[^*]+)\*\* in the scene bar\.$/u,
  menu: /^Choose \*\*(?<what>[^*]+)\*\* in the menu\.$/u,
  pick: /^Pick \*\*(?<what>[^*]+)\*\* under \*\*(?<where>[^*]+)\*\*\.$/u,
  type: /^Type `(?<what>[^`]+)` under \*\*(?<where>[^*]+)\*\*(?: on \*\*(?<on>[^*]+)\*\*)?\.$/u,
  slide: /^Slide \*\*(?<where>[^*]+)\*\* to `(?<what>[^`]+)`\.$/u,
  choose: /^Choose your PDF under \*\*(?<where>[^*]+)\*\*\.$/u,
  drag: /^Drag \*\*(?<what>[^*]+)\*\* from the sidebar onto the window\.$/u,
  coin: /^Drag \*\*(?<what>[^*]+)\*\* to \*\*(?<where>[^*]+)\*\* on the map of \*\*(?<on>[^*]+)\*\*\.$/u,
  tick: /^Tick \*\*(?<what>[^*]+)\*\*\.$/u,
  untick: /^Untick \*\*(?<what>[^*]+)\*\*\.$/u,
  see: /^You see \*\*(?<what>[^*]+)\*\*\.$/u,
};

/** @returns {string} the anchor GitHub and the site give a heading */
const anchorOf = (/** @type {string} */ heading) => heading.toLowerCase().replaceAll(/[^\p{L}\p{N}\s-]/gu, "").trim().replaceAll(/\s/gu, "-");

/** Reads a step's text into its acts. */
function readStep(/** @type {Step} */ step) {
  for (const said of step.text.split(/(?<=\.) (?=[A-Z])/u)) {
    const form = Object.entries(FORMS).find(([, re]) => re.test(said));
    const { what = "", where = "", on = "" } = form?.[1].exec(said)?.groups ?? {};
    if (form) step.acts.push({ does: form[0], what, where, on });
    else step.unread.push(said);
  }
}

/**
 * A guide's numbered steps, by the anchor of the heading they stand under.
 * @param {string} markdown
 * @returns {Map<string, Step[]>}
 */
export function stepsOf(markdown) {
  /** @type {Map<string, Step[]>} */
  const out = new Map();
  let anchor = "";
  /** @type {Step|null} */
  let step = null;
  for (const line of markdown.replaceAll("\r\n", "\n").split("\n")) {
    const heading = /^#{1,6} (?<title>.+)$/u.exec(line)?.[1];
    const opens = /^(?<n>\d+)\. (?<title>.+)$/u.exec(line);
    const picture = /^ {3}!\[[^\]]*\]\((?<picture>[^)]+)\)/u.exec(line)?.[1];
    if (heading) anchor = anchorOf(heading);
    if (opens) {
      step = { n: Number(opens[1]), text: opens[2], shots: [], acts: [], unread: [] };
      out.set(anchor, [...(out.get(anchor) ?? []), step]);
    } else if (line.trim() && !line.startsWith("   ")) step = null;
    else if (picture) step?.shots.push(picture);
    else if (step && line.trim() && !step.shots.length) step.text += ` ${line.trim()}`;
  }
  for (const each of [...out.values()].flat()) readStep(each);
  return out;
}
