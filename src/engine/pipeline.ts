import { colorize, cutout, type Map2D } from "./ai";
import { draw, frame, toCanvas, transform, watermark } from "./draw";
import { adjust, denoise, effect, filter, outline, vignette } from "./filters";
import { fit, PREVIEW_SIDE, rotated, type Plan } from "./sizes";
import { isActive, type Group, type Pixels, type Settings, type Size } from "./types";

export interface Maps {
  colorize?: Map2D | undefined;
  cutout?: Map2D | undefined;
}

export interface Stage {
  /** Changes whenever this stage or anything before it does. */
  key: string;
  run: (input: Pixels) => Pixels;
}

const unitOf = ({ width, height }: Size) => Math.max(1, Math.max(width, height) / PREVIEW_SIDE);

/** The active steps, in the order they are always applied. */
export function stages(settings: Settings, maps: Maps, plan: Plan, preview: boolean): Stage[] {
  const result: Stage[] = [];
  let key = "";
  const actual = (size: Size) => (preview ? fit(size, PREVIEW_SIDE) : size);
  const unit = (size: Size) => (preview ? 1 : unitOf(size));
  const add = (group: Group, extra: unknown, run: Stage["run"]) => {
    if (!isActive(settings, group)) return;
    key += `${group}${JSON.stringify([settings[group], extra])}`;
    result.push({ key, run });
  };
  const { source, transformed, enlarged } = plan;

  if (maps.colorize) {
    const map = maps.colorize;
    add("colorize", 0, (p) => colorize(p, map, settings.colorize.strength));
  }
  if (maps.cutout) {
    const map = maps.cutout;
    add("cutout", 0, (p) => cutout(p, map, settings.cutout));
  }
  add("transform", transformed, (p) => {
    const { angle, corners } = settings.transform;
    return transform(p, settings.transform, source, rotated(source, angle, corners), actual(transformed));
  });
  add("enhance", enlarged, (p) => {
    const { denoise: strength, upscale } = settings.enhance;
    const clean = strength > 0 ? denoise(p, strength, unit(transformed)) : p;
    return upscale > 1 ? draw(toCanvas(clean), actual(enlarged)) : clean;
  });
  add("adjust", 0, (p) => adjust(p, settings.adjust, unit(enlarged)));
  add("effect", 0, (p) => effect(p, settings.effect.name));
  add("filter", 0, (p) => filter(p, settings.filter, unit(enlarged)));
  add("outline", 0, (p) => outline(p, settings.outline, unit(enlarged)));
  add("vignette", 0, (p) => vignette(p, settings.vignette));
  add("watermark", 0, (p) => watermark(p, settings.watermark));
  add("frame", 0, (p) => frame(p, settings.frame));
  return result;
}
