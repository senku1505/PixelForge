import type { Pixels } from "./types";

const lanczos = (x: number) => {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const t = Math.PI * x;
  return (3 * Math.sin(t) * Math.sin(t / 3)) / (t * t);
};

/** For each output position: the first input position and its weights. */
function weights(from: number, to: number): { start: number; values: number[] }[] {
  const scale = Math.max(1, from / to);
  return Array.from({ length: to }, (_, i) => {
    const center = ((i + 0.5) * from) / to;
    const start = Math.max(0, Math.floor(center - 3 * scale));
    const end = Math.min(from, Math.ceil(center + 3 * scale));
    const values = Array.from({ length: end - start }, (_, k) => lanczos((start + k + 0.5 - center) / scale));
    const total = values.reduce((a, b) => a + b);
    return { start, values: values.map((v) => v / total) };
  });
}

/**
 * Lanczos resize to a small size. The models were built for sharp input, and the
 * browser's own resizing is soft enough to leave holes in a cut-out.
 */
export function resample({ data, width, height }: Pixels, toWidth: number, toHeight: number): Pixels {
  const across = new Float32Array(toWidth * height * 4);
  weights(width, toWidth).forEach(({ start, values }, x) => {
    for (let y = 0; y < height; y++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = 0; k < values.length; k++) sum += values[k]! * data[(y * width + start + k) * 4 + c]!;
        across[(y * toWidth + x) * 4 + c] = sum;
      }
    }
  });
  const out = new Uint8ClampedArray(toWidth * toHeight * 4);
  weights(height, toHeight).forEach(({ start, values }, y) => {
    for (let i = 0; i < toWidth * 4; i++) {
      let sum = 0;
      for (let k = 0; k < values.length; k++) sum += values[k]! * across[(start + k) * toWidth * 4 + i]!;
      out[y * toWidth * 4 + i] = sum;
    }
  });
  return { data: out, width: toWidth, height: toHeight };
}
