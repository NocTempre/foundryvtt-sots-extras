/**
 * What the GM types in on the Stage Manager reads against the box it stands
 * in, its hint too, whatever Foundry's own theme; the notes take their
 * drawer's width, and a montage shows a hero's name whole.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { clearMade, makeAdventure, PARTS } from "./made.mjs";

const NAME = "sots-extras stage fields";
const HERO = "Example hero of the quay";
const SHOTS = "aia-tmp/shots/stage-fields";

test("every field on the Stage Manager reads against its own box", async ({ gm }) => {
  await clearMade(gm, NAME, HERO);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id ?? "" };
  });
  try {
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Quiet quay", clues: [] }]);
    await gm.evaluate(async ([scene, hero, montageParts]) => {
      const g = /** @type {any} */ (game);
      await /** @type {any} */ (foundry).documents.Actor.create({ name: hero, type: "pc" });
      await g.scenes.get(scene).setFlag("sots-extras", "adventure", { kind: "Long trip", montage: "custom", montageParts });
      await g.scenes.get(scene).activate();
    }, /** @type {const} */ ([made.scenes[0], HERO, PARTS]));
    await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", "1");
    await drawer(gm, "notes");
    const notes = gm.locator("#sots-extras-dashboard [data-pane=notes]");
    await notes.locator("[data-action=montageAdd]").click();
    const turns = notes.locator("[data-montage=who]");
    await expect(turns).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await turns.nth(i).selectOption({ label: HERO });
      await expect(turns.nth(i).locator("option:checked")).toHaveText(HERO);
    }
    // no tooltip over the fields in the picture
    await gm.mouse.move(700, 4);
    await expect(gm.locator("#tooltip.active")).toHaveCount(0);
    fs.mkdirSync(SHOTS, { recursive: true });
    await notes.screenshot({ path: `${SHOTS}/notes.png` });
    const faults = await gm.evaluate((hero) => {
      const pen = /** @type {CanvasRenderingContext2D} */ (document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
      const rgb = (/** @type {string} */ color) => {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = color;
        pen.fillRect(0, 0, 1, 1);
        return [...pen.getImageData(0, 0, 1, 1).data];
      };
      const light = (/** @type {number[]} */ c) => {
        const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (/** @type {string} */ a, /** @type {string} */ b) => {
        const [x, y] = [light(rgb(a)), light(rgb(b))].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const pane = /** @type {HTMLElement} */ (document.querySelector("#sots-extras-dashboard [data-pane=notes]"));
      const said = [];
      for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("#sots-extras-dashboard :is(textarea, select, input:not([type=checkbox]))"))) {
        const own = getComputedStyle(el);
        const name = `${el.closest("[data-pane]")?.getAttribute("data-pane") ?? "stage"} ${el.getAttribute("name") ?? el.className}${el.dataset.montage ?? ""}`;
        // a box left clear shows the page behind it, which the eye judges
        if (rgb(own.backgroundColor)[3] === 0) continue;
        if (ratio(own.color, own.backgroundColor) < 4.5) said.push(`${name}: its words`);
        if (el.hasAttribute("placeholder") && ratio(getComputedStyle(el, "::placeholder").color, own.backgroundColor) < 4.5) said.push(`${name}: its hint`);
      }
      for (const name of ["notes", "table"]) if (/** @type {HTMLElement} */ (pane.querySelector(`textarea[name=${name}]`)).offsetWidth < pane.clientWidth * 0.85) said.push(`${name}: narrower than its drawer`);
      for (const who of /** @type {NodeListOf<HTMLSelectElement>} */ (pane.querySelectorAll("[data-montage=who]"))) {
        const box = getComputedStyle(who);
        pen.font = box.font;
        if (pen.measureText(hero).width > who.clientWidth - Number.parseFloat(box.paddingLeft) - Number.parseFloat(box.paddingRight)) said.push(`montage turn ${who.dataset.turn}: the hero's name is cut off`);
      }
      return said;
    }, HERO);
    expect(faults).toEqual([]);
  } finally {
    await gm.evaluate(async (w) => {
      await /** @type {any} */ (game).scenes.get(w.active)?.activate();
    }, was);
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.kept);
    }, was);
  }
});
