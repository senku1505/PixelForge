import { frameMargin } from "./sizes";
import type { Pixels, Settings, Size } from "./types";

/** Steps that need a canvas: turning, resizing, text and frames. */

export function canvas({ width, height }: Size): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser could not make room for the photo. Try a smaller one.");
  context.imageSmoothingQuality = "high";
  return [surface, context];
}

export function toCanvas(pixels: Pixels): OffscreenCanvas {
  const [surface, context] = canvas(pixels);
  context.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
  return surface;
}

/** A plain object, because spreading an ImageData leaves out its width and height. */
function read(context: OffscreenCanvasRenderingContext2D, { width, height }: Size): Pixels {
  const { data } = context.getImageData(0, 0, width, height);
  return { data: data as Pixels["data"], width, height };
}

export function draw(image: CanvasImageSource, size: Size): Pixels {
  const [, context] = canvas(size);
  context.drawImage(image, 0, 0, size.width, size.height);
  return read(context, size);
}

/** `turned` is the full-size result before resizing, `target` the size to draw it at. */
export function transform(
  source: Pixels,
  { angle, flip }: Settings["transform"],
  logical: Size,
  turned: Size,
  target: Size,
): Pixels {
  const [, context] = canvas(target);
  context.scale(target.width / turned.width, target.height / turned.height);
  context.translate(turned.width / 2, turned.height / 2);
  context.rotate((angle * Math.PI) / 180);
  if (flip) context.scale(-1, 1);
  context.drawImage(toCanvas(source), -logical.width / 2, -logical.height / 2, logical.width, logical.height);
  return read(context, target);
}

export function watermark(source: Pixels, s: Settings["watermark"]): Pixels {
  const surface = toCanvas(source);
  const context = surface.getContext("2d")!;
  const { width, height } = source;
  const margin = Math.min(width, height) * 0.03;
  const text = s.text.trim();
  const font = (size: number) => `600 ${size}px system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  let size = Math.max(4, (width * s.size) / 100);
  context.font = font(size);
  const widest = context.measureText(text).width;
  if (widest > width - margin * 2) {
    size *= (width - margin * 2) / widest;
    context.font = font(size);
  }
  const box = context.measureText(text);
  const [vertical, horizontal] = s.position === "center" ? ["center", "center"] : s.position.split("-");
  const x =
    horizontal === "left" ? margin : horizontal === "right" ? width - margin - box.width : (width - box.width) / 2;
  const ascent = box.actualBoundingBoxAscent;
  const descent = box.actualBoundingBoxDescent;
  const y =
    vertical === "top"
      ? margin + ascent
      : vertical === "bottom"
        ? height - margin - descent
        : (height + ascent - descent) / 2;
  context.globalAlpha = s.opacity / 100;
  context.fillStyle = s.color;
  context.fillText(text, x, y);
  return read(context, source);
}

export function frame(source: Pixels, { width: percent, color, style }: Settings["frame"]): Pixels {
  const margin = frameMargin(source, percent);
  const size = { width: source.width + margin * 2, height: source.height + margin * 2 };
  const [, context] = canvas(size);
  context.fillStyle = color;
  context.fillRect(0, 0, size.width, size.height);
  if (style === "double") {
    const line = Math.max(1, Math.round(margin / 6));
    const gap = Math.round(margin / 2);
    context.strokeStyle = contrast(color);
    context.lineWidth = line;
    context.strokeRect(gap, gap, size.width - gap * 2, size.height - gap * 2);
  }
  if (style === "shadow") {
    context.shadowColor = "rgb(0 0 0 / 55%)";
    context.shadowBlur = margin * 0.7;
    context.shadowOffsetY = margin * 0.2;
  }
  context.drawImage(toCanvas(source), margin, margin);
  return read(context, size);
}

function contrast(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const light = 0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return light > 127 ? "#000000" : "#ffffff";
}
