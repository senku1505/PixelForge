/** RGBA pixels, 4 bytes each, not premultiplied. */
export interface Pixels {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/**
 * Every setting in the editor. The photo you see is always the original with these
 * settings applied in one fixed order, so any of them can be changed at any time.
 */
export interface Settings {
  colorize: { on: boolean; strength: number };
  cutout: { on: boolean; background: "transparent" | "color"; color: string };
  transform: {
    angle: number;
    flip: boolean;
    corners: "crop" | "keep";
    /** 0 means "work it out from the other side". */
    width: number;
    height: number;
  };
  enhance: { denoise: number; upscale: number };
  adjust: { brightness: number; contrast: number; saturation: number; sharpness: number };
  effect: { name: "none" | "grayscale" | "sepia" | "negative" | "threshold" };
  filter: {
    name: "none" | "blur" | "smooth" | "sharpen" | "edges" | "emboss" | "contour";
    strength: number;
  };
  outline: { style: "none" | "light" | "dark"; detail: number };
  vignette: { intensity: number; color: string };
  watermark: {
    text: string;
    size: number;
    opacity: number;
    color: string;
    position: "bottom-right" | "bottom-left" | "top-right" | "top-left" | "center";
  };
  frame: { width: number; color: string; style: "solid" | "double" | "shadow" };
}

export type Group = keyof Settings;

export const defaults: Settings = {
  colorize: { on: false, strength: 100 },
  cutout: { on: false, background: "transparent", color: "#ffffff" },
  transform: { angle: 0, flip: false, corners: "crop", width: 0, height: 0 },
  enhance: { denoise: 0, upscale: 1 },
  adjust: { brightness: 0, contrast: 0, saturation: 0, sharpness: 0 },
  effect: { name: "none" },
  filter: { name: "none", strength: 5 },
  outline: { style: "none", detail: 50 },
  vignette: { intensity: 0, color: "#000000" },
  watermark: { text: "", size: 6, opacity: 60, color: "#ffffff", position: "bottom-right" },
  frame: { width: 0, color: "#ffffff", style: "solid" },
};

/** Whether a group of settings changes the photo at all. */
export function isActive(settings: Settings, group: Group): boolean {
  const { transform: t, adjust: a, enhance: e } = settings;
  switch (group) {
    case "colorize":
      return settings.colorize.on;
    case "cutout":
      return settings.cutout.on;
    case "transform":
      return t.angle !== 0 || t.flip || t.width > 0 || t.height > 0;
    case "enhance":
      return e.denoise > 0 || e.upscale > 1;
    case "adjust":
      return a.brightness !== 0 || a.contrast !== 0 || a.saturation !== 0 || a.sharpness !== 0;
    case "effect":
      return settings.effect.name !== "none";
    case "filter":
      return settings.filter.name !== "none";
    case "outline":
      return settings.outline.style !== "none";
    case "vignette":
      return settings.vignette.intensity > 0;
    case "watermark":
      return settings.watermark.text.trim() !== "";
    case "frame":
      return settings.frame.width > 0;
  }
}
