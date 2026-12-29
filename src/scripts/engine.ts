import type { FromWorker, Kind, Requests } from "../engine/messages";

interface Waiting {
  resolve: (answer: never) => void;
  reject: (error: Error) => void;
  onProgress: ((done: number) => void) | undefined;
}
const waiting = new Map<number, Waiting>();
let next = 0;

const worker = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module" });

worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
  const request = waiting.get(data.id);
  if (!request) return;
  if ("progress" in data) {
    request.onProgress?.(data.progress);
    return;
  }
  waiting.delete(data.id);
  if ("error" in data) request.reject(new Error(data.error));
  else request.resolve(data.answer as never);
};
worker.onerror = () => {
  for (const { reject } of waiting.values()) {
    reject(new Error("The editor stopped working. Reload the page, or try a smaller photo."));
  }
  waiting.clear();
};

/** Ask the worker to do something. Photos are passed in memory, not over the network. */
export function ask<K extends Kind>(
  kind: K,
  body: Requests[K]["ask"],
  onProgress?: (done: number) => void,
): Promise<Requests[K]["answer"]> {
  return new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, kind, ...body });
  });
}
