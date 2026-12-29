import { isActive, type Settings, type Size } from "./types";

/** Longest side of the live preview. Filter strengths are defined at this size. */
export const PREVIEW_SIDE = 1600;
const MAX_SIDE = 16000;

const whole = (width: number, height: number): Size => ({
  width: Math.max(1, Math.round(width)),
  height: Math.max(1, Math.round(height)),
});

/** Shrink a size, never enlarge it, until its longest side is `side`. */
export function fit({ width, height }: Size, side: number): Size {
  const scale = Math.min(1, side / Math.max(width, height));
  return whole(width * scale, height * scale);
}

/** The size after rotating, before any resize. */
export function rotated({ width, height }: Size, angle: number, corners: "crop" | "keep"): Size {
  const radians = (angle * Math.PI) / 180;
  // Rounding keeps quarter turns exact.
  const sin = Math.abs(Number(Math.sin(radians).toFixed(9)));
  const cos = Math.abs(Number(Math.cos(radians).toFixed(9)));
  if (corners === "keep" || sin === 0 || cos === 0) {
    return whole(width * cos + height * sin, width * sin + height * cos);
  }
  // The largest rectangle with no empty corners.
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  let w: number;
  let h: number;
  if (short <= 2 * sin * cos * long || Math.abs(sin - cos) < 1e-9) {
    const half = short / 2;
    [w, h] = width >= height ? [half / sin, half / cos] : [half / cos, half / sin];
  } else {
    const cos2 = cos * cos - sin * sin;
    [w, h] = [(width * cos - height * sin) / cos2, (height * cos - width * sin) / cos2];
  }
  return { width: Math.max(1, Math.floor(w)), height: Math.max(1, Math.floor(h)) };
}

export function frameMargin({ width, height }: Size, percent: number): number {
  return Math.max(1, Math.round((Math.min(width, height) * percent) / 100));
}

export interface Plan {
  source: Size;
  transformed: Size;
  enlarged: Size;
  final: Size;
  /** Below 1 when the result had to be made smaller to fit in the browser's memory. */
  scale: number;
}

function planAt(original: Size, settings: Settings, scale: number): Plan {
  const source = whole(original.width * scale, original.height * scale);
  const { angle, corners, width, height } = settings.transform;
  let transformed = rotated(source, angle, corners);
  if (width > 0 || height > 0) {
    const ratio = transformed.width / transformed.height;
    const w = width > 0 ? width * scale : height * scale * ratio;
    transformed = whole(w, height > 0 ? height * scale : w / ratio);
  }
  const by = settings.enhance.upscale;
  const enlarged = whole(transformed.width * by, transformed.height * by);
  let final = enlarged;
  if (isActive(settings, "frame")) {
    const margin = frameMargin(enlarged, settings.frame.width) * 2;
    final = { width: enlarged.width + margin, height: enlarged.height + margin };
  }
  return { source, transformed, enlarged, final, scale };
}

/** Work out the size at every stage, scaling everything down if any stage is too big. */
export function plan(original: Size, settings: Settings, maxPixels: number): Plan {
  let scale = 1;
  for (let tries = 0; ; tries++) {
    const result = planAt(original, settings, scale);
    let excess = 1;
    for (const { width, height } of [result.source, result.transformed, result.final]) {
      excess = Math.max(excess, Math.sqrt((width * height) / maxPixels), Math.max(width, height) / MAX_SIDE);
    }
    if (excess <= 1 || tries === 8) return result;
    scale = (scale / excess) * 0.999;
  }
}
