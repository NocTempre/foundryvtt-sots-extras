/** The styles take every value the GM may change from its one home, styles/values.css. Stylelint refuses a colour, a space, a corner, a line or a size of lettering written anywhere else. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { APART } from "../../scripts/style/color-math.mjs";
import { FOUNDRY, OUTLINED, READABLE, SPACES, START, apart, contrast, fitsStyle, isColor, standsOn, styleVars, styleWarnings, twinOf, wholeStyle } from "../../scripts/style/style-math.mjs";
import { groupRows } from "../../scripts/sheet/layout.mjs";
import { filesIn, read } from "./source.mjs";

const VALUES = "styles/values.css";
const values = new Map([...read(VALUES).matchAll(/^ {2}--sots-extras-(?<name>[\w-]+): (?<value>[^;]+);/gmu)].map(({ groups }) => [groups?.name, groups?.value]));
const rows = [...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(?<key>\w+)", "(?<color>#\w+)"/gmu)].map(({ groups }) => ({ name: `c-${groups?.key}`, color: groups?.color }));
const styles = filesIn("styles", ".css").filter((f) => f !== VALUES);

void test("a palette row starts with the same colour in the table and in the styles", () => {
  assert.ok(rows.length > 20, "the colour rows were read");
  assert.deepEqual(rows.filter(({ name, color }) => values.get(name) !== color), []);
});

void test("what the Style window sets starts with the same value there and in the styles", () => {
  const cut = (/** @type {string|undefined} */ value) => value?.replaceAll("var(--sots-extras-size-cut)", String(values.get("size-cut")));
  const started = Object.entries(styleVars(START)).map(([name, value]) => [name.replace("--sots-extras-", ""), value]);
  assert.deepEqual(started.filter(([name, value]) => cut(values.get(name)) !== value), []);
  assert.deepEqual([...values.keys()].filter((name) => name?.startsWith("space-")).map((name) => Number(name?.slice(6))).filter((n) => n > 3), [...SPACES]);
});

void test("every shared value a style or script names is there, and every one but a palette row's is used", () => {
  const named = new Set([...styles, VALUES, ...filesIn("scripts", ".mjs")].flatMap((f) => [...read(f).matchAll(/var\(--sots-extras-(?<name>(?:c|pip|space|corner|text|weight|size|shape)-[\w-]+)/gu)].map(({ groups }) => groups?.name)));
  assert.deepEqual([...named].filter((name) => !values.has(name)), [], "no value");
  const ofRows = new Set(rows.flatMap(({ name }) => [name, name.replace("c-", "pip-")]));
  assert.deepEqual([...values.keys()].filter((name) => !ofRows.has(String(name)) && !named.has(name)), [], "never used");
});

void test("the guide's site takes its colours, letters and sizes from the module", () => {
  const site = ["site/src/styles/site.css", "site/src/content/docs/index.mdx", "site/src/pages/gallery.astro"];
  assert.deepEqual(site.flatMap((f) => [...read(f).matchAll(/var\(--sots-extras-(?<name>(?:c|pip|space|corner|text|weight|size|shape)-[\w-]+)/gu)].map(({ groups }) => String(groups?.name))).filter((name) => !values.has(name)), [], `not in ${VALUES}`);
  assert.deepEqual(site.filter((f) => /garamond|uncial|font-family: (?!var\()/iu.test(read(f))), [], "take the letters from --sots-extras-serif and --sots-extras-display");
  // a picture's file can't name a value, so its colours are held to be some
  const colours = new Set(values.values());
  assert.deepEqual(["site/src/assets/mark.svg", "site/public/favicon.svg"].flatMap((f) => [...read(f).matchAll(/#[\da-f]{3,8}\b/gu)].map(([colour]) => `${f}: ${colour}`)).filter((said) => !colours.has(said.split(": ")[1])), [], `not in ${VALUES}`);
});

void test("a style names a colour without a value of its own beside it", () => {
  assert.deepEqual(styles.filter((f) => /var\(--sots-extras-c-[\w-]+,/u.test(read(f))), []);
});

void test("where the colour of words on the night is a ground, the words on it are the night's", () => {
  const bodies = styles.flatMap((f) => [...read(f).matchAll(/(?<names>[^{}]*)\{(?<body>[^{}]*)\}/gu)].map(({ groups }) => ({ said: `${f}: ${groups?.names.trim()}`, body: groups?.body ?? "" })));
  const turned = bodies.filter(({ body }) => /background: var\(--sots-extras-(?:c-)?on-night\)/u.test(body));
  assert.ok(turned.length > 0, "the rules were read");
  assert.deepEqual(turned.filter(({ body }) => !/(?<!-)color: var\(--sots-extras-(?:c-)?night\)/u.test(body)).map(({ said }) => said), [], "a style may make both pale: take the paper, or write in the night's colour");
});

void test("only styles/frame.css styles a window's frame, and no window overrides how Foundry makes it", () => {
  const frame = /\.sots-extras(?![\w-])[^{},]*\.window-|--sots-extras-(?:banner|on-banner|subject|subject-title):/u;
  assert.deepEqual(styles.filter((f) => f !== "styles/frame.css" && frame.test(read(f))), [], "take what a window looks like to the frame");
  assert.deepEqual(filesIn("scripts", ".mjs").filter((f) => f !== "scripts/frame.mjs" && /\b_renderFrame\(|header-control/u.test(read(f))), [], "a switch goes on the title bar through _getFrameButtons");
});

void test("an open list has one ground and one colour of words, from styles/frame.css", () => {
  const lines = (/** @type {string} */ f) => [...read(f).matchAll(/(?<names>[^{}]*)\{(?<body>[^{}]*)\}/gu)].map(({ groups }) => ({ names: groups?.names.trim() ?? "", body: groups?.body ?? "" })).filter(({ names }) => /(?<![\w-])(?:option|optgroup)(?![\w-])/u.test(names.replaceAll(/\/\*[\s\S]*?\*\/|:has\([^{]*?\)\)?/gu, "")));
  const [every] = lines("styles/frame.css");
  assert.match(every.names, /\.sots-extras :where\(option, optgroup\)$/u, "it reaches every list of the module");
  assert.match(every.body, /background: var\(--sots-extras-c-field\);\s+color: var\(--sots-extras-c-text\);/u, "Foundry gives a list no ground, or one that doesn't go with the style's words");
  // the line pointed at may take a shade
  const others = styles.filter((f) => f !== "styles/frame.css").flatMap((f) => lines(f).filter(({ names, body }) => !/:hover|:focus/u.test(names) && /(?<![\w-])(?:background(?:-color)?|color):/u.test(body)).map(({ names }) => `${f}: ${names}`));
  assert.deepEqual(others, [], "leave an open list's colours to styles/frame.css");
});

void test("every window has the sheet's ink, paper and lettering", () => {
  const scripts = filesIn("scripts", ".mjs");
  const rules = styles.flatMap((f) => [...read(f).matchAll(/(?<names>[^{}]*)\{(?<body>[^{}]*)\}/gu)].map(({ groups }) => ({ names: groups?.names ?? "", body: groups?.body ?? "" })));
  const has = new Set(rules.filter(({ body }) => body.includes("--sots-extras-ink:")).flatMap(({ names }) => [...names.matchAll(/\.(?<name>sots-(?!extras\b)[\w-]+)/gu)].map((m) => m[1])));
  const windows = scripts.flatMap((f) => [...read(f).matchAll(/classes: \["sots-extras", (?<names>[^\]]+)\]/gu)].map(({ groups }) => ({ f, names: [...(groups?.names ?? "").matchAll(/"(?<name>[^"]+)"/gu)].map((m) => m[1]) })));
  assert.ok(windows.length > 15, "the windows were read");
  assert.deepEqual(windows.filter(({ names }) => !names.some((name) => has.has(name))), [], 'give it the class "sots-frame"');
});

void test("one place says how large a window opens, draws its tabs, and gives it the edit pen", () => {
  const scripts = filesIn("scripts", ".mjs");
  const own = "scripts/window-size.mjs";
  const sizes = /\b(?:width|height): ?\d{3}/u;
  assert.deepEqual(scripts.filter((f) => f !== own && sizes.test(read(f))), [], `take a window's size from ${own}`);
  assert.match(read("styles/frame.css"), /min-width: var\(--sots-extras-least-width/u, `take how small a window may be from ${own}`);
  assert.doesNotMatch(read("styles/dashboard.css"), /screen-rail, \d/u, `take the drawer's width from ${own}`);
  const windows = scripts.flatMap((f) => [...read(f).matchAll(/static DEFAULT_OPTIONS = [\s\S]*?\n {2}\}/gu)].filter(([all]) => all.includes('"sots-extras"') && !all.includes("frame: false")).map(([all]) => ({ f, all })));
  assert.ok(windows.length > 15, "the windows were read");
  assert.deepEqual(windows.filter(({ all }) => !/position: (?:opensAt\(|\{ \.\.\.ASKS \})/u.test(all)).map(({ f }) => f), [], "a window says what it opens at");
  assert.deepEqual(filesIn("templates", ".hbs").filter((f) => f !== "templates/tabs.hbs" && /data-action="tab"|role="tab|sheet-tabs/u.test(read(f))), [], "draw tabs with {{> sotsTabs}}");
  assert.deepEqual(filesIn("templates", ".hbs").filter((f) => read(f).includes("data-application-part=") && read(f).includes("{{> sotsTabs}}")), [], "a frame that says which page is open redraws all it holds: {{> sotsTabs still=true}}");
  assert.deepEqual(scripts.filter((f) => f !== "scripts/frame.mjs" && read(f).includes("_getFrameButtons")), [], "the pen comes from WithPen");
});

/** The windows with a frame and no pen: they hold objects of the game in play, and are worked all the time. */
const HOLDERS = /** @type {string[]} */ ([]);
/** What fills the scene, and is no window. */
const SCREEN = ["CarouselApp", "DashboardApp"];
/** What draws no window of its own: a style's sheet opens the Style window, the module settings' button the importer. */
const OPENS = ["ImporterMenu", "StyleSheet"];

void test("a window is an object with the shared pen, a holder of objects in play, or has no frame", () => {
  const windows = filesIn("scripts", ".mjs").flatMap((f) => read(f).split(/^(?=(?:export )?class )/mu).flatMap((body) => {
    const { name = "", base = "" } = /^(?:export )?class (?<name>\w+) extends (?<base>[^\n]*(?:V2|PasteApp|TableSheet)[^\n]*) \{/u.exec(body)?.groups ?? {};
    // a base for others opens no window itself
    return name && name !== "PasteApp" ? [{ name, pen: /With(?:Item)?Pen\(|TableSheet/u.test(base), loose: body.includes('"sots-loose"') }] : [];
  }));
  assert.ok(windows.length > 20, "the windows were read");
  const framed = windows.filter(({ pen, loose }) => !pen && !loose).map(({ name }) => name);
  assert.deepEqual(framed.toSorted(), [...HOLDERS, ...SCREEN, ...OPENS].toSorted(), 'an object takes the pen from WithPen in scripts/frame.mjs or WithItemPen in scripts/pen.mjs; what is no object takes the class "sots-loose"');
});

void test("a script takes a colour by its name, but for the tables the GM's own colours start in", () => {
  const homes = new Set(["scripts/rules/table-store.mjs", "scripts/sheet/layout.mjs", "scripts/style/style-math.mjs"]);
  assert.deepEqual(filesIn("scripts", ".mjs").filter((f) => !homes.has(f)).flatMap((f) => [...read(f).matchAll(/["'` ]#[\da-f]{6}\b/gu)].map(([said]) => `${f}: ${said}`)), []);
});

void test("a heading no style names can be read: it takes the colour round it, not Foundry's pale one", () => {
  assert.match(read("styles/frame.css"), /^\.sots-extras :where\(h1, h2, h3, h4, h5, h6\) \{\n {2}color: inherit;\n\}/mu);
});

void test("every class a style names is on something", () => {
  const written = [...filesIn("scripts", ".mjs"), ...filesIn("templates", ".hbs")].map(read).join("\n");
  // a name a script ends itself, as in `sots-screen-${id}`
  const begun = [...new Set([...written.matchAll(/(?<start>sots-[\w-]*-)(?:\$\{|\{\{)/gu)].map(({ groups }) => groups?.start ?? ""))].filter((start) => start !== "sots-extras-");
  const styled = new Set(styles.flatMap((f) => [...read(f).matchAll(/\.(?<name>sots-[\w-]+)/gu)].map(({ groups }) => groups?.name ?? "")));
  assert.deepEqual([...styled].filter((name) => !written.includes(name) && !begun.some((start) => name.startsWith(start))), []);
});

/** The darker states of the two tracks: shades of one meaning, only ever on their own track, so the rule leaves them out. */
const SHADE = /^c-(?:health|morale)\d$/u;
const groups = groupRows().map(({ key, color }) => ({ name: key, color }));
const marks = [...rows.filter(({ name }) => !SHADE.test(name)).map(({ name, color }) => ({ name: name.slice(2), color: String(color) })), ...groups];

void test("no two colours that mean something look alike, as marks or as window frames, to any reader", () => {
  assert.ok(marks.length > 27, "the colours were read");
  const pairs = marks.flatMap((one, i) => marks.slice(i + 1).map((two) => ({ who: `${one.name} and ${two.name}`, ...apart(one.color, two.color, START) })));
  assert.deepEqual(pairs.filter((p) => p.all < APART.all || p.blind < APART.blind), [], `at least ${APART.all} apart, ${APART.blind} for colour-blind readers: move the one the book backs less (docs/guides/style-guide.md)`);
});

void test("the plain style's colours can be read and stand clear of those that mean something, by the Style window's own check", () => {
  const inGroup = new Set(groups.map(({ name }) => name));
  const ours = Object.fromEntries([...marks.map(({ name, color }) => [inGroup.has(name) ? `group-${name}` : name, color]), ...rows.filter(({ name }) => SHADE.test(name)).map(({ name, color }) => [name.slice(2), String(color)])]);
  const strange = Object.entries(FOUNDRY).filter(([key, value]) => !fitsStyle(key, value) && !(key in ours && isColor(value)));
  assert.deepEqual(strange, []);
  const plain = { ...ours, ...Object.fromEntries(Object.entries(FOUNDRY).filter(([key]) => key in ours).map(([key, value]) => [key, String(value)])) };
  // compared with no start, so that every colour is looked at
  const clear = Object.fromEntries(Object.entries(plain).filter(([key]) => !SHADE.test(`c-${key}`)));
  assert.deepEqual(styleWarnings(clear, {}, wholeStyle(FOUNDRY)), {});
  const paper = String(FOUNDRY.paper);
  assert.deepEqual(Object.entries(plain).filter(([key, color]) => key !== "bar" && contrast(color, paper) < OUTLINED).map(([key]) => key), [], "what marks something can be seen on the paper");
});

const icons = [
  ...[...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(?<name>\w+)", "(?:#\w+)?"(?:, "(?<icon>[^"]*)")?/gmu)].map(({ groups: row }) => ({ name: String(row?.name), icon: row?.icon ?? "" })).filter(({ name }) => !SHADE.test(`c-${name}`)),
  ...groupRows().map(({ key, icon }) => ({ name: key, icon })),
];

void test("an icon stands out on its disc, light or dark by what the disc's colour asks, and the disc's line on paper", () => {
  const [paper, light, dark] = [START.paper, START.cream, START.text].map(String);
  assert.deepEqual(marks.filter(({ color }) => contrast(color, standsOn(color, light, dark)) < OUTLINED).map(({ name }) => name), []);
  assert.ok(contrast(dark, paper) >= OUTLINED, "the line round a disc or a pale point");
});

void test("words on a colour that means something are light or dark by what it asks, and can be read", () => {
  const keys = new Set(marks.map(({ name }) => name));
  const set = /background(?:-color)?: var\(--sots-extras-(?:c-)?(?<key>\w+)[,)]/u;
  const fixed = /[\s{]color: var\(--sots-extras-(?:c-)?(?:cream|white|text|on-night)\)/u;
  const named = { live: "turn", found: "good", changed: "good", dot: "dot" };
  const blocks = styles.flatMap((f) => [...read(f).matchAll(/\{[^{}]*\}/gu)].map(([all]) => ({ f, all, on: set.exec(all)?.groups?.key ?? "" })));
  assert.deepEqual(blocks.filter(({ all, on }) => (keys.has(on) || on in named) && fixed.test(all)).map(({ f, on }) => `${f}: ${on}`), [], "take var(--sots-extras-on-<key>)");
  const used = new Set(styles.flatMap((f) => [...read(f).matchAll(/var\(--sots-extras-on-(?<key>\w+),/gu)].map(({ groups }) => groups?.key)));
  const [light, dark] = [START.cream, START.text].map(String);
  assert.deepEqual(marks.filter(({ name, color }) => used.has(name) && contrast(color, standsOn(color, light, dark)) < READABLE), []);
});

void test("every colour that means something has an icon, and no two share one", () => {
  assert.deepEqual(icons.filter(({ icon }) => !icon), []);
  const all = Object.fromEntries(icons.map(({ name, icon }) => [name, icon]));
  assert.deepEqual(icons.map(({ name, icon }) => [name, twinOf(name, icon, all)]).filter(([, twin]) => twin), []);
});

/** The windows of one part, and why. */
const ONE = new Map([
  ["scripts/importer/foe-window.mjs", "one text to paste, never drawn again while it is open"],
  ["scripts/fonts.mjs", "a short form that is never drawn again while it is open"],
  ["scripts/style/icon-picker.mjs", "draws its own tiles, and is never drawn whole again while it is open"],
]);

void test("a window draws again only the parts that changed", () => {
  const drawn = filesIn("scripts", ".mjs").filter((f) => read(f).includes("static PARTS"));
  const whole = drawn.filter((f) => !/\bRedrawsParts\(/u.test(read(f)));
  assert.deepEqual(whole.filter((f) => !ONE.has(f)), [], "give it a frame and parts (scripts/sheet/parts.mjs)");
  assert.deepEqual([...ONE.keys()].filter((f) => !whole.includes(f)), [], "take it off the list");
});

void test("a window's frame has a place for each of its parts, and no other", () => {
  const wrong = filesIn("scripts", ".mjs").flatMap((f) => [...read(f).matchAll(/partsOf\("(?<name>[\w-]+)", \[(?<ids>[^\]]*)\]/gu)].flatMap(({ groups }) => {
    const { name = "", ids = "" } = groups ?? {};
    const named = [...ids.matchAll(/"(?<id>\w+)"/gu)].map((m) => String(m.groups?.id)).toSorted();
    const places = [...new Set([...read(`templates/${name}.hbs`).matchAll(/data-application-part="(?<id>\w+)"/gu)].map((m) => String(m.groups?.id)))].toSorted();
    // a frame that takes its places from a list has one for each part by its make
    return read(`templates/${name}.hbs`).includes('data-application-part="{{') || JSON.stringify(named) === JSON.stringify(places) ? [] : [`${name}: ${named.join(" ")} / ${places.join(" ")}`];
  }));
  assert.deepEqual(wrong, []);
});

void test("a button that can't be pressed is dimmed by the one value for it", () => {
  const own = filesIn("styles", ".css").flatMap((f) => [...read(f).matchAll(/(?<selector>[^{}]*):disabled[^{}]*\{[^{}]*opacity: 0?\.\d/gu)].map((m) => `${f}: ${String(m.groups?.selector).trim()}`));
  assert.deepEqual(own, [], "opacity: var(--sots-extras-shape-off) (styles/values.css)");
});

void test("nothing is laid over a portrait: what a scene card or a range map's coin shows beside it has a row of its own", () => {
  const over = styles.flatMap((f) => [...read(f).matchAll(/^(?<selector>[^{}@]+)\{(?<body>[^{}]*)\}/gmu)].filter(({ groups }) => String(groups?.body).includes("position: absolute") && /\.sots-(?:screen-(?:tile|tools|name|face)|range-(?:coin|unit|extras|group|link))(?![\w-])(?![^,]*::)/u.test(String(groups?.selector).replaceAll(/\/\*[\s\S]*?\*\//gu, ""))).map(({ groups }) => `${f}: ${groups?.selector.trim().split("\n").at(-1)}`));
  assert.deepEqual(over, []);
});

void test("in a window only a list its template marks as endless scrolls, never one inside another", () => {
  // what lies over the scene has a drawer's height, not a page's
  const overScene = new Set(["styles/dashboard.css", "styles/clue-board.css", "styles/foci.css", "styles/carousel.css", "styles/reminders.css"]);
  // the pages themselves scroll only on a screen too low for them at the size of lettering picked
  const pages = new Set([
    ".sots-extras [data-endless]",
    ".sots-extras.application > .window-content",
    ".sots-extras.application.sots-design > .window-content",
    ".sots-extras.application.sots-roll-dialog > .window-content > .dialog-form > .dialog-content",
    ".sots-extras .sots-tabs.is-side",
    ".sots-extras .sots-tabs-body",
    ".sots-extras.sots-hero.is-full .sots-page",
    ".sots-extras .sots-party-page",
    ".sots-extras.sots-style .sots-style-pane",
    ".sots-extras.sots-importer .sots-importer-body",
    ".sots-extras.sots-options .sots-options-body",
    ".sots-extras .sots-scene-links multi-checkbox",
  ]);
  const scrolls = styles.filter((f) => !overScene.has(f)).flatMap((f) => [...read(f).replaceAll(/\/\*[\s\S]*?\*\//gu, "").matchAll(/(?<names>[^{}]+)\{(?<body>[^{}]*)\}/gu)].filter(({ groups }) => /overflow(?:-y)?: (?:auto|scroll)/u.test(groups?.body ?? "")).map(({ groups }) => (groups?.names ?? "").trim()));
  assert.deepEqual(scrolls.filter((name) => !pages.has(name)), [], "mark the list data-endless in its template, or split the page");
  assert.ok(filesIn("templates", ".hbs").some((f) => read(f).includes("data-endless")), "the marks were read");
});

void test("no page has a name field of its own: a window's name is typed in its title bar", () => {
  // these two make something new, which has no window yet
  const makes = ["templates/clue-manager-groups.hbs", "templates/lines-into.hbs"];
  assert.deepEqual(filesIn("templates", ".hbs").filter((f) => read(f).includes('name="name"')), makes, "say the name in the window's `bar` (scripts/bar.mjs)");
});
