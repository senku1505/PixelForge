import { expect, test } from "@playwright/test";
import { tools } from "../../src/tools";
import { openPhoto, run, save, set } from "./helpers";

const pages = ["/", "/privacy", ...tools.map(({ slug }) => `/${slug}`)];

test("nothing is uploaded and no other site is contacted, whatever you do", async ({ page, baseURL, context }) => {
  const sent: string[] = [];
  context.on("request", (request) => {
    if (/^(blob|data):/.test(request.url())) return;
    if (request.method() !== "GET" || request.postData() !== null || !request.url().startsWith(baseURL!)) {
      sent.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.goto("/remove-background");
  await openPhoto(page);
  await page.locator("[value=cutout-quick]").check({ force: true });
  await run(page, "cutout", /Background removed/);
  await run(page, "colorize", /Color added/);
  await run(page, "text", /found/);
  await save(page);
  expect(sent).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test("the content policy stops the page from contacting another site", async ({ page }) => {
  await page.goto("/");
  const blocked = await page.evaluate(() =>
    fetch("https://example.com/", { method: "POST", body: "photo" }).then(() => false, () => true),
  );
  expect(blocked).toBe(true);
});

test("editing and downloading work offline", async ({ page, context }) => {
  await page.goto("/");
  await openPhoto(page);
  await context.setOffline(true);
  for (const [name, value] of [["adjust.contrast", "30"], ["filter.name", "sharpen"], ["frame.width", "5"], ["watermark.text", "Me"]] as const) {
    await set(page, name, value);
  }
  await expect(page.locator("#applied li")).toHaveCount(4);
  expect((await save(page, "image/jpeg")).bytes.length).toBeGreaterThan(50_000);
});

test("every page has its own title, description, heading, canonical link and valid data", async ({ page }) => {
  const seen = new Set<string>();
  for (const path of pages) {
    const errors: string[] = [];
    page.removeAllListeners("console");
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.goto(path, { waitUntil: "networkidle" });
    const title = await page.title();
    const description = (await page.locator("meta[name=description]").getAttribute("content"))!;
    expect(title.length, title).toBeLessThanOrEqual(70);
    expect(description.length, description).toBeGreaterThan(70);
    expect(description.length, description).toBeLessThanOrEqual(160);
    await expect(page.locator("h1")).toHaveCount(1);
    for (const text of [`title: ${title}`, description, `heading: ${await page.locator("h1").innerText()}`]) {
      expect(seen.has(text), text).toBe(false);
      seen.add(text);
    }
    const canonical = new URL((await page.locator("link[rel=canonical]").getAttribute("href"))!);
    expect(canonical.pathname).toBe(path);
    for (const block of await page.locator("script[type='application/ld+json']").allTextContents()) JSON.parse(block);
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src));
    expect(broken).toEqual([]);
    expect(errors, path).toEqual([]);
  }
});

test("links, sitemap and robots file all lead somewhere", async ({ page, request }) => {
  const links = new Set<string>(["/licenses.txt", "/og.png", "/robots.txt"]);
  for (const path of ["/", "/privacy", "/vignette"]) {
    await page.goto(path);
    for (const href of await page.locator("a").evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).pathname + "|" + (a as HTMLAnchorElement).host))) {
      if (href.endsWith("|localhost:4173")) links.add(href.split("|")[0]!);
    }
  }
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const listed = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => new URL(url!).pathname);
  expect(listed.sort()).toEqual([...pages].sort());
  for (const path of new Set([...links, ...listed])) expect((await request.get(path)).status(), path).toBe(200);
  expect((await request.get("/nothing-here")).status()).toBe(404);
});

test("@phone no page scrolls sideways", async ({ page }) => {
  for (const path of pages) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test("the example in the hero follows the slider and the buttons", async ({ page }) => {
  await page.goto("/");
  const slider = page.getByLabel("Show more of the original photo");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(page.locator(".demo .compare")).toHaveAttribute("style", /--at: ?100%/);
  await page.click(".demo button:has-text('Color effects')");
  await expect(page.locator(".demo .after")).toHaveAttribute("src", /photo-effects/);
});
