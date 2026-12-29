import { rgb } from "./filters";
import type { Pixels, Settings } from "./types";

/** What a model found out about the photo. Small, and stretched over the photo at any size. */
export interface Map2D {
  data: Float32Array;
  width: number;
  height: number;
  channels: 1 | 2;
}

/** Read a map at every pixel with bilinear interpolation. */
function spread(map: Map2D, width: number, height: number, channel: number, use: (value: number, p: number) => void) {
  const from = channel * map.width * map.height;
  const xs = new Int32Array(width);
  const fx = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const at = Math.max(0, Math.min(map.width - 1, ((x + 0.5) * map.width) / width - 0.5));
    xs[x] = Math.min(map.width - 2, Math.floor(at));
    fx[x] = at - xs[x]!;
  }
  for (let y = 0; y < height; y++) {
    const at = Math.max(0, Math.min(map.height - 1, ((y + 0.5) * map.height) / height - 0.5));
    const row = Math.min(map.height - 2, Math.floor(at));
    const fy = at - row;
    const a = from + row * map.width;
    const b = a + map.width;
    for (let x = 0; x < width; x++) {
      const i = xs[x]!;
      const t = fx[x]!;
      const top = map.data[a + i]! * (1 - t) + map.data[a + i + 1]! * t;
      const bottom = map.data[b + i]! * (1 - t) + map.data[b + i + 1]! * t;
      use(top * (1 - fy) + bottom * fy, y * width + x);
    }
  }
}

export function cutout(source: Pixels, mask: Map2D, { background, color }: Settings["cutout"]): Pixels {
  const data = new Uint8ClampedArray(source.data);
  const fill = rgb(color);
  spread(mask, source.width, source.height, 0, (value, p) => {
    const i = p * 4;
    if (background === "transparent") {
      data[i + 3] = data[i + 3]! * value;
      return;
    }
    const alpha = (data[i + 3]! / 255) * value;
    for (let c = 0; c < 3; c++) data[i + c] = data[i + c]! * alpha + fill[c]! * (1 - alpha);
    data[i + 3] = 255;
  });
  return { ...source, data };
}

// Conversion between sRGB and CIELAB with a D65 white point.
const EPSILON = 0.008856;
const toLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const toSrgb = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
  const v = i / 4096;
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
});
const cube = (f: number) => (f ** 3 > EPSILON ? f ** 3 : (f - 16 / 116) / 7.787);
const encode = (v: number) => toSrgb[Math.round(Math.max(0, Math.min(1, v)) * 4096)]!;

/** Lightness from 0 to 100 of the black and white version of a pixel. */
export function lightness(data: Uint8ClampedArray, i: number): number {
  const y = toLinear[Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!)]!;
  return y > EPSILON ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

export function colorize(source: Pixels, ab: Map2D, strength: number): Pixels {
  const { width, height } = source;
  const data = new Uint8ClampedArray(source.data);
  const a = new Float32Array(width * height);
  spread(ab, width, height, 0, (value, p) => (a[p] = value));
  spread(ab, width, height, 1, (value, p) => {
    const i = p * 4;
    const fy = (lightness(source.data, i) + 16) / 116;
    const x = 0.950456 * cube(fy + (a[p]! * strength) / 50_000);
    const y = cube(fy);
    const z = 1.088754 * cube(fy - (value * strength) / 20_000);
    data[i] = encode(3.240479 * x - 1.53715 * y - 0.498535 * z);
    data[i + 1] = encode(-0.969256 * x + 1.875991 * y + 0.041556 * z);
    data[i + 2] = encode(0.055648 * x - 0.204043 * y + 1.057311 * z);
  });
  return { ...source, data };
}
