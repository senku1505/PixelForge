import { describe, expect, test } from "vitest";
import { colorize, cutout, type Map2D } from "../../src/engine/ai";
import { blur, inStrips, smooth } from "../../src/engine/blur";
import { adjust, denoise, effect, filter, outline, rgb, vignette } from "../../src/engine/filters";
import { resample } from "../../src/engine/resample";
import { fit, plan, rotated } from "../../src/engine/sizes";
import { defaults, type Pixels, type Settings } from "../../src/engine/types";

function image(width: number, height: number, color: (x: number, y: number) => number[]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(color(x, y), (y * width + x) * 4);
  return { data, width, height };
}
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const flat = image(40, 30, () => [120, 60, 200, 255]);
const noisy = image(80, 60, (x, y) => [(x * 37 + y * 91) % 256, (x * 13 + y * 57) % 256, (x * y) % 256, 255]);
const halves = image(60, 40, (x) => (x < 30 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
const largest = (a: Pixels, b: Pixels) => a.data.reduce((max, v, i) => Math.max(max, Math.abs(v - b.data[i]!)), 0);
const change = (group: Partial<Settings>): Settings => ({ ...defaults, ...group });

describe("sizes", () => {
  test("quarter turns swap the sides exactly", () => {
    for (const corners of ["crop", "keep"] as const) {
      expect(rotated({ width: 4000, height: 3000 }, 90, corners)).toEqual({ width: 3000, height: 4000 });
      expect(rotated({ width: 4001, height: 3001 }, 180, corners)).toEqual({ width: 4001, height: 3001 });
    }
  });
  test("trimmed corners fit inside the turned photo at every angle", () => {
    for (const [w, h] of [[400, 300], [300, 400], [900, 100], [100, 900], [300, 300]] as const) {
      for (let angle = -180; angle <= 180; angle++) {
        const r = rotated({ width: w, height: h }, angle, "crop");
        const t = (angle * Math.PI) / 180;
        for (const s of [1, -1]) {
          const x = Math.abs((r.width / 2) * Math.cos(t) + s * (r.height / 2) * Math.sin(t));
          const y = Math.abs(-(r.width / 2) * Math.sin(t) + s * (r.height / 2) * Math.cos(t));
          expect(x).toBeLessThanOrEqual(w / 2 + 0.01);
          expect(y).toBeLessThanOrEqual(h / 2 + 0.01);
        }
      }
    }
  });
  test("one side keeps the proportions, two are exact", () => {
    const size = { width: 1000, height: 500 };
    const resize = (width: number, height: number) =>
      plan(size, change({ transform: { ...defaults.transform, width, height } }), 5e7).final;
    expect(resize(200, 0)).toEqual({ width: 200, height: 100 });
    expect(resize(0, 200)).toEqual({ width: 400, height: 200 });
    expect(resize(30, 70)).toEqual({ width: 30, height: 70 });
  });
  test("results never pass the limit", () => {
    const settings = change({
      enhance: { denoise: 0, upscale: 4 },
      transform: { ...defaults.transform, angle: 45, corners: "keep" },
      frame: { ...defaults.frame, width: 20 },
    });
    for (const size of [{ width: 8000, height: 6000 }, { width: 15000, height: 100 }]) {
      const { final, scale } = plan(size, settings, 16_700_000);
      expect(final.width * final.height).toBeLessThanOrEqual(16_700_000);
      expect(scale).toBeLessThan(1);
    }
  });
  test("a 12 megapixel iPhone photo is left at full size", () => {
    expect(plan({ width: 4032, height: 3024 }, defaults, 16_700_000)).toMatchObject({ scale: 1, final: { width: 4032, height: 3024 } });
  });
  test("fit never enlarges", () => expect(fit({ width: 10, height: 5 }, 1600)).toEqual({ width: 10, height: 5 }));
});

describe("filters", () => {
  test("strips give the same result as one pass", () => {
    const tall = image(3000, 3000, (x, y) => [(x * 7 + y * 3) % 256, (x ^ y) % 256, (y * 5) % 256, 255]);
    let strips = 0;
    const copy = inStrips(tall, 5, ({ data }) => (strips++, data));
    expect(strips).toBeGreaterThan(1);
    expect(largest(copy, tall)).toBe(0);
    // Rows either side of a strip border must match a blur of just that neighbourhood.
    const edge = Math.floor(4_000_000 / 3000);
    const near = { data: tall.data.slice((edge - 60) * 12000, (edge + 60) * 12000), width: 3000, height: 120 };
    const whole = blur(tall, 4);
    const local = blur(near, 4);
    for (const y of [-2, -1, 0, 1]) {
      for (let x = 0; x < 3000; x += 97) {
        at(whole, x, edge + y).forEach((v, c) => expect(Math.abs(v - at(local, x, 60 + y)[c]!)).toBeLessThanOrEqual(1));
      }
    }
  });
  test("a flat color stays the same through every smoothing filter", () => {
    for (const sigma of [0.6, 1.5, 3, 20]) expect(largest(blur(flat, sigma), flat)).toBeLessThanOrEqual(1);
    expect(largest(smooth(flat, 4, 10, 10), flat)).toBeLessThanOrEqual(1);
    for (const name of ["blur", "smooth", "sharpen", "edges"] as const) {
      expect(largest(filter(flat, { name, strength: 10 }, 2), flat)).toBeLessThanOrEqual(4);
    }
  });
  test("denoise flattens noise and keeps edges", () => {
    const grain = image(60, 40, (x, y) => {
      const v = (x < 30 ? 60 : 200) + ((x * 7919 + y * 104729) % 21) - 10;
      return [v, v, v, 255];
    });
    const clean = denoise(grain, 12, 1);
    const spread = (p: Pixels) => {
      const values = Array.from({ length: 400 }, (_, i) => at(p, 5 + (i % 20), 10 + ((i / 20) | 0))[0]!);
      const mean = values.reduce((a, b) => a + b) / 400;
      return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / 400);
    };
    expect(spread(clean)).toBeLessThan(spread(grain) * 0.6);
    expect(at(clean, 32, 20)[0]! - at(clean, 27, 20)[0]!).toBeGreaterThan(110);
  });
  test("a removed background does not bleed back in when blurred", () => {
    const cut = image(40, 20, (x) => (x < 20 ? [0, 255, 0, 0] : [200, 0, 0, 255]));
    expect(at(blur(cut, 4), 21, 10)).toEqual([200, 0, 0, 255]);
  });
  test("adjust: zero changes nothing, and each slider goes the right way", () => {
    expect(largest(adjust(noisy, defaults.adjust, 1), noisy)).toBe(0);
    const only = (key: keyof Settings["adjust"], value: number) => adjust(halves, { ...defaults.adjust, [key]: value }, 1);
    expect(at(only("brightness", -50), 50, 5)[0]).toBe(128);
    expect(at(only("contrast", -100), 50, 5)[0]).toBe(at(only("contrast", -100), 5, 5)[0]);
    const [r, g, b] = at(adjust(flat, { ...defaults.adjust, saturation: -100 }, 1), 3, 3);
    expect(r === g && g === b).toBe(true);
    expect(at(only("sharpness", -100), 29, 20)[0]).toBeGreaterThan(20);
  });
  test("effects", () => {
    const one = (name: Settings["effect"]["name"]) => at(effect(flat, name), 1, 1);
    expect(one("negative")).toEqual([135, 195, 55, 255]);
    expect(one("grayscale")).toEqual([94, 94, 94, 255]);
    expect(one("threshold")).toEqual([0, 0, 0, 255]);
    expect(one("sepia")[0]).toBeGreaterThan(one("sepia")[2]!);
  });
  test("line drawing finds the one edge and nothing else", () => {
    const lines = outline(halves, { style: "light", detail: 50 }, 1);
    const dark = Array.from({ length: 60 }, (_, x) => x).filter((x) => at(lines, x, 20)[0] === 0);
    expect(dark.length).toBe(1);
    expect(Math.abs(dark[0]! - 29.5)).toBeLessThan(2);
    expect(outline(flat, { style: "dark", detail: 100 }, 1).data.filter((_, i) => i % 4 === 0).every((v) => v === 0)).toBe(true);
  });
  test("vignette tints corners more than the middle", () => {
    const result = vignette(halves, { intensity: 100, color: "#ff0000" });
    expect(at(result, 59, 0)[1]).toBeLessThan(80);
    expect(at(result, 31, 20)[1]).toBeGreaterThan(245);
  });
  test("filters do not write to their input", () => {
    const copy = new Uint8ClampedArray(noisy.data);
    for (const name of ["blur", "smooth", "sharpen", "edges", "emboss", "contour"] as const) filter(noisy, { name, strength: 5 }, 2);
    denoise(noisy, 10, 1);
    outline(noisy, { style: "light", detail: 50 }, 2);
    vignette(noisy, { intensity: 50, color: "#000000" });
    expect(noisy.data).toEqual(copy);
  });
  test("hex colors", () => expect(rgb("#0885a1")).toEqual([8, 133, 161]));
});

describe("model results", () => {
  const map = (channels: 1 | 2, ...values: number[]): Map2D => ({
    data: Float32Array.from({ length: 4 * channels }, (_, i) => values[(i / 4) | 0]!),
    width: 2,
    height: 2,
    channels,
  });
  test("cut out to transparent or to a color", () => {
    expect(at(cutout(flat, map(1, 0), { on: true, background: "transparent", color: "#ffffff" }), 5, 5)[3]).toBe(0);
    expect(at(cutout(flat, map(1, 0), { on: true, background: "color", color: "#0885a1" }), 5, 5)).toEqual([8, 133, 161, 255]);
    expect(at(cutout(flat, map(1, 1), { on: true, background: "color", color: "#0885a1" }), 5, 5)).toEqual([120, 60, 200, 255]);
  });
  test("colorize keeps grays gray without color, and warms with positive a and b", () => {
    const ramp = image(256, 2, (x) => [x, x, x, 255]);
    expect(largest(colorize(ramp, map(2, 0, 0), 100), ramp)).toBeLessThanOrEqual(2);
    const [r, , b] = at(colorize(ramp, map(2, 20, 30), 100), 128, 0);
    expect(r).toBeGreaterThan(b! + 40);
  });
  test("resample keeps flat colors and averages detail", () => {
    expect(at(resample(flat, 7, 9), 3, 4)).toEqual([120, 60, 200, 255]);
    const checks = image(64, 64, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    expect(Math.abs(at(resample(checks, 8, 8), 4, 4)[0]! - 127)).toBeLessThan(6);
  });
});
