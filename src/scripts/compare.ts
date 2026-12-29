import { all } from "./dom";

/** Every compare slider on the page: its range input moves the line between the two pictures. */
for (const compare of all(".compare")) {
  const range = compare.querySelector<HTMLInputElement>("input[type=range]");
  range?.addEventListener("input", () => compare.style.setProperty("--at", `${range.value}%`));
}

export function setCompare(compare: HTMLElement, at: number): void {
  const range = compare.querySelector<HTMLInputElement>("input[type=range]");
  if (range) range.value = String(at);
  compare.style.setProperty("--at", `${at}%`);
}

/** Sweep from the old picture to the new one, stopping with the line at `end`. */
export function reveal(compare: HTMLElement, end = 0): void {
  setCompare(compare, end);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  compare.animate([{ "--at": "100%" }, { "--at": `${end}%` }], { duration: 900, easing: "cubic-bezier(.6,0,.2,1)" });
}
