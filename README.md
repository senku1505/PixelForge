# PixelForge

A free photo editor that runs in your browser. Your photo is never uploaded.

![The PixelForge editor with the background removed from a photo of a raccoon](docs/screenshot.png)

- Twelve tools: remove background, colorize, adjust, denoise and enlarge, rotate and resize, color effects,
  filters, line drawing, vignette, watermark, frame, and copy text
- Edits can be changed, undone or removed at any time. The original is never altered
- Downloads are made from the full-size photo, not the preview
- No server, account, cookies or tracking

## Run it

Node 22.12 or newer.

```sh
npm install
npm run dev
```

| Command | Does |
|---|---|
| `npm run build` | Builds the site into `dist/` |
| `npm run check` | Type checks everything |
| `npm test` | Tests the image code |
| `npm run e2e` | Tests the built site in Chromium, with the headers from `vercel.json` |

## Deploy to Vercel

The site is live at [pixelforgeapp.vercel.app](https://pixelforgeapp.vercel.app) and deploys when `main` changes. To run your
own copy, import the repository at [vercel.com/new](https://vercel.com/new). `vercel.json` has every setting it needs.
Canonical links and the sitemap use the project's production domain. Set `SITE_URL` to override it.

## How it works

`src/scripts/editor.ts` keeps one object with every setting. `src/engine/worker.ts` applies those settings to the
original, always in the same order, in a background thread:

> colorize, remove background, rotate and resize, denoise and enlarge, adjust, color effects, filters,
> line drawing, vignette, watermark, frame

The preview does this on a copy at most 1600 px wide. The download does it again on the full photo, with filter
sizes scaled to match.

| Tool | Runs on | First-use download |
|---|---|---|
| Remove background | U²-Net with ONNX Runtime Web | 44 MB, or 5 MB for Quick |
| Colorize | [Colorful Image Colorization](https://github.com/richzhang/colorization) with ONNX Runtime Web | 32 MB |
| Copy text | Tesseract | About 5 MB for English |
| Everything else | Plain TypeScript and canvas | None |

The first two also need a 15 MB engine once, about 4 MB compressed. `scripts/convert_models.py` shows how the large models
were made.

The privacy claim is enforced as well as stated. The content security policy in `vercel.json` stops the page from
connecting to any other site, and the tests fail if anything but a plain `GET` to this site is sent.

## Limits

- Results are at most 50 megapixels, or 16.7 on iPhone and iPad
- No layers, brushes or cropping by hand
- Colorize guesses colors. Enlarge does not invent detail
- HEIC photos open only in browsers that support them, such as Safari

Third-party licenses are in [public/licenses.txt](public/licenses.txt).
