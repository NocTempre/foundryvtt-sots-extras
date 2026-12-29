/**
 * A tick over a list of ticks: it shows whether all, some or none of them are on, and sets them all.
 * @param {HTMLElement} group what holds them, and hears each change
 * @param {HTMLInputElement} all
 * @param {HTMLInputElement[]} own
 */
export function tickAll(group, all, own) {
  const show = () => {
    const n = own.filter((x) => x.checked).length;
    all.checked = n > 0 && n === own.length;
    all.indeterminate = n > 0 && n < own.length;
  };
  all.addEventListener("change", () => {
    for (const x of own) if (!x.matches(":disabled")) x.checked = all.checked;
  });
  group.addEventListener("change", show);
  show();
}
