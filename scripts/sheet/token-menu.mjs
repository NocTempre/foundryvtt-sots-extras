/**
 * A sheet's menu offers its token's settings to whoever owns the actor, and
 * Foundry then refuses everyone whose role may not set up tokens. On the
 * module's sheets those lines are there only for who can use them.
 */
const TOKENS = new Set(["configurePrototypeToken", "configureToken"]);

export function registerTokenMenu() {
  Hooks.on(/** @type {any} */ ("getHeaderControlsActorSheetV2"), (/** @type {any} */ app, /** @type {any[]} */ controls) => {
    if (!app.options.classes.includes("sots-extras") || game.user?.can("TOKEN_CONFIGURE")) return;
    // Foundry reads on from this very list
    controls.splice(0, controls.length, ...controls.filter((c) => !TOKENS.has(c.action)));
  });
}
