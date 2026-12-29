import { blur, inStrips, smooth } from "./blur";
import type { Pixels, Settings } from "./types";

// `unit` is how many of this image's pixels cover one pixel of the preview. Every
// neighbourhood grows with it, so the downloaded photo matches what was on screen.

export function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

function eachPixel(source: Pixels, change: (d: Uint8ClampedArray, i: number, x: number, y: number) => void): Pixels {
  const data = new Uint8ClampedArray(source.data);
  let i = 0;
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++, i += 4) change(data, i, x, y);
  return { ...source, data };
}

/** Push an image away from its blurred copy (amount above 0) or towards it (below 0). */
function unsharp(source: Pixels, sigma: number, amount: number): Pixels {
  const soft = blur(source, sigma).data;
  return eachPixel(source, (d, i) => {
    for (let c = i; c < i + 3; c++) d[c] = d[c]! + amount * (d[c]! - soft[c]!);
  });
}

export function adjust(source: Pixels, s: Settings["adjust"], unit: number): Pixels {
  const light = 1 + s.brightness / 100;
  const contrast = 1 + s.contrast / 100;
  const saturation = 1 + s.saturation / 100;
  let result = source;
  if (light !== 1 || contrast !== 1 || saturation !== 1) {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < source.data.length; i += 4) {
      const alpha = source.data[i + 3]!;
      sum += alpha * Math.min(255, luma(source.data, i) * light);
      count += alpha;
    }
    const middle = count ? sum / count : 128;
    result = eachPixel(source, (d, i) => {
      const r = middle + (Math.min(255, d[i]! * light) - middle) * contrast;
      const g = middle + (Math.min(255, d[i + 1]! * light) - middle) * contrast;
      const b = middle + (Math.min(255, d[i + 2]! * light) - middle) * contrast;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = l + (r - l) * saturation;
      d[i + 1] = l + (g - l) * saturation;
      d[i + 2] = l + (b - l) * saturation;
    });
  }
  if (s.sharpness !== 0) {
    const amount = s.sharpness > 0 ? (s.sharpness / 100) * 1.5 : s.sharpness / 100;
    result = unsharp(result, 1.2 * unit, amount);
  }
  return result;
}

export function effect(source: Pixels, name: Settings["effect"]["name"]): Pixels {
  return eachPixel(source, (d, i) => {
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (name === "sepia") {
      d[i] = 0.393 * r + 0.769 * g + 0.189 * b;
      d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
      d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
    } else if (name === "negative") {
      d[i] = 255 - r;
      d[i + 1] = 255 - g;
      d[i + 2] = 255 - b;
    } else if (name !== "none") {
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      d[i] = d[i + 1] = d[i + 2] = name === "threshold" ? (l > 127 ? 255 : 0) : l;
    }
  });
}

/** Apply a 3 by 3 kernel, spread out by `unit` on large images. */
function convolve(source: Pixels, kernel: readonly number[], unit: number): Pixels {
  const step = Math.max(1, Math.round(unit));
  const input = step > 1 ? blur(source, unit / 2) : source;
  return inStrips(input, step, ({ data, width, height }) => {
    const out = new Uint8ClampedArray(data);
    for (let y = 0; y < height; y++) {
      const rows = [Math.max(0, y - step), y, Math.min(height - 1, y + step)];
      for (let x = 0; x < width; x++) {
        const columns = [Math.max(0, x - step), x, Math.min(width - 1, x + step)];
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let k = 0; k < 9; k++) {
            const weight = kernel[k]!;
            if (weight) sum += weight * data[(rows[(k / 3) | 0]! * width + columns[k % 3]!) * 4 + c]!;
          }
          out[(y * width + x) * 4 + c] = sum;
        }
      }
    }
    return out;
  });
}

export function filter(source: Pixels, { name, strength }: Settings["filter"], unit: number): Pixels {
  switch (name) {
    case "none":
      return source;
    case "blur":
      return blur(source, strength * 1.2 * unit);
    case "smooth":
      return smooth(source, Math.round(4 * unit), 6 + strength * 3, 6 + strength * 4);
    case "sharpen":
      return unsharp(source, unit, strength * 0.25);
    case "edges":
      return unsharp(source, 3 * unit, strength * 0.2);
    case "emboss":
      return convolve(source, [-2, -1, 0, -1, 1, 1, 0, 1, 2], unit);
    case "contour":
      return convolve(source, [-1, -1, -1, -1, 8, -1, -1, -1, -1], unit);
  }
}

export function denoise(source: Pixels, strength: number, unit: number): Pixels {
  return smooth(source, Math.round(3 * unit), strength * 1.1, strength * 3);
}

export function vignette(source: Pixels, { intensity, color }: Settings["vignette"]): Pixels {
  const tint = rgb(color);
  const { width, height } = source;
  const fall = (length: number) =>
    Float32Array.from({ length }, (_, i) => Math.exp(-4 * ((i + 0.5) / length - 0.5) ** 2));
  const across = fall(width);
  const down = fall(height);
  return eachPixel(source, (d, i, x, y) => {
    const tinted = (intensity / 100) * (1 - across[x]! * down[y]!);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c]! + (tint[c]! - d[i + c]!) * tinted;
  });
}

/** Line drawing with the Canny method: blur, gradient, thin, then follow strong edges. */
export function outline(source: Pixels, { style, detail }: Settings["outline"], unit: number): Pixels {
  const { width, height } = source;
  const step = Math.max(1, Math.round(unit));
  const input = blur(source, unit).data;
  const size = width * height;
  const gray = new Uint8Array(size);
  for (let p = 0; p < size; p++) {
    // See-through pixels count as white, so a cut-out subject gets an outline.
    const alpha = input[p * 4 + 3]! / 255;
    gray[p] = luma(input, p * 4) * alpha + 255 * (1 - alpha);
  }
  const strength = new Uint16Array(size);
  const direction = new Uint8Array(size);
  for (let y = step; y < height - step; y++) {
    for (let x = step; x < width - step; x++) {
      const p = y * width + x;
      const up = p - step * width;
      const down = p + step * width;
      const gx = gray[up + step]! + 2 * gray[p + step]! + gray[down + step]! - gray[up - step]! - 2 * gray[p - step]! - gray[down - step]!;
      const gy = gray[down - step]! + 2 * gray[down]! + gray[down + step]! - gray[up - step]! - 2 * gray[up]! - gray[up + step]!;
      strength[p] = Math.abs(gx) + Math.abs(gy);
      const slope = Math.abs(gy) / (Math.abs(gx) + 0.001);
      direction[p] = slope < 0.4142 ? 0 : slope > 2.4142 ? 1 : gx > 0 === gy > 0 ? 2 : 3;
    }
  }
  const high = 260 - detail * 2.3;
  const low = high * 0.4;
  const offsets = [1, width, width + 1, width - 1];
  const edge = new Uint8Array(size);
  const queue: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const s = strength[p]!;
      const o = offsets[direction[p]!]!;
      if (s <= low || s <= strength[p - o]! || s < strength[p + o]!) continue;
      edge[p] = s > high ? 2 : 1;
      if (s > high) queue.push(p);
    }
  }
  while (queue.length) {
    const p = queue.pop()!;
    for (const o of [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]) {
      if (edge[p + o] === 1) {
        edge[p + o] = 2;
        queue.push(p + o);
      }
    }
  }
  const [paper, ink] = style === "dark" ? [0, 255] : [255, 0];
  const data = new Uint8ClampedArray(size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = paper;
    data[i + 3] = 255;
  }
  // Lines are one preview pixel wide, so draw them `step` pixels wide here.
  const back = (step - 1) >> 1;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (edge[y * width + x] !== 2) continue;
      for (let dy = -back; dy < step - back; dy++) {
        for (let dx = -back; dx < step - back; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const i = (py * width + px) * 4;
          data[i] = data[i + 1] = data[i + 2] = ink;
        }
      }
    }
  }
  return { data, width, height };
}

