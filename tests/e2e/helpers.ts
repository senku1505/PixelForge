import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const file = (path: string) => new URL(`../../${path}`, import.meta.url).pathname;

export async function openPhoto(page: Page, photo: Parameters<Page["setInputFiles"]>[1] = file("public/samples/raccoon.jpg")) {
  await page.setInputFiles("#picker", photo);
  await expect(page.locator("#editor")).toBeVisible();
  await expect(page.locator("#status")).toHaveText("");
}

/** Set a control the way a person's input would, and wait for the preview to follow. */
export async function set(page: Page, name: string, value: string) {
  await page.evaluate(
    ([name, value]) => {
      const all = [...document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)];
      const control = all.find((c) => c.type === "radio" && c.value === value) ?? all[0]!;
      if (control.type === "radio" || control.type === "checkbox") control.checked = true;
      else control.value = value;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    },
    [name, value] as const,
  );
  await settled(page);
}

/** Wait until the preview has caught up with the settings. */
export async function settled(page: Page) {
  await expect(page.locator("#stage")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

/** A short fingerprint of the preview. */
export const print = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#after")!;
    const small = new OffscreenCanvas(64, 64).getContext("2d")!;
    small.drawImage(canvas, 0, 0, 64, 64);
    return `${canvas.width}x${canvas.height}:${small.getImageData(0, 0, 64, 64).data.join()}`;
  });

export async function save(page: Page, type = "image/png") {
  await page.selectOption("#save [name=type]", type);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save button")]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}

export async function run(page: Page, tool: string, done: RegExp) {
  await page.click(`[data-tool=${tool}]`);
  await page.click(`[data-run=${tool}]`);
  await expect(page.locator("#status")).toHaveText(done, { timeout: 60_000 });
}

/** Size and some pixels of an image file, read by the browser. */
export const inspect = (page: Page, bytes: Buffer, points: [number, number][] = []) =>
  page.evaluate(
    async ([data, points]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      context.drawImage(image, 0, 0);
      const pixels = points.map(([x, y]) => [
        ...context.getImageData(Math.floor(x * (image.width - 1)), Math.floor(y * (image.height - 1)), 1, 1).data,
      ]);
      return { width: image.width, height: image.height, pixels };
    },
    [bytes.toString("base64"), points] as const,
  );
