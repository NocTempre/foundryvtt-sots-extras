/**
 * What opens a window at a moment it does not come to by itself: a chase being
 * planned, or tied; the walk at a later step; someone hidden in the fight. Each
 * runs in the page, as the GM, on the world occasions.mjs made, which is put
 * back before the next. The page is handed the one function alone, so none may
 * call another from here.
 */

/** @typedef {import("../windows.mjs").Ids} Ids */

/** A chase filled in from a beat, one of its numbers typed over since. */
export async function chasePlanned(/** @type {Ids} */ { foe }) {
  const { openPursuit } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"));
  const one = { ride: "", aboard: "", lit: true, skull: false, bolt: false, key: "athletics", difficulty: null };
  const people = [{ ...one, id: "p0", who: "party", side: "b" }, { ...one, id: "p1", who: `Actor.${foe}`, side: "a" }];
  await openPursuit({ title: "Example beat", chase: { one: false, rules: [{ rule: "lead", on: "all", n: 6 }], people } });
  const app = /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase");
  app.draft = { ...app.draft, rules: app.draft.rules.map((/** @type {any} */ x) => ({ ...x, n: 8 })) };
  await app.render();
}

/** A chase a beat keeps, opened to be changed. */
export async function chaseKept(/** @type {Ids} */ { foe }) {
  const { openPursuit } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"));
  const one = { ride: "", aboard: "", lit: true, skull: false, bolt: false, key: "athletics", difficulty: null };
  await openPursuit({ title: "Example beat", keeps: () => Promise.resolve(), chase: { one: false, rules: [], people: [{ ...one, id: "p0", who: `Actor.${foe}`, side: "a" }] } });
}

/**
 * A chase under way, at a moment: the foe is `up`; the heroes go as a `group`,
 * one of them without points for it; the GM has the `pen` on; one was `caught`,
 * and who stays with them is asked; a race ended in a `tie`.
 */
export async function chaseAt(/** @type {Ids} */ { hero, at = "" }) {
  const [{ keep, pursuit }, { openPursuit }] = await Promise.all(["chase", "chase-app"].map((file) => import(`/modules/sots-extras/scripts/rules/${file}.mjs`)));
  const c = pursuit();
  const flees = c.rows.find((/** @type {any} */ r) => r.side === "a");
  const lead = c.rows.find((/** @type {any} */ r) => r.uuid === `Actor.${hero}`);
  /** @type {(change: (r: any) => any) => any[]} */
  const rows = (change) => c.rows.map((/** @type {any} */ r) => ({ ...r, ...change(r) }));
  const moments = /** @type {Record<string, () => any>} */ ({
    up: () => ({ up: flees.id }),
    group: () => ({ up: lead.id, rows: rows((r) => (r.side === "b" && r !== lead ? { ride: lead.id } : {})) }),
    pen: () => ({ open: true, used: { b: "Charm" } }),
    caught: () => ({ up: null, ask: { what: "stay", id: flees.id }, rows: rows((r) => (r === flees ? { out: { round: 1, why: "caught" } } : {})) }),
    tie: () => ({ one: true, both: false, up: null, rules: [{ rule: "rounds", on: "all", n: 1, since: 1 }], rows: rows(() => ({ side: "b", ride: "", aboard: "", out: null })), over: c.rows.map((/** @type {any} */ r) => r.id) }),
  });
  await keep({ ...c, ...moments[at]() });
  await openPursuit();
}

/** The hero who knows the wards is up, and a foe waits unseen. */
export async function fightHidden(/** @type {Ids} */ { hero }) {
  const { combat } = /** @type {any} */ (game);
  const waits = combat.combatants.find((/** @type {any} */ c) => c.actor.type === "npc");
  await waits.update({ hidden: true });
  await waits.token.update({ hidden: true });
  const { giveTurn } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/initiative.mjs"));
  await giveTurn(combat, combat.combatants.find((/** @type {any} */ c) => c.actorId === hero).id);
}

/** The steps before a fight's first turn. */
export async function fightOpens() {
  const { combat } = /** @type {any} */ (game);
  await combat.update({ "turn": null, "round": 1, "flags.sots-extras.begun": true, "flags.sots-extras.opening": { step: 1, first: "", paid: "", side: "heroes" } });
}

/** The clues as chains, one of them picked that two others open. */
export async function clueChained() {
  const { openClueManager } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/clue-manager.mjs"));
  await openClueManager(2);
  const app = [.../** @type {any} */ (foundry).applications.instances.values()].find((x) => x.constructor.name === "ClueManager");
  const press = async (/** @type {string} */ what) => {
    for (let i = 0; i < 50 && !app.element.querySelector(what); i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    app.element.querySelector(what)?.click();
  };
  await press("[data-action=view][data-view=chains]");
  await press("[data-card=three] [data-action=card], [data-action=card][data-to=three], [data-action=card][data-card=three]");
}

/** The party has no sanctum yet. */
export async function partyHomeless() {
  const g = /** @type {any} */ (game);
  const party = g.actors.get(g.settings.get("sots-extras", "party"));
  await party.unsetFlag("sots-extras", "sanctum");
  party.sheet.tabGroups.primary = "sanctum";
  await party.sheet.render({ force: true });
}

/** The walk through making a hero, on the player's, turned to a step by its number, with the pen on where it has one. */
export async function walkAt(/** @type {Ids} */ { hero, at = "" }) {
  const { panel, topics, isWalk } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/reference-group.mjs"));
  const topic = topics().find(isWalk);
  const until = async (/** @type {() => unknown} */ is) => {
    for (let i = 0; i < 50 && !is(); i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  };
  if (!panel(topic)?.rendered) /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools[topic.id].onChange(new Event("x"), true);
  await until(() => panel(topic)?.rendered);
  const app = panel(topic);
  // a hero of an Ancestry has no Profession of its own to design
  if (at === "1") {
    const { originOf } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/origin.mjs"));
    await originOf(/** @type {any} */ (game).actors.get(hero))?.delete();
  }
  app.turnTo(/** @type {any} */ (game).actors.get(hero));
  await until(() => app.hero?.id === hero && app.element.querySelector(`[data-step="${at || 0}"]`));
  app.element.querySelector(`.sots-walk-line[data-action=toStep][data-to="${at}"]`)?.click();
}

/** The board of a new sanctum, with the open one kept: what to take out of it. */
export async function sanctumMoves() {
  const g = /** @type {any} */ (game);
  const { moveSanctum } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/party-sanctum.mjs"));
  void moveSanctum(g.actors.get(g.settings.get("sots-extras", "party")), "cellar");
  const keep = () => /** @type {HTMLInputElement|null} */ (document.querySelector(".sots-hall-open [name=open][value=keep]"));
  for (let i = 0; i < 50 && !keep(); i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  keep()?.click();
}

/** What the heroes get as an adventure ends, which can be kept with it. */
export async function grantsEnd() {
  const { openGrants } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/grants.mjs"));
  void openGrants();
  const pick = (/** @type {string} */ name) => /** @type {HTMLSelectElement|null} */ (document.querySelector(`.sots-grant-top [name=${name}]`));
  for (let i = 0; i < 50 && !pick("adventure"); i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  for (const [name, value] of [["reason", "end"], ["adventure", pick("adventure")?.options[1]?.value ?? ""]]) {
    const field = /** @type {HTMLSelectElement} */ (pick(name));
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/** The scene is over with tokens left, and the GM is asked what becomes of them. */
export async function sceneOver() {
  const g = /** @type {any} */ (game);
  await g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "pools", [{ id: "refresh", value: 3, max: 6, ended: true }]);
}
