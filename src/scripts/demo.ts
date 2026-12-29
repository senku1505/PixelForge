import { reveal } from "./compare";
import { all } from "./dom";

for (const demo of all(".demo")) {
  const compare = demo.querySelector<HTMLElement>(".compare")!;
  const before = compare.querySelector<HTMLImageElement>(".before")!;
  const after = compare.querySelector<HTMLImageElement>(".after")!;
  const buttons = all<HTMLButtonElement>("button", demo);
  let latest = 0;
  for (const button of buttons) {
    button.addEventListener("click", async () => {
      const mine = ++latest;
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      const files = [button.dataset["before"]!, button.dataset["after"]!].map((name) => `/samples/${name}`);
      // Have both pictures ready before swapping, so the photo never blinks.
      await Promise.allSettled(files.map((src) => Object.assign(new Image(), { src }).decode()));
      if (mine !== latest) return;
      [before.src, after.src] = files as [string, string];
      after.alt = button.dataset["alt"]!;
      reveal(compare, 50);
    });
  }
}
