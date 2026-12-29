# PixelForge

PixelForge is a photo editor that runs in your browser and never uploads your photo.

![The PixelForge editor with the background removed from a photo of a raccoon](docs/screenshot.png)

## Features

- Twelve tools, including background removal, colorizing, filters, watermark and copy text from an image
- Edits can be changed, undone or removed at any time; the original is never altered
- Downloads are made from the full-size photo, not the preview
- No server, account, cookies or tracking

## Tech stack

Astro, TypeScript, Web Workers, canvas, ONNX Runtime Web, Tesseract.js, Vitest, Playwright, Vercel

## Quick start

Needs Node 22.12 or newer.

```bash
git clone https://github.com/senku1505/img_toolkit_V1.git
cd img_toolkit_V1
npm install
npm run dev
```

## Docs

- [Architecture](docs/architecture.md)
- [Setup](docs/setup.md)
- [Decisions](docs/decisions.md)

## License

Code is [MIT](LICENSE). Models, libraries and sample photos: [public/licenses.txt](public/licenses.txt).
