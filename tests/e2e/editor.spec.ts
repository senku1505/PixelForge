import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { file, inspect, openPhoto, print, run, save, set, settled } from "./helpers";

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
});
test.afterEach(() => expect(problems).toEqual([]));

const edits: [name: string, value: string][] = [
  ["adjust.brightness", "40"], ["adjust.contrast", "40"], ["adjust.saturation", "-80"], ["adjust.sharpness", "100"],
  ["effect.name", "grayscale"], ["effect.name", "sepia"], ["effect.name", "negative"], ["effect.name", "threshold"],
  ["filter.name", "blur"], ["filter.name", "smooth"], ["filter.name", "sharpen"], ["filter.name", "edges"],
  ["filter.name", "emboss"], ["filter.name", "contour"], ["outline.style", "light"], ["outline.style", "dark"],
  ["vignette.intensity", "80"], ["watermark.text", "© Test"], ["frame.width", "8"], ["transform.angle", "20"],
  ["transform.flip", "on"], ["transform.width", "500"], ["enhance.denoise", "20"], ["enhance.upscale", "2"],
];

test("every setting changes the preview, and undo brings the photo back", async ({ page }) => {
  await page.goto("/");
  await openPhoto(page);
  const start = await print(page);
  for (const [name, value] of edits) {
    await set(page, name, value);
    expect(await print(page), `${name} ${value}`).not.toBe(start);
    await page.click("#undo");
    await settled(page);
    expect(await print(page), `undo ${name} ${value}`).toBe(start);
  }
  await expect(page.locator("#undo")).toBeDisabled();
});

test("the download matches the preview at full size", async ({ page }) => {
  await page.goto("/");
  // A 4000 by 3000 photo, so the preview is made at 40% of the size.
  const big = await page.evaluate(async () => {
    const image = await createImageBitmap(await (await fetch("/samples/raccoon.jpg")).blob());
    const canvas = new OffscreenCanvas(4000, 3000);
    canvas.getContext("2d")!.drawImage(image, 0, 0, 4000, 3000);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg" })).arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  });
  await openPhoto(page, { name: "big.jpg", mimeType: "image/jpeg", buffer: Buffer.from(big, "base64") });
  const checks: [string, string][] = [
    ["adjust.sharpness", "100"], ["filter.name", "blur"], ["filter.name", "smooth"], ["filter.name", "emboss"],
    ["outline.style", "light"], ["vignette.intensity", "80"], ["watermark.text", "© Test"], ["frame.width", "8"],
    ["transform.angle", "20"], ["enhance.denoise", "20"],
  ];
  for (const [name, value] of checks) {
    await set(page, name, value);
    const { bytes } = await save(page);
    const difference = await page.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const preview = document.querySelector<HTMLCanvasElement>("#after")!;
      const read = (source: CanvasImageSource) => {
        const context = new OffscreenCanvas(400, 300).getContext("2d")!;
        context.imageSmoothingQuality = "high";
        context.drawImage(source, 0, 0, 400, 300);
        return context.getImageData(0, 0, 400, 300).data;
      };
      const [a, b] = [read(preview), read(image)];
      return { mean: a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length, width: image.width };
    }, bytes.toString("base64"));
    expect(difference.width, name).toBeGreaterThan(3000);
    // Lines are a whole number of pixels wide, so theirs cannot match as closely.
    expect(difference.mean, `${name} ${value}`).toBeLessThan(name === "outline.style" ? 12 : 6);
    await page.click("#undo");
    await settled(page);
  }
});

test("edits combine, can be changed later, and can be removed one by one", async ({ page }) => {
  await page.goto("/");
  await openPhoto(page);
  await set(page, "effect.name", "sepia");
  await set(page, "frame.width", "10");
  await expect(page.locator("#size")).toHaveText("1178 × 922 px");
  await expect(page.locator("#applied li")).toHaveCount(2);
  await page.click("text=Remove color effects");
  await expect(page.locator("#applied li")).toHaveCount(1);
  await expect(page.locator("[name='effect.name'][value=none]")).toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(page.locator("#applied li")).toHaveCount(2);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator("#applied li")).toHaveCount(1);
});

test("typing a size and pressing Enter works, and bad sizes are ignored", async ({ page }) => {
  await page.goto("/rotate-and-resize");
  await openPhoto(page);
  await page.getByLabel("Width, px").fill("512");
  await page.keyboard.press("Enter");
  await expect(page.locator("#size")).toHaveText("512 × 384 px");
  await page.getByLabel("Width, px").fill("-5");
  await expect(page.locator("#size")).toHaveText("1024 × 768 px");
  await page.getByLabel("Width, px").fill("");
  await page.click("text=Turn right");
  await expect(page.locator("#size")).toHaveText("768 × 1024 px");
});

test("each file type downloads with the right name and contents", async ({ page }) => {
  await page.goto("/");
  await openPhoto(page);
  for (const [type, extension, magic] of [["image/png", "png", "PNG"], ["image/jpeg", "jpg", "\u00ff\u00d8"], ["image/webp", "webp", "WEBP"]] as const) {
    const { name, bytes } = await save(page, type);
    expect(name).toBe(`raccoon-pixelforge.${extension}`);
    expect(bytes.subarray(0, 16).toString("latin1")).toContain(magic);
    expect(await inspect(page, bytes)).toMatchObject({ width: 1024, height: 768 });
  }
});

test("lower quality makes a smaller file, and PNG has no quality to choose", async ({ page }) => {
  await page.goto("/");
  await openPhoto(page);
  const quality = page.locator("#save [name=quality]");
  await expect(quality).toBeHidden();
  for (const type of ["image/jpeg", "image/webp"]) {
    await page.selectOption("#save [name=type]", type);
    await expect(quality).toBeVisible();
    const sizes: number[] = [];
    for (const label of ["Low", "Fine", "High"]) {
      await quality.selectOption({ label });
      sizes.push((await save(page, type)).bytes.length);
    }
    expect(sizes[0]).toBeLessThan(sizes[1]!);
    expect(sizes[1]).toBeLessThan(sizes[2]!);
  }
});

test("sideways photos are turned upright and location data is dropped", async ({ page }) => {
  // Add an Exif block to a JPEG: orientation 6 (turn right), and a marker standing in for private details.
  const jpeg = readFileSync(file("public/samples/raccoon.jpg"));
  const exif = Buffer.from("Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0SECRET-LOCATION", "latin1");
  const header = Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]);
  const photo = Buffer.concat([jpeg.subarray(0, 2), header, exif, jpeg.subarray(2)]);
  await page.goto("/");
  await openPhoto(page, { name: "phone.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.locator("#size")).toHaveText("768 × 1024 px");
  const { bytes } = await save(page, "image/jpeg");
  expect(photo.includes("SECRET-LOCATION")).toBe(true);
  expect(bytes.includes("SECRET-LOCATION")).toBe(false);
  expect(bytes.includes("Exif")).toBe(false);
  expect(await inspect(page, bytes)).toMatchObject({ width: 768, height: 1024 });
});

test("a file that is not a photo gets a clear message", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#picker", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.locator("#landing-status")).toContainText("cannot open that file");
  await expect(page.locator("#editor")).toBeHidden();
  await openPhoto(page);
});

test("dropping and pasting a photo open it", async ({ page }) => {
  for (const kind of ["drop", "paste"]) {
    await page.goto("/");
    await page.evaluate(async (kind) => {
      const data = new DataTransfer();
      data.items.add(new File([await (await fetch("/samples/raccoon.jpg")).blob()], "a.jpg", { type: "image/jpeg" }));
      const event = kind === "drop"
        ? new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true })
        : new ClipboardEvent("paste", { clipboardData: data, bubbles: true });
      document.body.dispatchEvent(event);
    }, kind);
    await expect(page.locator("#size")).toHaveText("1024 × 768 px");
  }
});

test("removing the background keeps the subject", async ({ page }) => {
  await page.goto("/remove-background");
  await openPhoto(page);
  const start = await print(page);
  const nose: [number, number] = [0.606, 0.59];
  const leaves: [number, number] = [0.9, 0.95];
  for (const quality of ["cutout-quick", "cutout-best"]) {
    await page.locator(`[value=${quality}]`).check({ force: true });
    await run(page, "cutout", /Background removed/);
    const cut = await inspect(page, (await save(page)).bytes, [nose, leaves]);
    expect(cut.pixels[0]![3], quality).toBeGreaterThan(240);
    expect(cut.pixels[1]![3], quality).toBeLessThan(10);
  }
  await set(page, "cutout.color", "#0885a1");
  await set(page, "cutout.background", "color");
  const filled = await inspect(page, (await save(page)).bytes, [leaves]);
  expect(filled.pixels[0]).toEqual([8, 133, 161, 255]);
  await page.click("text=Restore background");
  await settled(page);
  expect(await print(page)).toBe(start);
});

test("colorize adds color to a gray photo", async ({ page }) => {
  await page.goto("/colorize-photo");
  await page.click("[data-sample]");
  await run(page, "colorize", /Color added/);
  const { pixels } = await inspect(page, (await save(page)).bytes, [[0.5, 0.3]]);
  const [r, , b] = pixels[0]!;
  expect(r! - b!).toBeGreaterThan(20);
});

test("text is read from a photo", async ({ page }) => {
  await page.goto("/image-to-text");
  await page.click("[data-sample]");
  await run(page, "text", /Text found/);
  await expect(page.locator("#words")).toHaveValue(/Packing list[\s\S]*9:45/);
  await openPhoto(page, file("tests/fixtures/text.png"));
  await page.locator("[name=language][value=deu]").check({ force: true });
  await run(page, "text", /Text found/);
  await expect(page.locator("#words")).toHaveValue(/negative comment/);
});

test("a failed model download says so, and trying again works", async ({ page }) => {
  await page.goto("/remove-background");
  await openPhoto(page);
  await page.locator("[value=cutout-quick]").check({ force: true });
  await page.route("**/models/**", (route) => route.abort());
  await page.click("[data-run=cutout]");
  await expect(page.locator("#status")).toHaveClass(/error/);
  await page.unroute("**/models/**");
  await run(page, "cutout", /Background removed/);
  problems.length = 0; // The blocked request is logged by the browser.
});

test("the editor recovers when its background script fails to load once", async ({ page }) => {
  let blocked = 0;
  await page.route("**/worker-*.js", (route) => (blocked++ ? route.continue() : route.abort()));
  await page.goto("/", { waitUntil: "networkidle" });
  expect(blocked).toBe(1);
  await openPhoto(page);
  problems.length = 0; // The blocked request is logged by the browser.
});

test("@phone the editor works on a phone", async ({ page }) => {
  await page.goto("/");
  await page.click("[data-sample]");
  await expect(page.locator("#editor")).toBeVisible();
  await page.locator("[data-tool=effect]").tap();
  await page.locator("[data-panel=effect] label", { hasText: "Sepia" }).tap();
  await expect(page.locator("#applied li")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect((await save(page)).name).toBe("sample-pixelforge.png");
});
