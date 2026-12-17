/**
 * What a register's `adventure` entry becomes: the book's adventure text as
 * GM journal pages, one a chapter, and the scenes' lead-ins and lead-outs as
 * a scene map. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/**
 * @typedef {object} Flow how the adventure's pages are laid out
 * @property {[number, number]} pages the first and last page
 * @property {number} split the x that divides a page's two columns
 * @property {number} top body text starts below this y (the running header sits above)
 * @property {number} bottom and ends above this one
 * @property {number[]} headings run heights of the heading levels, largest first
 */
/** @typedef {{level: number, text: string, page?: number, bullet?: string}} Block a heading (level 1 up) or a paragraph (level 0), the page it starts on, and the glyph of a bulleted one */
/**
 * @typedef {object} Leads the patterns a scene's header lines follow
 * @property {string} scene a chapter heading that opens a scene, its number in group 1
 * @property {string} leadIn a lead-in line, the scenes it names after it
 * @property {string} leadOut a lead-out line, the same way
 * @property {string} [kind] a scene type line, the type after it
 */
/** @typedef {{n: number, title: string, ins: number[], outs: number[], leads: boolean, kind?: string}} Scene */
/** @typedef {{from: number, to: number, style: "solid"|"faded"|"dashed", check: boolean}} Edge */

/** Runs whose baselines are this close (in points) sit on one line. */
const SAME_LINE = 2;
/** A line this far right of its column's left edge starts a paragraph. */
const INDENT = 8;
/** A line ending this close to its column's right edge ran full width, so the paragraph goes on. */
const FULL = 25;
/** A gap between lines this many times the usual leading starts a paragraph. */
const GAP = 1.6;

/**
 * One row's runs as a line of text.
 * @param {Run[]} row
 */
function lineOf(row) {
  let line = "";
  let end = -Infinity;
  for (const run of row) {
    line += (line && run.x - end > 0.5 ? " " : "") + run.str;
    end = run.x + run.w;
  }
  return line.replace(/\s+/g, " ").replace(/ ([:;,.)])/g, "$1").trim();
}

/** Where a sentence may end: a paragraph that stops without one runs on at the top of the next column. */
const ENDS = /[.!?:;\])\u201d"]$/;

/**
 * A page's gutter: books alternate their margins, so the right column starts
 * at the leftmost place several runs past the register's split start, and the
 * gutter is just left of it.
 * @param {Run[]} runs
 * @param {number} split
 */
function gutterOf(runs, split) {
  /** @type {Map<number, number>} */
  const starts = new Map();
  for (const r of runs) {
    const x = Math.round(r.x);
    if (x >= split && x <= split + 40) starts.set(x, (starts.get(x) ?? 0) + 1);
  }
  // the leftmost place several lines start: the column's bullets, or its text where it has none
  const best = [...starts].filter(([, n]) => n >= 3).sort((a, b) => a[0] - b[0])[0];
  return best ? best[0] - 6 : split;
}

/** A run that is a list's bullet: one character, not a letter or a digit. */
const isBullet = (/** @type {Run} */ r) => r.str.trim().length === 1 && !/[\p{L}\p{N}]/u.test(r.str.trim());

/**
 * Whether a run sits inside a box.
 * @param {Run} r
 * @param {Box} b
 */
const inside = (r, b) => r.x >= b.x0 && r.x < b.x1 && r.y >= b.y0 && r.y <= b.y1;

/**
 * The adventure's text in reading order (each page's left column, then its
 * right), as headings and paragraphs. A paragraph runs on across columns and
 * pages until a heading, an indent, a bullet or a wide gap starts the next.
 * @param {Record<number, Run[]>} pages each page's runs, by page number
 * @param {Flow} flow
 * @param {Record<number, Box[]>} [skip] boxes to leave out, by page (statblocks the importer writes as actors)
 * @returns {Block[]}
 */
export function flowOf(pages, flow, skip = {}) {
  /** @type {Block[]} */
  const blocks = [];
  /** @type {{level: number, y: number}|null} */
  let last = null;
  /** where the text of the bullet item being read starts, so its wrapped lines join it */
  let hang = -1;
  /** the paragraph a column left unfinished, which the next column's first lines carry on */
  /** @type {Block|null} */
  let open = null;
  const levelOf = (/** @type {number} */ h) => {
    const i = flow.headings.findIndex((height) => Math.abs(height - h) < 0.6);
    return i < 0 ? 0 : i + 1;
  };
  for (let n = flow.pages[0]; n <= flow.pages[1]; n++) {
    // lettering larger than the largest heading is a title drawn as art, not text to read
    const art = flow.headings[0] + 2;
    const runs = (pages[n] ?? []).filter(
      (r) => r.str.trim() && r.h <= art && r.y > flow.top && r.y < flow.bottom && !(skip[n] ?? []).some((b) => inside(r, b)),
    );
    const gutter = gutterOf(runs, flow.split);
    // a box across both columns (a sidebar) is read after them, so the columns' text runs on past it
    // body lines across the gutter make a box; a heading alone across it is a title in the flow
    const crosses = (/** @type {Run} */ r) => r.x < gutter - 20 && r.x + r.w > gutter + 20;
    const lines = runs.filter((r) => crosses(r) && levelOf(r.h) === 0);
    const across = new Set(lines.map((r) => Math.round(r.y))).size >= 3 ? lines : [];
    const first = Math.min(...across.map((r) => r.y));
    // the box's own heading sits just above its first line
    const title = runs.filter((r) => crosses(r) && levelOf(r.h) > 0 && r.y < first && r.y > first - 40);
    const top = Math.min(first, ...title.map((r) => r.y)) - SAME_LINE;
    let bottom = Math.max(...across.map((r) => r.y)) + SAME_LINE;
    // the box's last line can be short: it starts where the box's lines do, one line below
    const inset = Math.min(...across.map((r) => r.x));
    for (const r of [...runs].sort((p, q) => p.y - q.y)) {
      if (r.y > bottom && r.y - bottom <= 16 && Math.abs(r.x - inset) <= 2) bottom = r.y + SAME_LINE;
    }
    const inBand = (/** @type {Run} */ r) => across.length > 0 && r.y >= top && r.y <= bottom;
    for (const part of ["left", "right", "band"]) {
      const column = runs
        .filter((r) => (part === "band" ? inBand(r) : !inBand(r) && (part === "left" ? r.x < gutter : r.x >= gutter)))
        .sort((a, b) => a.y - b.y || a.x - b.x);
      /** @type {Run[][]} */
      const rows = [];
      for (const run of column) {
        const row = rows.at(-1);
        if (row && Math.abs(row[0].y - run.y) <= SAME_LINE) row.push(run);
        else rows.push([run]);
      }
      for (const row of rows) row.sort((a, b) => a.x - b.x);
      const body = rows.filter((row) => levelOf(Math.max(...row.map((r) => r.h))) === 0);
      const edge = body.length ? Math.min(...body.map((row) => row[0].x)) : 0;
      const right = body.length ? Math.max(...body.map((row) => row[row.length - 1].x + row[row.length - 1].w)) : 0;
      /** where the line before started and ended: a line that ran to the column's edge carries on below */
      let before = { x: -1, end: -1 };
      const leading = median(body.slice(1).map((row, i) => row[0].y - body[i][0].y).filter((d) => d > 0)) || 13;
      for (const row of rows) {
        const level = levelOf(Math.max(...row.map((r) => r.h)));
        const bullet = isBullet(row[0]);
        const text = lineOf(bullet ? row.slice(1) : row);
        if (!text) continue;
        const prev = blocks.at(-1);
        const gap = last ? row[0].y - last.y : Infinity;
        const x = bullet ? (row[1]?.x ?? row[0].x) : row[0].x;
        // the first line of a column finishing the sentence the last column left open
        if (!level && !bullet && last === null && part !== "band" && open) {
          open.text = open.text.endsWith("-") ? open.text + text : `${open.text} ${text}`;
          hang = x;
          before = { x, end: row[row.length - 1].x + row[row.length - 1].w };
          last = { level, y: row[0].y };
          continue;
        }
        if (level) {
          // a heading the page wrapped onto a second line is one heading
          const height = Math.max(...row.map((r) => r.h));
          if (prev && prev.level === level && /** @type {{level: number}|null} */ (last)?.level === level && gap > 0 && gap <= height * 1.3) prev.text += ` ${text}`;
          else blocks.push({ level, text, page: n });
          hang = -1;
        } else {
          const wide = last !== null && gap > leading * GAP;
          const wraps = !wide && !bullet && ((hang >= 0 && Math.abs(x - hang) <= 2) || (!bullet && prev?.level === 0 && /** @type {{level: number}|null} */ (last)?.level === 0 && Math.abs(x - before.x) <= 1.5 && before.end >= right - FULL));
          const starts = !wraps && (bullet || x - (before.x >= 0 ? before.x : edge) > INDENT || !prev || prev.level > 0 || wide);
          if (starts) blocks.push(bullet ? { level: 0, text, page: n, bullet: row[0].str.trim() } : { level: 0, text, page: n });
          else if (prev) prev.text = prev.text.endsWith("-") ? prev.text + text : `${prev.text} ${text}`;
          if (bullet) hang = x;
          else if (!wraps) hang = -1;
          before = { x, end: row[row.length - 1].x + row[row.length - 1].w };
        }
        last = { level, y: row[0].y };
      }
      // a new column starts with no gap to measure
      last = null;
      if (part !== "band") {
        const end = blocks.at(-1);
        open = end && end.level === 0 && !ENDS.test(end.text) ? end : null;
      }
    }
  }
  return blocks;
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Text made safe to put in HTML.
 * @param {string} s
 */
export function escape(s) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The blocks as journal pages, one a chapter (a level-1 heading). Text before
 * the first chapter heading opens a page of its own.
 * A heading that names an imported document gets a link to it after it.
 * @param {Block[]} blocks
 * @param {string} first the name of a page with no heading of its own
 * @param {Record<string, string>} [links] a document's uuid, by its name
 * @returns {{name: string, html: string, page: number}[]} each with the page it starts on
 */
export function chaptersOf(blocks, first, links = {}) {
  /** @type {{name: string, html: string, page: number}[]} */
  const out = [];
  for (const b of blocks) {
    if (b.level === 1) {
      out.push({ name: b.text, html: "", page: b.page ?? 0 });
      continue;
    }
    if (!out.length) out.push({ name: first, html: "", page: b.page ?? 0 });
    const page = out[out.length - 1];
    const mark = b.bullet ? `${b.bullet === "\u00bb" ? "\u00bb" : "\u2022"} ` : "";
    page.html += b.level ? `<h${b.level}>${escape(b.text)}</h${b.level}>` : `<p>${mark}${escape(b.text)}</p>`;
    if (b.level && links[b.text]) page.html += `<p>@UUID[${links[b.text]}]{${escape(b.text)}}</p>`;
  }
  return out;
}

/**
 * The scenes, from their chapter headings and the lead lines under them.
 * @param {Block[]} blocks
 * @param {Leads} leads
 * @returns {Scene[]}
 */
export function scenesOf(blocks, leads) {
  const scene = new RegExp(leads.scene);
  const leadIn = new RegExp(leads.leadIn);
  const leadOut = new RegExp(leads.leadOut);
  const kind = leads.kind ? new RegExp(leads.kind) : null;
  /** @type {Scene[]} */
  const scenes = [];
  for (const b of blocks) {
    const m = b.level === 1 ? b.text.match(scene) : null;
    if (m) {
      scenes.push({ n: Number(m[1]), title: b.text, ins: [], outs: [], leads: false });
      continue;
    }
    const current = scenes.at(-1);
    if (!current || b.level !== 0) continue;
    // one paragraph may hold several header lines run together
    const parts = b.text.split(new RegExp(`(?=${[leads.leadIn, leads.leadOut, leads.kind].filter(Boolean).join("|")})`));
    for (const part of parts) {
      const type = kind ? part.match(kind) : null;
      if (type) {
        current.kind = part.slice(type[0].length).trim();
        continue;
      }
      const into = part.match(leadIn);
      const out = part.match(leadOut);
      if (!into && !out) continue;
      current.leads = true;
      const named = [...part.slice((into ?? out)?.[0].length ?? 0).matchAll(/\d+/g)].map((d) => Number(d[0]));
      if (into) current.ins.push(...named);
      else current.outs.push(...named);
    }
  }
  return scenes;
}

/**
 * The scene map's arrows. Both ends naming a link draws it solid; one end
 * only, faded. A scene with no lead lines is linked in book order and
 * flagged for the GM to check.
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
    if (s.leads || i === 0) return;
    put({ from: scenes[i - 1].n, to: s.n, style: "dashed", check: true });
  });
  return [...edges.values()];
}

/**
 * The scene map as an SVG drawing: a column per step from the first scene,
 * arrows between, a flagged arrow marked for the GM to check.
 * @param {Scene[]} scenes
 * @param {Edge[]} edges
 * @param {{solid: string, faded: string, dashed: string}} [legend] what each kind of arrow means, drawn under the map
 * @returns {string}
 */
export function mapSvg(scenes, edges, legend) {
  // a scene's column is its fewest solid steps from the first scene; the rest place by any arrow after
  /** @type {Map<number, number>} */
  const step = new Map();
  if (scenes.length) step.set(scenes[0].n, 0);
  for (const kinds of [["solid"], ["solid", "faded", "dashed"]]) {
    for (let changed = true; changed; ) {
      changed = false;
      for (const e of edges) {
        const from = step.get(e.from);
        if (!kinds.includes(e.style) || from === undefined) continue;
        if (!step.has(e.to)) {
          step.set(e.to, from + 1);
          changed = true;
        }
      }
    }
  }
  for (const s of scenes) if (!step.has(s.n)) step.set(s.n, 0);
  const W = 200;
  const H = 70;
  const GX = 70;
  const GY = 30;
  /** @type {Map<number, {x: number, y: number}>} */
  const at = new Map();
  /** @type {Map<number, number>} */
  const filled = new Map();
  for (const s of scenes) {
    const col = step.get(s.n) ?? 0;
    const row = filled.get(col) ?? 0;
    filled.set(col, row + 1);
    at.set(s.n, { x: 20 + col * (W + GX), y: 20 + row * (H + GY) });
  }
  const width = 40 + (Math.max(0, ...step.values()) + 1) * (W + GX) - GX;
  // an arrow back to an earlier column loops under the boxes: leave room for it
  const loops = edges.some((e) => (at.get(e.to)?.x ?? 0) < (at.get(e.from)?.x ?? 0));
  const mapHeight = 40 + Math.max(1, ...filled.values()) * (H + GY) - GY + (loops ? 50 : 0);
  const height = mapHeight + (legend ? 30 : 0);
  const ink = "#6e1e1a";
  const arrows = edges.map((e) => {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (!a || !b) return "";
    const x1 = a.x + W;
    const y1 = a.y + H / 2;
    const x2 = b.x;
    const y2 = b.y + H / 2;
    const back = x2 <= x1;
    const below = b.y > a.y;
    const d = a.x === b.x
      ? `M${a.x + W / 2},${below ? a.y + H : a.y} L${b.x + W / 2},${below ? b.y : b.y + H}`
      : back ? `M${a.x + W / 2},${a.y + H} C${a.x + W / 2},${a.y + H + 40} ${b.x + W / 2},${b.y + H + 40} ${b.x + W / 2},${b.y + H}` : `M${x1},${y1} C${x1 + GX / 2},${y1} ${x2 - GX / 2},${y2} ${x2},${y2}`;
    const style = e.style === "dashed" ? ' stroke-dasharray="6 4"' : e.style === "faded" ? ' stroke-opacity="0.4"' : "";
    const mark = e.check ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="16" fill="${ink}">?</text>` : "";
    return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="2"${style} marker-end="url(#head)"/>${mark}`;
  });
  const boxes = scenes.map((s) => {
    const p = at.get(s.n);
    if (!p) return "";
    const [label, ...rest] = s.title.split(/:\s*/);
    return `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="4" fill="#f4ecdc" stroke="${ink}" stroke-width="1.5"/><text x="${p.x + W / 2}" y="${p.y + 22}" text-anchor="middle" font-family="serif" font-size="15" font-weight="bold" fill="${ink}">${escape(label)}</text><text x="${p.x + W / 2}" y="${p.y + 42}" text-anchor="middle" font-family="serif" font-size="13" fill="#2b2118">${escape(rest.join(": ").slice(0, 30))}</text>${s.kind ? `<text x="${p.x + W / 2}" y="${p.y + 60}" text-anchor="middle" font-family="serif" font-size="12" font-style="italic" fill="#5a4a3a">${escape(s.kind.slice(0, 30))}</text>` : ""}</g>`;
  });
  const key = legend
    ? [["solid", ""], ["faded", ' stroke-opacity="0.4"'], ["dashed", ' stroke-dasharray="6 4"']]
        .map(([kind, style], i) => {
          const x = 20 + i * Math.max(260, (width - 40) / 3);
          return `<path d="M${x},${mapHeight + 10} l36,0" stroke="${ink}" stroke-width="2"${style}/><text x="${x + 44}" y="${mapHeight + 14}" font-family="serif" font-size="12" fill="#2b2118">${escape(legend[/** @type {"solid"|"faded"|"dashed"} */ (kind)])}</text>`;
        })
        .join("")
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${ink}"/></marker></defs><rect width="100%" height="100%" fill="#fbf6ec"/>${arrows.join("")}${boxes.join("")}${key}</svg>`;
}
