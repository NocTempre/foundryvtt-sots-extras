/**
 * The scene screen's Map: the scenes joined by their links, or the open
 * scene's picture with its places. The GM's reads the adventure journal; a player's
 * reads the stage only.
 */
import { edgesOf, mapSvg } from "../adventure/scene-map.mjs";
import { idOf } from "../adventure/scenes.mjs";
import { openly } from "../adventure/copies.mjs";
import { pictureView } from "../adventure/picture.mjs";
import { playerName } from "../adventure/scene-names.mjs";
import { placesTold } from "./foci.mjs";
import { cluesIn, standing } from "./standing.mjs";
import { isApart, progressOf, scenesOf, setStage, stageNow, tableOn } from "./table-record.mjs";

/** @typedef {import("./table-record.mjs").Stage} Stage */
/** @typedef {import("./table-record.mjs").TrailScene} TrailScene */

/** What the players may read a typed scene as: its navigation name, never the printed one. */
export const told = (/** @type {{scene: string}|null|undefined} */ x) => playerName(game.scenes?.get(x?.scene ?? ""));

/** What the players may read a scene's beat as: its heading, or the scene's own name for them where it has none or only repeats the printed one. */
export const toldBeat = (/** @type {{scene: string, title: string}} */ scene, /** @type {any} */ beat) => {
  const title = String(beat?.title ?? "").trim();
  return title && title !== scene.title.trim() ? title : told(scene);
};

/**
 * The scenes the table has been to, joined only by the links between them: what a player's map may show.
 * @param {any[]} scenes
 * @param {number[]} visited
 * @returns {TrailScene[]}
 */
export const trailOf = (scenes, visited) => {
  const been = new Set(visited);
  return scenes.filter((x) => been.has(x.n)).map((x) => ({ n: x.n, title: told(x), outs: x.outs.filter((/** @type {number} */ n) => been.has(n)), ins: x.ins.filter((/** @type {number} */ n) => been.has(n)), leads: true, kind: "" }));
};

/**
 * The map's drawing: scenes joined by their links, each box marked current, visited or not reached.
 * @param {TrailScene[]} scenes
 * @param {number|undefined} current
 * @param {number[]} visited
 * @param {boolean} [key] whether the legend goes under it: it speaks to the GM checking the links
 */
const graphOf = (scenes, current, visited, key = false) =>
  mapSvg(scenes, edgesOf(scenes), key ? { solid: game.i18n?.localize("SOTS-EXTRAS.Scene.MapSolid") ?? "", faded: game.i18n?.localize("SOTS-EXTRAS.Scene.MapFaded") ?? "", dashed: game.i18n?.localize("SOTS-EXTRAS.Scene.MapDashed") ?? "", waiting: game.i18n?.localize("SOTS-EXTRAS.Scene.MapWaiting") ?? "", starts: game.i18n?.localize("SOTS-EXTRAS.Scene.Starts") ?? "" } : undefined).replace(
    /<g data-sots-scene="(?<n>\d+)">/gu,
    (_m, n) => {
      const standOf = () => {
        if (Number(n) === current) return "current";
        return visited.includes(Number(n)) ? "visited" : "unreached";
      };
      return `<g data-sots-scene="${n}" class="is-${standOf()}">`;
    },
  );

/**
 * A player's map: the scenes the table has been to and the open scene's found spots, from the stage, never the adventure journal.
 * @param {Stage} stage
 * @param {boolean} graph the seat asked for the scenes over the picture
 */
export function playerMap(stage, graph) {
  const whichTrail = () => {
    if (stage.trail?.length) return stage.trail;
    return stage.n ? [{ n: stage.n, title: stage.scene ?? "", outs: [], ins: [], leads: true, kind: "" }] : [];
  };
  const trail = whichTrail();
  const picture = stage.picture ?? null;
  const drawn = Boolean(picture);
  if (!trail.length && !drawn) return null;
  const kind = drawn && !graph ? "picture" : "graph";
  return { kind, drawn, picture, svg: trail.length ? graphOf(trail, stage.n, trail.map((x) => x.n)) : "", scene: stage.scene ?? "", fight: Boolean(/** @type {any} */ (game).combat?.started) };
}

/**
 * The scene on the GM's screen: the one being prepared, else the table's.
 * @param {any[]} scenes the adventure's scenes
 * @param {number|undefined} current the table's scene number
 * @param {number|null} prep the scene the GM opened to prepare
 * @returns {any}
 */
export const viewedOf = (scenes, current, prep) => scenes.find((x) => x.n === prep) ?? scenes.find((x) => x.n === current) ?? scenes[0];

/**
 * Keeps the players' map on the stage in step with where the table is, never with a scene the GM only looks at: written only when it changed.
 * @param {any[]} scenes
 * @param {any} table the scene the table is on
 * @param {import("./table-record.mjs").Progress} progress
 */
async function keepMap(scenes, table, progress) {
  const doc = docOf(table);
  const trail = trailOf(scenes, [...(progress.visited ?? []), table?.n]);
  if (JSON.stringify(trail) !== JSON.stringify(stageNow().trail ?? [])) await setStage({ trail });
  // players get the table's picture with its found spots only, and nothing a clue its finders keep back shows
  const shared = openly(cluesIn(scenes), progress.found);
  const picture = doc ? pictureView(doc, shared, false) : null;
  if (JSON.stringify(picture) !== JSON.stringify(stageNow().picture ?? null)) await setStage({ picture });
  const here = table?.sections[standing(table, progress).pick]?.id ?? "";
  const places = table ? placesTold(table, here, { ...progress, found: shared }, (x) => toldBeat(table, x)) : null;
  if (JSON.stringify(places) !== JSON.stringify(stageNow().places ?? null)) await setStage({ places });
}

/** The Foundry Scene a scene of the adventure is played on. */
const docOf = (/** @type {any} */ x) => (x?.scene ? /** @type {any} */ (game.scenes)?.get(x.scene) : null);

/**
 * The GM's map: every scene of the adventure by its links, the open one's beats, and the fight when one is on.
 * The open scene's picture is drawn in place of the scenes when it has one, unless the seat asked for the scenes.
 * @param {any} journal the adventure's on the screen
 * @param {{prep: number|null, graph: boolean}} seat the scene opened to prepare, and whether the scenes go over the picture
 */
export async function gmMap(journal, { prep, graph }) {
  if (!journal) return null;
  const progress = progressOf(idOf(journal));
  const scenes = scenesOf(journal);
  const at = tableOn(journal, progress);
  if (!isApart(journal)) await keepMap(scenes, viewedOf(scenes, at, null), progress);
  const scene = viewedOf(scenes, at, prep);
  const doc = docOf(scene);
  const picture = doc ? pictureView(doc, progress.found, true) : null;
  const drawn = Boolean(picture);
  return {
    kind: drawn && !graph ? "picture" : "graph",
    drawn,
    picture,
    svg: graphOf(scenes, scene?.n, progress.visited ?? [], true),
    scene: scene?.title ?? "",
    fight: Boolean(/** @type {any} */ (game).combat?.started),
  };
}
