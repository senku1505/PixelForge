/** Read printed text. The reader and its languages are served from this site. */
export async function readText(photo: Blob, languages: string[], onProgress: (done: number) => void): Promise<string> {
  const { createWorker, OEM } = await import("tesseract.js");
  let fail = (_: Error) => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  const starting = createWorker(languages, OEM.LSTM_ONLY, {
    workerPath: `${location.origin}/ocr/worker.min.js`,
    corePath: `${location.origin}/ocr`,
    langPath: `${location.origin}/ocr`,
    workerBlobURL: false,
    logger: ({ status, progress }) => {
      if (status === "recognizing text") onProgress(progress);
    },
    errorHandler: () => fail(new Error("The text reader did not load. Check your connection and try again.")),
  });
  const reader = await Promise.race([starting, failed]);
  try {
    const { data } = await Promise.race([reader.recognize(photo), failed]);
    return data.text.trim();
  } finally {
    await reader.terminate();
  }
}
