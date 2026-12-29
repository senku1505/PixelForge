import type { ModelName } from "./models";
import type { Settings, Size } from "./types";

export type FileType = "image/png" | "image/jpeg" | "image/webp";

/** What the page can ask the worker to do. */
export interface Requests {
  open: { ask: { file: Blob; maxPixels: number }; answer: { original: Size; preview: ImageBitmap } };
  render: { ask: { settings: Settings }; answer: { preview: ImageBitmap; size: Size; scale: number } };
  analyse: { ask: { model: ModelName }; answer: Record<string, never> };
  save: {
    ask: { settings: Settings; type: FileType; quality: number };
    answer: { file: Blob; size: Size; scale: number };
  };
}
export type Kind = keyof Requests;

export type ToWorker = { [K in Kind]: { id: number; kind: K } & Requests[K]["ask"] }[Kind];
export type FromWorker =
  | { id: number; progress: number }
  | { id: number; error: string }
  | { id: number; answer: Requests[Kind]["answer"] };
