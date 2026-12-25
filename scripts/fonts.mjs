/**
 * Each user's choice of lettering: the books', or Foundry's own font, for the
 * whole module and, where they want it otherwise, for one kind of window. What
 * a user has not chosen is as the GM starts it in the Style window. This
 * is its one home: one style element sets the faces, and every stylesheet, the
 * GUMSHOE theme and the scene map take theirs from it. A window of no kind
 * listed here follows the choice for everywhere, so a new one needs no work
 * beyond the variables. A window Foundry detaches copies the style as it opens,
 * and follows a change after.
 */
import { MODULE_ID } from "./sheet/pack.mjs";
import { STYLE_HOOK, styleOf } from "./style/style.mjs";
import { faceFor } from "./style/style-math.mjs";
import { words } from "./text.mjs";
import { opensAt } from "./window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const FONTS = /** @type {any} */ ("fonts");
const STYLE_ID = "sots-extras-fonts";

/**
 * Titles, all other text, and the size of a name in the sheet's narrow columns
 * (Foundry's letters are wider, so a step smaller).
 * @type {Record<string, Record<string, string>>}
 */
const FACES = {
  book: { display: "\"Uncial Antiqua\", \"EB Garamond\", serif", serif: "\"EB Garamond\", georgia, serif", narrow: "0.9375rem" },
  foundry: { display: "var(--font-body)", serif: "var(--font-body)", narrow: "0.875rem" },
};

/**
 * The kinds of window with a choice of their own, and what each one covers.
 * @type {Record<string, string>}
 */
const KINDS = {
  hero: ".sots-hero:not(.sots-foe), .sots-official",
  foe: ".sots-foe",
  scene: ".sots-dashboard, .sots-carousel, .sots-nav-tools, .sots-reminders",
  clues: ".sots-clue-manager, .sots-clue:not(.sots-ability-sheet), .sots-give, .sots-dashboard [data-pane=\"clues\"], .sots-board",
  rolls: ".sots-roll-dialog, .sots-contest, .sots-pursuit",
  cards: ".chat-message",
  references: ".sots-reference:not(.sots-contest)",
};

/** @returns {Partial<Record<string, string>>} the user's choices, by kind; one not made is absent */
const chosen = () => /** @type {any} */ (game.settings?.get(MODULE_ID, FONTS)) ?? {};

/**
 * A lettering as custom properties, each with its full name.
 * @param {string} id
 */
export const faceVars = (id) => Object.fromEntries(Object.entries(FACES[id] ?? {}).map(([k, v]) => [`--sots-extras-${k}`, v]));

/** The style sheet for the user's choices. */
function css() {
  const picked = chosen();
  const style = styleOf();
  const face = (/** @type {string} */ of) => faceVars(faceFor(of, picked, style));
  const rule = (/** @type {string} */ selector, /** @type {Record<string, string>} */ f) => `${selector} { ${Object.entries(f).map(([k, v]) => `${k}: ${v};`).join(" ")} }`;
  return [rule("body", face("all")), ...Object.entries(KINDS).map(([kind, selector]) => rule(selector, face(kind)))].join("\n");
}

function dress() {
  const pages = [document, ...[...foundry.applications.detached.windows.values()].map(({ window: win }) => win.document)];
  for (const page of pages) {
    let style = page.getElementById(STYLE_ID);
    if (!style) {
      style = page.createElement("style");
      style.id = STYLE_ID;
      page.head.append(style);
    }
    style.textContent = css();
  }
}

/** The choices as a form; each one shows on every open window as it is made. */
class FontsApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-font-choice",
    tag: "form",
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-fonts"],
    window: { title: "SOTS-EXTRAS.Fonts.Title" },
    position: opensAt("note"),
    form: { handler: FontsApp.#onSubmit, submitOnChange: true, closeOnSubmit: false },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/fonts.hbs` } };

  _prepareContext() {
    const picked = chosen();
    const t = words("Fonts");
    const faces = Object.keys(FACES).map((id) => ({ id, label: t(`Face.${id}`) }));
    const row = (/** @type {string} */ kind, /** @type {{id: string, label: string}[]} */ options, /** @type {string} */ now) => ({ kind, label: t(`Kind.${kind}`), options: options.map((o) => ({ ...o, selected: o.id === now })) });
    return Promise.resolve(/** @type {any} */ ({
      hint: t("KindsHint"),
      all: row("all", [{ id: "", label: t("Start") }, ...faces], picked.all ?? ""),
      kinds: Object.keys(KINDS).map((kind) => row(kind, [{ id: "", label: t("Same") }, ...faces], picked[kind] ?? "")),
    }));
  }

  /**
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} _form
   * @param {{object: Record<string, string>}} data
   */
  static async #onSubmit(_event, _form, data) {
    await game.settings?.set(MODULE_ID, FONTS, /** @type {any} */ (Object.fromEntries(Object.entries(data.object).filter(([, face]) => face in FACES))));
  }
}

export function registerFonts() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, FONTS, /** @type {any} */ ({ scope: "user", config: false, type: Object, default: {}, onChange: dress }));
    game.settings?.registerMenu(MODULE_ID, "fonts", {
      name: "SOTS-EXTRAS.Fonts.Title",
      label: "SOTS-EXTRAS.Fonts.Open",
      hint: "SOTS-EXTRAS.Fonts.Hint",
      icon: "fa-solid fa-font",
      type: /** @type {any} */ (FontsApp),
      restricted: false,
    });
    dress();
  });
  Hooks.on(/** @type {any} */ (STYLE_HOOK), dress);
}
