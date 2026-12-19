/**
 * Entry point of sots-extras. Each subsystem registers itself from here.
 * Nothing is logged on a normal load: a clean console is part of every test
 * pass.
 */
import { configure, registerGumshoe, restore } from "./gumshoe/configure.mjs";
import { registerDashboard } from "./dashboard/dashboard.mjs";
import { registerCarousel } from "./dashboard/carousel.mjs";
import { registerIcons } from "./sheet/icons.mjs";
import { registerImporter } from "./importer/importer.mjs";
import { registerRules } from "./rules/rules.mjs";
import { registerReferences } from "./rules/references.mjs";
import { registerRelay } from "./relay.mjs";
import { registerField } from "./rules/field.mjs";
import { registerWards } from "./rules/wards.mjs";
import { registerDefeat } from "./rules/defeat.mjs";
import { registerAssist } from "./rules/assist.mjs";
import { registerBetween } from "./rules/between.mjs";
import { registerContests } from "./rules/contest.mjs";
import { registerHazards } from "./rules/hazards.mjs";
import { registerFollow } from "./rules/follow.mjs";
import { registerRetry } from "./rules/retry.mjs";
import { registerFrenzy } from "./rules/frenzy.mjs";
import { registerPowers } from "./rules/powers.mjs";
import { registerUses } from "./rules/uses.mjs";
import { registerTeamwork } from "./rules/teamwork.mjs";
import { registerDividers } from "./dividers.mjs";
import { registerBands } from "./rules/band-watch.mjs";
import { registerCorruption } from "./rules/corruption.mjs";
import { registerCurses } from "./rules/curses.mjs";
import { registerOptions } from "./rules/options.mjs";
import { registerArea } from "./rules/area.mjs";
import { registerScars } from "./rules/scars.mjs";
import { registerRefresh } from "./rules/refresh.mjs";
import { registerHealing } from "./rules/healing.mjs";
import { registerInitiative } from "./rules/initiative.mjs";
import { registerSheets } from "./sheet/register.mjs";
import { registerClues } from "./adventure/clue.mjs";
import { registerScenes, scenesOf } from "./adventure/scenes.mjs";
import { registerBeats } from "./adventure/beats.mjs";
import { registerWild } from "./adventure/wild.mjs";
import { registerPicture } from "./adventure/picture.mjs";
import { registerSceneEdit } from "./adventure/scene-edit.mjs";
import { registerHandouts } from "./adventure/handouts.mjs";
import { registerAbilityItems } from "./sheet/ability-item.mjs";
import { registerAbilityGroups } from "./sheet/ability-groups.mjs";
import { registerOrigins } from "./sheet/origin.mjs";

/** The module's id, its flags scope and its settings namespace. */
export const MODULE_ID = "sots-extras";

registerGumshoe();
registerSheets();
registerImporter();
registerDashboard();
registerCarousel();
registerIcons();
registerRules();
registerReferences();
registerRelay();
registerField();
registerWards();
registerTeamwork();
registerDefeat();
registerFollow();
registerRetry();
registerUses();
registerFrenzy();
registerPowers();
registerContests();
registerHazards();
registerAssist();
registerBetween();
registerDividers();
registerBands();
registerCorruption();
registerArea();
registerOptions();
registerCurses();
registerScars();
registerRefresh();
registerHealing();
registerInitiative();
registerClues();
registerScenes();
registerBeats();
registerWild();
registerPicture();
registerSceneEdit();
registerHandouts();
registerAbilityItems();
registerAbilityGroups();
registerOrigins();

Hooks.once("init", () => {
  const mod = game.modules?.get(MODULE_ID);
  if (mod) Object.assign(mod, { api: { gumshoe: { configure, restore }, scenesOf } });
});
