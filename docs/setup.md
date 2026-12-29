# Setup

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

## Deploy

Import the repository at [vercel.com/new](https://vercel.com/new). `vercel.json` has the settings.

## Environment variables

One, optional: `SITE_URL` sets the address used in canonical links and the sitemap. On Vercel the production domain is used.

## Models

`scripts/convert_models.py` shows how the large models were made. Browsers cache them for a year, so change the version in the file name when a model changes.

## Common problems

| What you see | Cause and fix |
| --- | --- |
| Copy text fails in development | `public/ocr/` is missing; start with `npm run dev`, not `astro dev` |
| Models run slowly on your own host | Without the `Cross-Origin-*` headers from `vercel.json` they use one processor core |
| A file will not open | HEIC works only in browsers that support it, such as Safari |
