/** What Repute is called, high or low. */
import { LOW_KEY } from "./life-math.mjs";
import { words } from "../text.mjs";

const t = words("Life");

export const reputeName = (/** @type {string} */ kind) => t(`Repute.${kind || "none"}`);

/** Low Repute, as one of the things that may find a clue. */
export const lowChoice = () => ({ value: LOW_KEY, label: reputeName("low") });
