/**
 * Authoring aid, not a test: dumps the text runs of some pages of the user's
 * own PDF, read by Foundry's own pdf.js in the live world (the engine the
 * importer runs on), to aia-tmp/ for measuring register boxes, with a picture
 * of each page at 2 pixels a point (aia-tmp/author-page-<n>.png). Book text,
 * so the output never leaves aia-tmp/. Runs only when asked:
 * SOTS_AUTHOR=<pdf path> SOTS_AUTHOR_PAGES=16,17 npm run e2e -- author
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const pdf = process.env.SOTS_AUTHOR;
const pages = String(process.env.SOTS_AUTHOR_PAGES ?? "").split(",").map(Number).filter((n) => n > 0);

test("dump page runs for authoring", async ({ gm }) => {
  test.skip(!pdf || !pages.length, "SOTS_AUTHOR and SOTS_AUTHOR_PAGES name a PDF and its pages");
  await gm.evaluate(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.id = "sots-author-pdf";
    document.body.append(input);
  });
  await gm.setInputFiles("#sots-author-pdf", String(pdf));
  const { out: runs, pictures, images } = await gm.evaluate(async (wanted) => {
    const input = /** @type {HTMLInputElement} */ (document.getElementById("sots-author-pdf"));
    const { openPdf, pageImages, pageRuns } = await import(new URL("/modules/sots-extras/scripts/importer/pdf.mjs", location.href).href);
    const book = await openPdf(input.files?.[0]);
    /** @type {Record<number, any[]>} */
    const out = {};
    /** @type {Record<number, string>} */
    const pictures = {};
    /** @type {Record<number, any[]>} */
    const images = {};
    for (const n of wanted) {
      out[n] = (await pageRuns(book.doc, n)).map((/** @type {any} */ r) => [Math.round(r.x), Math.round(r.y), Math.round(r.w), r.str, Math.round(r.h * 10) / 10]);
      const page = await book.doc.getPage(n);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      pictures[n] = canvas.toDataURL("image/png");
      images[n] = [];
      for (const i of await pageImages(book.doc, n)) {
        const blob = i.width >= 150 && i.height >= 150 ? await i.blob() : null;
        const url = blob ? await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => {
            resolve(r.result);
          };
          r.readAsDataURL(blob);
        }) : null;
        images[n].push([i.name, i.width, i.height, url]);
      }
    }
    await book.release();
    input.remove();
    return { out, pictures, images };
  }, pages);
  expect(Object.keys(runs)).toHaveLength(pages.length);
  fs.mkdirSync("aia-tmp", { recursive: true });
  fs.writeFileSync("aia-tmp/author-runs.json", JSON.stringify(runs).replaceAll("],[", "],\n["));
  for (const list of Object.values(images)) for (const i of list) if (i[3]) fs.writeFileSync(`aia-tmp/author-image-${i[0]}.webp`, Buffer.from(String(i[3]).split(",", 2)[1], "base64"));
  fs.writeFileSync("aia-tmp/author-images.json", JSON.stringify(Object.fromEntries(Object.entries(images).map(([n, l]) => [n, l.map((i) => i.slice(0, 3))]))));
  for (const [n, url] of Object.entries(pictures)) fs.writeFileSync(`aia-tmp/author-page-${n}.png`, Buffer.from(url.split(",", 2)[1], "base64"));
});
