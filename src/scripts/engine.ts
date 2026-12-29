import type { FromWorker, Kind, Requests } from "../engine/messages";

interface Waiting {
  resolve: (answer: never) => void;
  reject: (error: Error) => void;
  onProgress: ((done: number) => void) | undefined;
}
const waiting = new Map<number, Waiting>();
let next = 0;

let worker: Worker | undefined;

/** Start loading the worker with the page, so editing works even if the connection drops later. */
function start(): Worker {
  const fresh = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module" });
  fresh.onmessage = receive;
  fresh.onerror = fail;
  return fresh;
}

function receive({ data }: MessageEvent<FromWorker>): void {
  const request = waiting.get(data.id);
  if (!request) return;
  if ("progress" in data) {
    request.onProgress?.(data.progress);
    return;
  }
  waiting.delete(data.id);
  if ("error" in data) request.reject(new Error(data.error));
  else request.resolve(data.answer as never);
}

/** A worker that failed to load never answers, so drop it. The next request starts a new one. */
function fail(): void {
  worker?.terminate();
  worker = undefined;
  for (const { reject } of waiting.values()) {
    reject(new Error("The editor stopped working. Open your photo again, or try a smaller one."));
  }
  waiting.clear();
}
worker = start();

/** Ask the worker to do something. Photos are passed in memory, not over the network. */
export function ask<K extends Kind>(
  kind: K,
  body: Requests[K]["ask"],
  onProgress?: (done: number) => void,
): Promise<Requests[K]["answer"]> {
  return new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject, onProgress });
    worker ??= start();
    worker.postMessage({ id, kind, ...body });
  });
}
