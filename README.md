# PixelForge

PixelForge is a photo editor that runs in your browser and never uploads your photo.

[Live demo](https://pixelforgeapp.vercel.app)

![The PixelForge editor with the background removed from a photo of a raccoon](docs/screenshot.png)

## Features

- Twelve tools, including background removal, colorizing, filters, watermark and copy text from an image
- Edits can be changed, undone or removed at any time; the original is never altered
- Downloads are made from the full-size photo, not the preview
- No server, account, cookies or tracking

## Tech stack

Astro, TypeScript, Web Workers, canvas, ONNX Runtime Web, Tesseract.js, Vitest, Playwright, Vercel

[Quick start](#quick-start) · [Architecture](#architecture) · [Setup](#setup) · [Decisions](#decisions)

## Quick start

Needs Node 22.12 or newer.

```bash
git clone https://github.com/senku1505/PixelForge.git
cd PixelForge
npm install
npm run dev
```


## Architecture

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

### How an edit moves through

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

### Why this design

- **Everything in the browser.** Photos stay private and there is no server to run.
- **Settings instead of saved images.** Any step can be changed or removed later without losing quality.
- **A worker.** Image work does not freeze the page.
- **A content security policy** in `vercel.json` stops the page connecting to other sites, so the privacy claim is enforced.

## Setup

Needs Node 22.12 or newer. `npm install`, then:

| Command | Does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Builds the site into `dist/` |
| `npm run check` | Type checks |
| `npm test` | Tests the image code |
| `npm run e2e` | Tests the built site in Chromium with the headers from `vercel.json`. Build first |

For `e2e` on a new machine, install the browser once: `npx playwright install chromium`.

`predev` and `prebuild` copy the OCR files from `node_modules` into `public/ocr/`.

### Deploy

The site is live at [pixelforgeapp.vercel.app](https://pixelforgeapp.vercel.app) and deploys when `main` changes. To run your own copy, import the repository at [vercel.com/new](https://vercel.com/new). `vercel.json` has the settings.

### Environment variables

One, optional: `SITE_URL` sets the address used in canonical links and the sitemap. On Vercel the production domain is used.

### Models

`scripts/convert_models.py` shows how the large models were made. Browsers cache them for a year, so change the version in the file name when a model changes.

### Common problems

| What you see | Cause and fix |
| --- | --- |
| Copy text fails in development | `public/ocr/` is missing; start with `npm run dev`, not `astro dev` |
| Models run slowly on your own host | Without the `Cross-Origin-*` headers from `vercel.json` they use one processor core |
| A file will not open | HEIC works only in browsers that support it, such as Safari |

## Decisions

### Hard problems and trade-offs

**Preview matching the download.** Filter strengths are defined at the 1600 px preview size and scaled up for the full photo.

**Model size.** Weights are stored as 8-bit integers with one scale per channel, which makes the large models about a quarter of the size. The small cutout model is left as it is, because 8-bit weights ruin its masks.

**Phone memory.** The worker runs one request at a time. Results are capped at 50 megapixels, or 16.7 on iPhone and iPad, and larger ones are scaled down.

**Failed downloads.** A model that fails to download can be retried, and the editor restarts its worker if the script fails to load.

**Plain TypeScript filters.** No image library to download; the cost is writing and testing each filter.

### Limits

- No layers, brushes or manual cropping
- Colorize guesses colors, and enlarging does not invent detail
- One subject for background removal; fine hair and glass are hard

### What to improve next

- A brush to fix cutout edges
- Manual cropping
- Image watermarks

## License

Code is [MIT](LICENSE). Models, libraries and sample photos: [public/licenses.txt](public/licenses.txt).
