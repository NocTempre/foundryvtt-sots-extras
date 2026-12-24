/**
 * An adventure's scenes as a scene map: the lead-ins and lead-outs between
 * them, and the drawing. Pure, so the unit tests check it without Foundry.
 */

import { escPlain } from "../text.mjs";

/** @typedef {{n: number, title: string, ins: number[], outs: number[], leads: boolean, kind?: string, starts?: string}} Scene starts: what starts a scene no lead goes to */
/** @typedef {{from: number, to: number, style: "solid"|"faded"|"dashed", check: boolean}} Edge */
/** @typedef {{x: number, y: number}} Point */

/** The map's colours, by the names the style values give them. */
const PALE = "var(--sots-extras-c-map)";
const PANEL = "var(--sots-extras-c-map-panel)";
const FRAME = "var(--sots-extras-c-map-frame)";
const AMBER = "var(--sots-extras-c-doubt)";
const INK = "var(--sots-extras-c-desk-text)";
const SERIF = 'font-family="var(--sots-extras-serif, serif)"';
/** What each kind of path is drawn with, over the pale line. */
const STYLES = { solid: "", faded: ' stroke-opacity="0.6"', dashed: ' stroke-dasharray="22 10" stroke-opacity="0.45"' };
/** Which of a hub's two paths is drawn, there and back: the surer one. */
const SURE = { solid: 2, faded: 1, dashed: 0 };

/** A scene's box, the steps to the next column and row, and how thick a path is. */
const BOX = { w: 176, h: 60 };
const STEP = { x: 204, y: 94 };
const PATH = 10;
/** The least columns the map is wide, and where a row's lone scene stands in turn, in halves of the map. */
const COLUMNS = 3;
const STAGGER = [0, 1, 2, 1];
/** A group of scenes this large may have a hub. */
const HUB = 3;
/** The room inside the frame, beside the boxes for the lanes, over the map for its title, and the cut of the frame's corners. */
const PAD = 44;
const ASIDE = 40;
const BANNER = 40;
const CUT = 18;
/** The frame's width on a straight side, and on a cut one. */
const EDGE = 10;
const EDGE_CUT = 6;
/** A lane's distance from the boxes, from the next lane, and what each adds to the map's width. */
const LANE = { off: 24, each: 20, room: 18 };
/** A name in a box: the letters a line holds, a line's height, half of it, and the letters' drop. */
const NAME = { holds: 19, line: 16, half: 8, drop: 5 };
/** Where a box's number and its kind stand from its corners. */
const CORNER = { x: 6, y: 13, under: 5 };
/** The words under the map: how far down, how high, how far in, and how wide each is at the least. */
const KEY = { gap: 4, line: 22, height: 40, x: 10, text: 48, drop: 4, least: 220 };
/** The scenes no lead goes to: the gap between them, the least width of one, and what its lines take. */
const WAITS = { gap: 16, least: 236, below: 12, heading: { drop: 14, height: 26 }, title: { size: 14.5, line: 16, from: 22 }, when: { size: 12.5, line: 15 }, letter: 0.46, inset: 20 };

/** A scene's name without the number before it. */
const nameOf = (/** @type {Scene} */ s) => s.title.replace(/^[^:]*:\s*/u, "");

/**
 * The scene map's arrows. Both ends naming a link draws it solid; one end
 * only, faded. A scene with no lead lines is linked in book order and
 * flagged for the GM to check. Not read yet: a lead that holds only under a
 * condition, which would be dashed, and the book's own plot map beside this one.
 * @param {Scene[]} scenes
 * @returns {Edge[]}
 */
export function edgesOf(scenes) {
  const by = new Map(scenes.map((s) => [s.n, s]));
  /** @type {Map<string, Edge>} */
  const edges = new Map();
  const put = (/** @type {Edge} */ e) => {
    const key = `${e.from}>${e.to}`;
    if (!edges.has(key) && by.has(e.from) && by.has(e.to) && e.from !== e.to) edges.set(key, e);
  };
  for (const s of scenes) {
    for (const to of s.outs) put({ from: s.n, to, style: by.get(to)?.ins.includes(s.n) ? "solid" : "faded", check: false });
    for (const from of s.ins) put({ from, to: s.n, style: by.get(from)?.outs.includes(s.n) ? "solid" : "faded", check: false });
  }
  scenes.forEach((s, i) => {
    if (s.leads || s.starts || i === 0) return;
    put({ from: scenes[i - 1].n, to: s.n, style: "dashed", check: true });
  });
  return [...edges.values()];
}

/**
 * Which row and column each scene stands in.
 * @param {number[]} ns the scenes
 * @param {Edge[]} edges
 */
function layoutOf(ns, edges) {
  // strongly connected groups: scenes that lead to each other share a row
  const comps = groupsOf(ns, edges);
  const compOf = new Map(comps.flatMap((c, i) => c.map((n) => /** @type {[number, number]} */ ([n, i]))));
  const compAt = (/** @type {number} */ n) => compOf.get(n) ?? 0;
  const rank = comps.map(() => 0);
  comps.forEach(() => {
    for (const e of edges) {
      const [a, b] = [compAt(e.from), compAt(e.to)];
      if (a !== b && rank[b] < rank[a] + 1) rank[b] = rank[a] + 1;
    }
  });
  // a hub: a group of three or more where one scene links with every other, as a point crawl's;
  // its spokes take the row under it, so each way out and back reads on its own path
  const touches = (/** @type {number} */ a, /** @type {number} */ b) => edges.some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
  // a ring, where the others also touch one another, keeps its corridor
  const isHub = (/** @type {number[]} */ c, /** @type {number} */ h) => c.every((n) => n === h || touches(h, n)) && c.some((x) => x !== h && c.some((y) => y !== h && y !== x && !touches(x, y)));
  const hubs = comps.map((c) => (c.length < HUB ? null : (c.find((h) => isHub(c, h)) ?? null)));
  /** @type {Map<number, number>} */
  const rowAt = new Map();
  let next = 0;
  for (const level of [...new Set(rank)].sort((a, b) => a - b)) {
    rowAt.set(level, next);
    next += comps.some((_, i) => rank[i] === level && hubs[i] !== null) ? 2 : 1;
  }
  const hubOf = (/** @type {number} */ n) => hubs[compAt(n)];
  const rowOf = (/** @type {number} */ n) => (rowAt.get(rank[compAt(n)]) ?? 0) + (hubOf(n) !== null && hubOf(n) !== n ? 1 : 0);
  return { comps, compAt, hubOf, rowOf };
}

/**
 * Where each scene's box stands, from the first one's corner.
 * @param {number[]} ns the scenes
 * @param {ReturnType<typeof layoutOf>} layout
 * @returns {{at: Map<number, Point>, cols: number, rows: number}}
 */
function placesOf(ns, { hubOf, rowOf }) {
  /** @type {Map<number, number[]>} */
  const rows = new Map();
  for (const n of [...ns].sort((a, b) => a - b)) rows.set(rowOf(n), [...(rows.get(rowOf(n)) ?? []), n]);
  const cols = Math.max(COLUMNS, ...[...rows.values()].map((r) => r.length));
  /** @type {Map<number, Point>} */
  const at = new Map();
  for (const [r, members] of rows) {
    const alone = members.length === 1 && hubOf(members[0]) !== members[0];
    const start = alone ? (STAGGER[r % STAGGER.length] * (cols - 1)) / 2 : (cols - members.length) / 2;
    members.forEach((n, j) => at.set(n, { x: (start + j) * STEP.x, y: r * STEP.y }));
  }
  return { at, cols, rows: Math.max(0, ...rows.keys()) + 1 };
}

/** A path of the map. */
const pathOf = (/** @type {string} */ d, more = "") => `<path d="${d}" stroke="${PALE}" stroke-width="${PATH}" fill="none"${more}/>`;

/**
 * The map's paths, and how many lanes run beside the boxes at the most.
 * @param {Edge[]} edges
 * @param {ReturnType<typeof layoutOf>} layout
 * @param {(n: number) => Point} at
 * @param {{left: number, cols: number}} grid where the first column stands, and how many there are
 * @returns {{paths: string[], wide: number}}
 */
function pathsOf(edges, { comps, compAt, hubOf, rowOf }, at, { left, cols }) {
  const corridors = comps.filter((c) => c.length > 1 && hubOf(c[0]) === null).map((c) => {
    const xs = c.map((n) => at(n).x);
    return pathOf(`M${Math.min(...xs) + BOX.w / 2},${at(c[0]).y + BOX.h / 2}H${Math.max(...xs) + BOX.w / 2}`);
  });
  const far = left + (cols - 1) * STEP.x;
  /** @type {{side: string, lo: number, hi: number}[]} */
  const lanes = [];
  let wide = 0;
  /** A path that skips rows: down the side with the fewest lanes there. */
  const byLane = (/** @type {Point} */ a, /** @type {Point} */ b, /** @type {[number, number]} */ rows) => {
    const [lo, hi] = [Math.min(...rows), Math.max(...rows)];
    const busy = (/** @type {string} */ side) => lanes.filter((l) => l.side === side && !(l.hi < lo || l.lo > hi)).length;
    const [wanted, other] = (a.x + b.x) / 2 >= (left + far) / 2 ? ["r", "l"] : ["l", "r"];
    const side = busy(wanted) <= busy(other) ? wanted : other;
    const k = busy(side);
    lanes.push({ side, lo, hi });
    wide = Math.max(wide, k + 1);
    const off = LANE.off + LANE.each * k;
    const [lane, out] = side === "r" ? [far + BOX.w + off, BOX.w] : [left - off, 0];
    return `M${a.x + out},${a.y + BOX.h / 2}H${lane}V${b.y + BOX.h / 2}H${b.x + out}`;
  };
  const paths = [...edges].sort((x, y) => x.from - y.from || x.to - y.to).flatMap((e) => {
    const within = compAt(e.from) === compAt(e.to);
    if (within && hubOf(e.from) === null) return [];
    const [from, to] = [rowOf(e.from), rowOf(e.to)];
    // a hub's way out and back is one path, drawn down from the hub
    const back = within ? edges.find((x) => x.from === e.to && x.to === e.from) : undefined;
    if (back && from > to) return [];
    const drawn = back && SURE[back.style] > SURE[e.style] ? back : e;
    const [a, b] = [at(e.from), at(e.to)];
    const d = to === from + 1
      ? `M${a.x + BOX.w / 2},${a.y + BOX.h}V${a.y + BOX.h + (STEP.y - BOX.h) / 2}H${b.x + BOX.w / 2}V${b.y}`
      : byLane(a, b, [from, to]);
    return [pathOf(d, ` stroke-linejoin="miter"${STYLES[drawn.style]}`)];
  });
  return { paths: [...corridors, ...paths], wide };
}

/**
 * A scene's box: its number, its name and its kind.
 * @param {Scene} s
 * @param {Point} at
 */
function boxOf(s, { x, y }) {
  const lines = wrapLine(nameOf(s), NAME.holds);
  const ty = y + BOX.h / 2 - (lines.length - 1) * NAME.half + NAME.drop;
  const text = lines.map((l, i) => `<tspan x="${x + BOX.w / 2}" dy="${i ? NAME.line : 0}">${escPlain(l)}</tspan>`).join("");
  const ring = s.leads ? "" : ` stroke="${AMBER}" stroke-width="3" stroke-dasharray="6 4"`;
  const small = `${SERIF} font-size="10.5" font-style="italic" fill="var(--sots-extras-c-map-quiet)"`;
  const kind = s.kind ? `<text x="${x + BOX.w - CORNER.x}" y="${y + BOX.h - CORNER.under}" text-anchor="end" ${small}>${escPlain(s.kind)}</text>` : "";
  return `<g data-sots-scene="${s.n}"><rect x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" fill="${PALE}"${ring}/><text x="${x + CORNER.x}" y="${y + CORNER.y}" ${small}>${s.n}</text><text y="${ty}" text-anchor="middle" ${SERIF} font-size="14.5" font-weight="700" fill="${INK}">${text}</text>${kind}</g>`;
}

/** A box with its corners cut, set in from the map's edge by so much, as an SVG polygon's points. */
const cutBox = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ cut, /** @type {number} */ by) =>
  `${cut},${by} ${w - cut},${by} ${w - by},${cut} ${w - by},${h - cut} ${w - cut},${h - by} ${cut},${h - by} ${by},${h - cut} ${by},${cut}`;

/** The map's title, on its banner. */
const bannerOf = (/** @type {string} */ title, /** @type {number} */ w) =>
  `<path d="M0,4 H${w} V32 H0 Z" fill="var(--sots-extras-c-slate)"/><path d="M14,8 l-8,10 l8,10 M${w - CUT + KEY.drop},8 l8,10 l-8,10" stroke="var(--sots-extras-c-on-night)" stroke-width="3" fill="none"/><text x="${w / 2}" y="24" text-anchor="middle" ${SERIF} font-size="15" fill="var(--sots-extras-c-on-night)">${escPlain(title)}</text>`;

/**
 * What each kind of path means, under the map.
 * @param {{solid: string, faded: string, dashed: string}} legend
 * @param {number} w the map's width
 * @param {number} y where the map ends
 */
function legendOf(legend, w, y) {
  const line = y + KEY.line;
  const kinds = /** @type {const} */ (["solid", "faded", "dashed"]);
  const each = Math.max(KEY.least, (w - 2 * KEY.x) / kinds.length);
  const words = kinds.map((kind, i) => {
    const x = KEY.x + i * each;
    return `<path d="M${x},${line} h40" stroke="${FRAME}" stroke-width="${PATH}"${STYLES[kind]}/><text x="${x + KEY.text}" y="${line + KEY.drop}" ${SERIF} font-size="12" fill="${INK}">${escPlain(legend[kind])}</text>`;
  });
  return `<rect x="0" y="${y + KEY.gap}" width="${w}" height="34" fill="var(--sots-extras-c-desk)"/>${words.join("")}`;
}

/**
 * The scene map as an SVG drawing in the books' plot-map style: pale scene
 * boxes on a dark panel joined by thick square paths, read top to bottom,
 * with no arrowheads. Scenes that lead to each other in any order share a row
 * on one corridor, save a hub: its spokes sit in the row under it, each on a
 * path of its own; a path skipping rows runs down a lane at the side. A path
 * one end names is faded, one assumed from book order is dashed, and a scene
 * with no lead lines is ringed for the GM to check. A scene that something
 * else starts, and no lead goes to, stands under the others with what starts it.
 * @param {Scene[]} all
 * @param {Edge[]} links
 * @param {{solid: string, faded: string, dashed: string, waiting?: string, starts?: string}} [legend] what each kind of path means, drawn under the map; waiting: the heading over the scenes no lead goes to; starts: the words before what starts one
 * @param {string} [title] the banner over the map
 * @returns {string}
 */
export function mapSvg(all, links, legend, title) {
  const waiting = all.filter((s) => s.starts && !links.some((e) => e.to === s.n));
  const scenes = all.filter((s) => !waiting.includes(s));
  const edges = links.filter((e) => !waiting.some((s) => s.n === e.from));
  const ns = scenes.map((x) => x.n);
  const layout = layoutOf(ns, edges);
  const places = placesOf(ns, layout);
  const top = title ? BANNER : 0;
  const left = PAD + ASIDE;
  const at = (/** @type {number} */ n) => {
    const { x, y } = places.at.get(n) ?? { x: 0, y: 0 };
    return { x: left + x, y: top + PAD + y };
  };
  const { paths, wide } = pathsOf(edges, layout, at, { left, cols: places.cols });
  const w = (places.cols - 1) * STEP.x + BOX.w + 2 * (PAD + ASIDE) + LANE.room * wide;
  const panel = places.rows * STEP.y - (STEP.y - BOX.h) + 2 * PAD;
  const below = waitingBand(waiting, links, { x: PAD, y: top + panel - PAD / 2, width: w - 2 * PAD, heading: legend?.waiting ?? "", starts: legend?.starts ?? "" });
  const h = panel + below.height;
  const frame = `<g transform="translate(0,${top})"><polygon points="${cutBox(w, h, CUT, 0)}" fill="${FRAME}"/><polygon points="${cutBox(w, h, CUT + EDGE_CUT, EDGE)}" fill="${PANEL}"/></g>`;
  const height = top + h + (legend ? KEY.height : 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}">${title ? bannerOf(title, w) : ""}${frame}${paths.join("")}${scenes.map((s) => boxOf(s, at(s.n))).join("")}${below.svg}${legend ? legendOf(legend, w, top + h) : ""}</svg>`;
}

/**
 * The scenes no lead goes to, side by side under the map: what starts each, and where it leads.
 * @param {Scene[]} scenes
 * @param {Edge[]} edges
 * @param {{x: number, y: number, width: number, heading: string, starts: string}} at
 */
function waitingBand(scenes, edges, { x, y, width, heading, starts }) {
  if (!scenes.length) return { svg: "", height: 0 };
  const { gap, title: name, when: why } = WAITS;
  const across = Math.min(scenes.length, Math.max(1, Math.floor((width + gap) / WAITS.least)));
  const w = (width - gap * (across - 1)) / across;
  const words = (/** @type {string} */ s, /** @type {number} */ size) => wrapLine(s, Math.floor((w - WAITS.inset) / (size * WAITS.letter)));
  let at = y + WAITS.heading.height;
  let svg = `<text x="${x}" y="${y + WAITS.heading.drop}" ${SERIF} font-size="15" font-weight="700" fill="${PALE}">${escPlain(heading)}</text>`;
  for (let i = 0; i < scenes.length; i += across) {
    const row = scenes.slice(i, i + across).map((s) => ({
      s,
      title: words(nameOf(s), name.size),
      // what starts it, then where it leads
      under: words([starts, String(s.starts)].filter(Boolean).join(": "), why.size).map((text) => ({ text, as: `font-size="${why.size}" font-style="italic"` })),
      to: edges.filter((e) => e.from === s.n).map((e) => e.to),
    })).map((r) => (r.to.length ? { ...r, under: [...r.under, { text: `\u2192 ${r.to.join(", ")}`, as: `font-size="${why.size}"` }] } : r));
    const high = WAITS.heading.height + Math.max(...row.map((r) => r.title.length * name.line + r.under.length * why.line));
    const top = at;
    for (const [k, { s, title, under }] of row.entries()) {
      const left = x + k * (w + gap);
      const line = (/** @type {string} */ text, /** @type {number} */ ty, /** @type {string} */ as) => `<text x="${left + w / 2}" y="${ty}" text-anchor="middle" ${SERIF} fill="${INK}" ${as}>${escPlain(text)}</text>`;
      const names = title.map((l, n) => line(l, top + name.from + n * name.line, `font-size="${name.size}" font-weight="700"`));
      const from = top + WAITS.heading.height + title.length * name.line;
      svg += `<g data-sots-scene="${s.n}"><rect x="${left}" y="${top}" width="${w}" height="${high}" fill="${PALE}" stroke="${INK}" stroke-width="2" stroke-dasharray="2 3"/><text x="${left + CORNER.x}" y="${top + CORNER.y}" ${SERIF} font-size="10.5" font-style="italic" fill="${INK}">${s.n}</text>${names.join("")}${under.map(({ text, as }, n) => line(text, from + n * why.line, as)).join("")}</g>`;
    }
    at += high + WAITS.below;
  }
  return { svg, height: at - y };
}

/**
 * The strongly connected groups of scenes, each sorted, in discovery order.
 * @param {number[]} nodes
 * @param {Edge[]} edges
 * @returns {number[][]}
 */
function groupsOf(nodes, edges) {
  /** @type {Map<number, number>} */
  const index = new Map();
  /** @type {Map<number, number>} */
  const low = new Map();
  /** @type {number[]} */
  const stack = [];
  const on = new Set();
  /** @type {number[][]} */
  const out = [];
  let count = 0;
  const go = (/** @type {number} */ v) => {
    index.set(v, count);
    low.set(v, count);
    count++;
    stack.push(v);
    on.add(v);
    for (const e of edges) {
      if (e.from !== v || !nodes.includes(e.to)) continue;
      const w = e.to;
      if (!index.has(w)) {
        go(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0));
    }
    if (low.get(v) === index.get(v)) {
      /** @type {number[]} */
      const comp = [];
      for (;;) {
        const w = /** @type {number} */ (stack.pop());
        on.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      out.push(comp.toSorted((a, b) => a - b));
    }
  };
  for (const n of nodes) if (!index.has(n)) go(n);
  return out;
}

/**
 * A scene's name in at most two lines of about `n` letters, the second cut short.
 * @param {string} text
 * @param {number} n
 * @returns {string[]}
 */
function wrapLine(text, n) {
  /** @type {string[]} */
  const lines = [];
  let cur = "";
  for (const w of text.split(/\s+/u)) {
    if (cur && cur.length + 1 + w.length > n) {
      lines.push(cur);
      cur = w;
    } else cur = `${cur} ${w}`.trim();
  }
  lines.push(cur);
  return lines.length > 2 ? [lines[0], `${lines.slice(1).join(" ").slice(0, n - 1)}\u{2026}`] : lines;
}
