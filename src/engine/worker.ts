import { canvas, draw, toCanvas } from "./draw";
import type { FromWorker, Kind, Requests, ToWorker } from "./messages";
import { analyse, prepare } from "./models";
import { stages, type Maps } from "./pipeline";
import { fit, plan, PREVIEW_SIDE } from "./sizes";
import type { Pixels, Settings, Size } from "./types";

interface Photo {
  file: Blob;
  original: Size;
  maxPixels: number;
  preview: Pixels;
  maps: Maps;
  /** Preview results from the last render, so only the steps after a change run again. */
  cache: { key: string; result: Pixels }[];
}
let photo: Photo | undefined;

function current(): Photo {
  if (!photo) throw new Error("Open a photo first.");
  return photo;
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // Turns the photo upright when the camera saved it sideways.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser cannot open that file. Try a JPEG, PNG or WebP photo.");
  }
}

async function open({ file, maxPixels }: Requests["open"]["ask"]): Promise<Requests["open"]["answer"]> {
  const image = await decode(file);
  const original = { width: image.width, height: image.height };
  const preview = draw(image, fit(original, PREVIEW_SIDE));
  image.close();
  photo = { file, original, maxPixels, preview, maps: {}, cache: [] };
  return { original, preview: toCanvas(preview).transferToImageBitmap() };
}

function render(settings: Settings): Requests["render"]["answer"] {
  const now = current();
  const sizes = plan(now.original, settings, now.maxPixels);
  const cache: Photo["cache"] = [];
  let pixels = now.preview;
  stages(settings, now.maps, sizes, true).forEach(({ key, run }, i) => {
    const old = now.cache[i];
    pixels = old?.key === key ? old.result : run(pixels);
    cache.push({ key, result: pixels });
  });
  now.cache = cache;
  return { preview: toCanvas(pixels).transferToImageBitmap(), size: sizes.final, scale: sizes.scale };
}

async function save({ settings, type, quality }: Requests["save"]["ask"]): Promise<Requests["save"]["answer"]> {
  const now = current();
  const sizes = plan(now.original, settings, now.maxPixels);
  const image = await decode(now.file);
  let pixels = draw(image, sizes.source);
  image.close();
  for (const { run } of stages(settings, now.maps, sizes, false)) pixels = run(pixels);
  let surface = toCanvas(pixels);
  if (type === "image/jpeg") {
    // JPEG has no transparency, so put the photo on white.
    const [sheet, context] = canvas(pixels);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, pixels.width, pixels.height);
    context.drawImage(surface, 0, 0);
    surface = sheet;
  }
  const file = await surface.convertToBlob({ type, quality: quality / 100 });
  return { file, size: { width: pixels.width, height: pixels.height }, scale: sizes.scale };
}

async function handle(message: ToWorker): Promise<Requests[Kind]["answer"]> {
  switch (message.kind) {
    case "open":
      return open(message);
    case "render":
      return render(message.settings);
    case "save":
      return save(message);
    case "analyse": {
      const now = current();
      const map = await analyse(now.preview, message.model);
      if (message.model === "colorize") now.maps.colorize = map;
      else now.maps.cutout = map;
      now.cache = [];
      return {};
    }
  }
}

const reply = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

// One request at a time: each may be using most of the memory a phone allows.
let last: Promise<unknown> = Promise.resolve();

async function answer(message: ToWorker): Promise<void> {
  try {
    if (message.kind === "analyse") {
      await prepare(message.model, (progress) => reply({ id: message.id, progress }));
    }
    const work = last.then(() => handle(message));
    last = work.catch(() => {});
    const result = await work;
    reply({ id: message.id, answer: result }, "preview" in result ? [result.preview] : []);
  } catch (error) {
    reply({ id: message.id, error: error instanceof Error ? error.message : "Something went wrong." });
  }
}
self.onmessage = ({ data }: MessageEvent<ToWorker>) => void answer(data);
