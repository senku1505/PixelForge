import type * as Ort from "onnxruntime-web/wasm";
import { lightness, type Map2D } from "./ai";
import { resample } from "./resample";
import type { Pixels } from "./types";

export type ModelName = "colorize" | "cutout-best" | "cutout-quick";

/** Download sizes in bytes, used for progress when the server does not send a length. */
const sizes: Record<ModelName, number> = {
  colorize: 32_342_116,
  "cutout-best": 44_185_576,
  "cutout-quick": 4_574_861,
};

let runtime: Promise<typeof Ort> | undefined;
const sessions = new Map<ModelName, Promise<Ort.InferenceSession>>();

function loadRuntime(): Promise<typeof Ort> {
  runtime ??= import("onnxruntime-web/wasm").then((ort) => {
    ort.env.logLevel = "error";
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    return ort;
  });
  runtime.catch(() => (runtime = undefined));
  return runtime;
}

async function download(name: ModelName, onProgress: (done: number) => void): Promise<Uint8Array> {
  const response = await fetch(`/models/${name}-v1.onnx`);
  if (!response.ok || !response.body) throw new Error(`The model did not download (${response.status}).`);
  const parts: Uint8Array[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    received += part.value.length;
    onProgress(Math.min(1, received / sizes[name]));
  }
  const file = new Uint8Array(received);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

function load(name: ModelName, onProgress: (done: number) => void): Promise<Ort.InferenceSession> {
  let session = sessions.get(name);
  if (!session) {
    session = Promise.all([loadRuntime(), download(name, onProgress)]).then(([ort, file]) =>
      ort.InferenceSession.create(file, { executionProviders: ["wasm"] }),
    );
    sessions.set(name, session);
    // Let the person try again after a failed download.
    session.catch(() => sessions.delete(name));
  }
  return session;
}

/** Download a model ahead of `analyse`, so the editor stays usable meanwhile. */
export async function prepare(name: ModelName, onProgress: (done: number) => void): Promise<void> {
  await load(name, onProgress);
}

/** Run a model on the photo. The photo is handed to WebAssembly in this tab and goes nowhere else. */
export async function analyse(photo: Pixels, name: ModelName): Promise<Map2D> {
  const ort = await loadRuntime();
  const session = await load(name, () => {});
  const side = name === "colorize" ? 224 : 320;
  const { data } = resample(photo, side, side);
  const size = side * side;
  let input: Float32Array;
  if (name === "colorize") {
    input = Float32Array.from({ length: size }, (_, p) => lightness(data, p * 4));
  } else {
    let max = 1;
    for (let i = 0; i < data.length; i++) if (i % 4 !== 3 && data[i]! > max) max = data[i]!;
    input = new Float32Array(size * 3);
    const mean = [0.485, 0.456, 0.406];
    const deviation = [0.229, 0.224, 0.225];
    for (let c = 0; c < 3; c++) {
      for (let p = 0; p < size; p++) input[c * size + p] = (data[p * 4 + c]! / max - mean[c]!) / deviation[c]!;
    }
  }
  const tensor = new ort.Tensor("float32", input, [1, name === "colorize" ? 1 : 3, side, side]);
  const results = await session.run({ [session.inputNames[0]!]: tensor }, [session.outputNames[0]!]);
  const output = results[session.outputNames[0]!]!;
  const values = Float32Array.from(output.data as Float32Array);
  const [, channels, height, width] = output.dims as [number, 1 | 2, number, number];
  if (name !== "colorize") {
    const low = values.reduce((a, b) => Math.min(a, b));
    const high = values.reduce((a, b) => Math.max(a, b));
    if (high - low < 1e-3) throw new Error("No clear subject was found in this photo.");
    // Push nearly solid parts to solid and faint haze to nothing.
    for (let p = 0; p < values.length; p++) {
      values[p] = Math.max(0, Math.min(1, ((values[p]! - low) / (high - low) - 0.08) / 0.65));
    }
  }
  return { data: values, width, height, channels };
}
