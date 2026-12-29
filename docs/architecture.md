# Architecture

```mermaid
flowchart LR
    U[Photo on your device] --> E[editor.ts: one settings object]
    E -->|messages| W[worker.ts: background thread]
    W --> P[pipeline.ts: fixed order of steps]
    W --> M[ONNX models: cutout, colorize]
    P --> E
    E --> T[Tesseract: copy text]
    S[Static host] -->|pages, models, OCR files| E
```

There is no backend. The host only serves files.

## How an edit moves through

1. `src/scripts/editor.ts` keeps every setting in one object and sends it to the worker.
2. `src/engine/worker.ts` applies the settings to the original photo, always in this order: colorize, remove background, rotate and resize, denoise and enlarge, adjust, color effects, filters, line drawing, vignette, watermark, frame.
3. The preview uses a copy at most 1600 px on its longest side. Results of earlier steps are cached, so only the steps after a change run again.
4. Download runs the same steps on the full photo, with filter sizes scaled to match.

Remove background and Colorize run a model once. The model returns a small map that is stretched over the photo at any size. Copy text runs Tesseract on the edited photo.

| Tool | Runs on | First-use download |
| --- | --- | --- |
| Remove background | U²-Net with ONNX Runtime Web | 44 MB, or 5 MB for Quick |
| Colorize | Colorful Image Colorization with ONNX Runtime Web | 32 MB |
| Copy text | Tesseract | About 5 MB for English |
| Everything else | TypeScript and canvas | None |

The two models also need a 15 MB engine once, about 4 MB compressed.

## Why this design

- **Everything in the browser.** Photos stay private and there is no server to run.
- **Settings instead of saved images.** Any step can be changed or removed later without losing quality.
- **A worker.** Image work does not freeze the page.
- **A content security policy** in `vercel.json` stops the page connecting to other sites, so the privacy claim is enforced.
