/**
 * Takes off the screen what the GUMSHOE system shows for its other games and
 * has no setting to hide: the token controls' contest and challenge (a contest
 * is on the Chase board, a running total of successes is no rule here), status
 * icons whose rule is off, and item types nobody here makes. Nothing of the
 * system is changed, and nothing a world holds is: an item or a mark of these
 * that is there already stays and works. A GM who turns a rule on in the
 * system's settings has its icon and its type back.
 */
const SYSTEM_ID = "investigator";
const BUTTONS = [`${SYSTEM_ID}Contest`, `${SYSTEM_ID}Challenge`];

/** The system's status icons, by the rule that puts them to use. */
const MARKS = { surprised: "useSurprise", exhausted: "useExhaustion", hurt: "useWoundStatusEffects", seriouslyWounded: "useWoundStatusEffects" };

/** Its item types, by the rule that puts them to use; none for one no rule of SotS needs. */
const TYPES = { bond: "useBonds", networkContact: "useNetworkContacts", card: "useCards", pillarOfSanity: "usePillarsOfSanity", sourceOfStability: "useSourcesOfStability", dedicatedPool: "" };

/** Whether a rule of the system is on; an older system lacks some of them. */
const isOn = (/** @type {string} */ rule) => {
  const settings = /** @type {any} */ (game.settings);
  return Boolean(rule && settings?.settings.has(`${SYSTEM_ID}.${rule}`) && settings.get(SYSTEM_ID, rule));
};

/** Shows a status icon only while its rule is on, asked each time the icons are drawn. */
function hideMarks() {
  const list = /** @type {any} */ (CONFIG).statusEffects;
  for (const [id, rule] of Object.entries(MARKS)) {
    const mark = list[id];
    if (!mark) continue;
    list[id] = {
      ...mark,
      get hud() {
        return isOn(rule) ? mark.hud : false;
      },
    };
  }
}

/**
 * Leaves the other games' types out of the list Foundry offers for a new item.
 * @param {any} _app
 * @param {HTMLElement} element
 */
function hideTypes(_app, element) {
  const select = /** @type {HTMLSelectElement|null} */ (element.querySelector("select[name=type]"));
  // the list of item types alone has this one: other documents ask for a type too
  if (!select?.querySelector("option[value=generalAbility]")) return;
  for (const [type, rule] of Object.entries(TYPES)) {
    const option = /** @type {HTMLOptionElement|null} */ (select.querySelector(`option[value=${type}]`));
    if (option && !option.selected && !isOn(rule)) option.remove();
  }
}

export function registerTidy() {
  Hooks.once("setup", () => {
    hideMarks();
    // after the system's own, which adds them as its code loads
    Hooks.on("getSceneControlButtons", (/** @type {any} */ controls) => {
      for (const name of BUTTONS) Reflect.deleteProperty(controls.tokens?.tools ?? {}, name);
    });
  });
  Hooks.on(/** @type {any} */ ("renderDialogV2"), hideTypes);
}
