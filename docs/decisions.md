# Decisions

## Hard problems and trade-offs

**Preview matching the download.** Filter strengths are defined at the 1600 px preview size and scaled up for the full photo.

**Model size.** Weights are stored as 8-bit integers with one scale per channel, which makes the large models about a quarter of the size. The small cutout model is left as it is, because 8-bit weights ruin its masks.

**Phone memory.** The worker runs one request at a time. Results are capped at 50 megapixels, or 16.7 on iPhone and iPad, and larger ones are scaled down.

**Failed downloads.** A model that fails to download can be retried, and the editor restarts its worker if the script fails to load.

**Plain TypeScript filters.** No image library to download; the cost is writing and testing each filter.

## Limits

- No layers, brushes or manual cropping
- Colorize guesses colors, and enlarging does not invent detail
- One subject for background removal; fine hair and glass are hard

## What to improve next

- A brush to fix cutout edges
- Manual cropping
- Image watermarks
