import type { Pixels } from "./types";

/**
 * Run a filter that only looks at nearby pixels on a few hundred rows at a time.
 * The working buffers stay small, so a 50 megapixel photo does not need gigabytes.
 */
export function inStrips(
  source: Pixels,
  reach: number,
  filter: (strip: Pixels) => Uint8ClampedArray,
): Pixels {
  const { width, height } = source;
  const stride = width * 4;
  const rows = Math.max(256, reach * 2, Math.floor(4_000_000 / width));
  const data = new Uint8ClampedArray(source.data.length);
  for (let top = 0; top < height; top += rows) {
    const bottom = Math.min(height, top + rows);
    const from = Math.max(0, top - reach);
    const to = Math.min(height, bottom + reach);
    const strip = { data: source.data.subarray(from * stride, to * stride), width, height: to - from };
    const result = filter(strip);
    data.set(result.subarray((top - from) * stride, (bottom - from) * stride), top * stride);
  }
  return { data, width, height };
}

/** Mean over a (2r+1) square, clipped at the borders, for one plane. */
export function boxMean(plane: Float32Array, width: number, height: number, r: number): Float32Array {
  const across = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = 0; x < Math.min(r, width); x++) sum += plane[row + x]!;
    for (let x = 0; x < width; x++) {
      if (x + r < width) sum += plane[row + x + r]!;
      if (x - r > 0) sum -= plane[row + x - r - 1]!;
      across[row + x] = sum / (Math.min(width - 1, x + r) - Math.max(0, x - r) + 1);
    }
  }
  const out = new Float32Array(plane.length);
  const sums = new Float64Array(width);
  for (let y = 0; y < Math.min(r, height); y++) {
    for (let x = 0; x < width; x++) sums[x]! += across[y * width + x]!;
  }
  for (let y = 0; y < height; y++) {
    const add = y + r < height ? (y + r) * width : -1;
    const drop = y - r > 0 ? (y - r - 1) * width : -1;
    const count = Math.min(height - 1, y + r) - Math.max(0, y - r) + 1;
    for (let x = 0; x < width; x++) {
      if (add >= 0) sums[x]! += across[add + x]!;
      if (drop >= 0) sums[x]! -= across[drop + x]!;
      out[y * width + x] = sums[x]! / count;
    }
  }
  return out;
}

function kernelBlur(plane: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma ** 2)));
  const total = kernel.reduce((a, b) => a + b);
  const across = new Float32Array(plane.length);
  const out = new Float32Array(plane.length);
  for (let k = -r; k <= r; k++) {
    const weight = kernel[k + r]! / total;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        across[row + x]! += weight * plane[row + Math.min(width - 1, Math.max(0, x + k))]!;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let k = -r; k <= r; k++) {
      const weight = kernel[k + r]! / total;
      const from = Math.min(height - 1, Math.max(0, y + k)) * width;
      for (let x = 0; x < width; x++) out[y * width + x]! += weight * across[from + x]!;
    }
  }
  return out;
}

/** Gaussian blur of one plane. Large blurs use three box blurs, which cost the same at any size. */
export function blurPlane(plane: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma < 2) return kernelBlur(plane, width, height, sigma);
  const r = boxRadius(sigma);
  let result = plane;
  for (let i = 0; i < 3; i++) result = boxMean(result, width, height, r);
  return result;
}

const boxRadius = (sigma: number) => Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
export const blurReach = (sigma: number) => (sigma < 2 ? Math.ceil(sigma * 3) : boxRadius(sigma) * 3);

/** Blur the colors. See-through pixels are left out, so a removed background cannot bleed back in. */
export function blur(source: Pixels, sigma: number): Pixels {
  return inStrips(source, blurReach(sigma), ({ data, width, height }) => {
    const size = width * height;
    const out = new Uint8ClampedArray(data);
    let weights: Float32Array | undefined;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! < 255) {
        const alpha = new Float32Array(size);
        for (let p = 0; p < size; p++) alpha[p] = data[p * 4 + 3]! / 255;
        weights = alpha;
        break;
      }
    }
    const total = weights && blurPlane(weights, width, height, sigma);
    const plane = new Float32Array(size);
    for (let c = 0; c < 3; c++) {
      for (let p = 0; p < size; p++) plane[p] = data[p * 4 + c]! * (weights ? weights[p]! : 1);
      const blurred = blurPlane(plane, width, height, sigma);
      for (let p = 0; p < size; p++) {
        if (!total) out[p * 4 + c] = blurred[p]!;
        else if (total[p]! > 0.001) out[p * 4 + c] = blurred[p]! / total[p]!;
      }
    }
    return out;
  });
}

/** Smooth flat areas and keep edges, with a guided filter (He, Sun and Tang, 2010). */
export function smooth(source: Pixels, radius: number, light: number, color: number): Pixels {
  return inStrips(source, radius * 2, ({ data, width, height }) => {
    const size = width * height;
    const planes = [0, 1, 2].map(() => new Float32Array(size));
    const [y, cb, cr] = planes as [Float32Array, Float32Array, Float32Array];
    for (let p = 0; p < size; p++) {
      const r = data[p * 4]!;
      const g = data[p * 4 + 1]!;
      const b = data[p * 4 + 2]!;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      y[p] = l;
      cb[p] = b - l;
      cr[p] = r - l;
    }
    planes.forEach((plane, i) => {
      const limit = (i === 0 ? light : color) ** 2;
      const mean = boxMean(plane, width, height, radius);
      const a = boxMean(plane.map((v) => v * v), width, height, radius);
      const b = mean;
      for (let p = 0; p < size; p++) {
        const variance = Math.max(0, a[p]! - mean[p]! ** 2);
        a[p] = variance / (variance + limit);
        b[p] = mean[p]! * (1 - a[p]!);
      }
      const slope = boxMean(a, width, height, radius);
      const base = boxMean(b, width, height, radius);
      for (let p = 0; p < size; p++) plane[p] = slope[p]! * plane[p]! + base[p]!;
    });
    const out = new Uint8ClampedArray(data);
    for (let p = 0; p < size; p++) {
      const l = y[p]!;
      const r = cr[p]! + l;
      const b = cb[p]! + l;
      out[p * 4] = r;
      out[p * 4 + 1] = (l - 0.299 * r - 0.114 * b) / 0.587;
      out[p * 4 + 2] = b;
    }
    return out;
  });
}
