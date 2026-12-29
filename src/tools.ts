import type { Group } from "./engine/types";

export type ToolId = Group | "text";

export interface Tool {
  id: ToolId;
  slug: string;
  name: string;
  /** Background color, from the patches on a photographer's color chart. */
  patch: string;
  summary: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  steps: [string, string, string];
  questions: [question: string, answer: string][];
}

const open = "Choose a photo, drop one on the page, or paste it.";
const save = "Download it as a PNG, JPEG or WebP.";

export const tools: Tool[] = [
  {
    id: "cutout",
    slug: "remove-background",
    name: "Remove background",
    patch: "#c15a63",
    summary: "Cut out the subject",
    title: "Remove background from a photo, free and private",
    description:
      "Remove the background from a photo in your browser. Get a transparent PNG or a plain color at full size. No upload and no account.",
    heading: "Remove the background from a photo",
    intro:
      "PixelForge finds the main subject and clears everything behind it. Keep the background transparent for a logo, listing or slide, or fill it with a color.",
    steps: [open, "Pick Best or Quick and press Remove background.", "Download a PNG or WebP to keep it transparent."],
    questions: [
      [
        "What is the difference between Best and Quick?",
        "Both use the U²-Net model. Best downloads 44 MB the first time and gives cleaner edges. Quick downloads 5 MB and suits slow connections. Each also needs a 4 MB engine once.",
      ],
      [
        "Why did it keep or lose part of my photo?",
        "The model looks for one clear subject. It has trouble with fine hair, glass, and subjects that blend into the background. There is no brush to fix the edge by hand.",
      ],
      [
        "Why is my background white after saving?",
        "JPEG cannot store transparency, so clear areas become white. Save as PNG or WebP instead.",
      ],
    ],
  },
  {
    id: "colorize",
    slug: "colorize-photo",
    name: "Colorize",
    patch: "#e0a32e",
    summary: "Add color to black and white",
    title: "Colorize black and white photos, free and private",
    description:
      "Add color to old black and white photos in your browser. Family pictures are never uploaded. Free, full size, no account.",
    heading: "Colorize a black and white photo",
    intro:
      "Turn an old black and white picture into a color one. Family photos are personal, so the work is done on your own device.",
    steps: [open, "Press Colorize, then set how strong the color should be.", save],
    questions: [
      [
        "Are the colors accurate?",
        "No. The model guesses likely colors from the shapes it sees. Skin, sky and grass usually look right. Clothes and painted objects are a guess.",
      ],
      [
        "Can I use a scan?",
        "Yes. A scan with a brown or yellow tint works too, because the photo is read as black and white first.",
      ],
      ["How big is the download?", "The model is 32 MB, plus a 4 MB engine. Your browser keeps them for next time."],
    ],
  },
  {
    id: "adjust",
    slug: "adjust-photo",
    name: "Adjust",
    patch: "#505ba6",
    summary: "Brightness, contrast, saturation, sharpness",
    title: "Adjust brightness, contrast and saturation online",
    description:
      "Fix a dark or flat photo with brightness, contrast, saturation and sharpness sliders. It runs in your browser with no upload.",
    heading: "Adjust brightness, contrast and color",
    intro: "Four sliders that fix most photos. The picture changes as you drag, at any photo size.",
    steps: [open, "Drag the sliders. Zero leaves the photo as it was.", save],
    questions: [
      [
        "Which slider should I start with?",
        "Brightness, until faces look right. Then add a little contrast, and leave saturation until last.",
      ],
      ["Can I undo it?", "Yes. Undo steps back, and any slider can be changed again later without losing quality."],
    ],
  },
  {
    id: "enhance",
    slug: "denoise-and-upscale",
    name: "Denoise and enlarge",
    patch: "#67bdaa",
    summary: "Clean up grain, up to 4× size",
    title: "Denoise and enlarge a photo in your browser",
    description:
      "Reduce noise and grain, and enlarge a photo up to 4 times. Free, private, and it runs on your own device with no upload.",
    heading: "Denoise and enlarge a photo",
    intro: "Smooth out the grain in a photo taken in low light, then make it up to four times larger for printing.",
    steps: [open, "Raise Denoise until the grain goes, then choose a size.", save],
    questions: [
      [
        "Does enlarging add detail?",
        "No. It adds pixels and keeps the picture smooth, but it does not invent detail the camera did not record.",
      ],
      [
        "Is there a size limit?",
        "Results stop at 50 megapixels, or about 16 on an iPhone or iPad, because browsers cannot hold larger pictures reliably.",
      ],
    ],
  },
  {
    id: "transform",
    slug: "rotate-and-resize",
    name: "Rotate and resize",
    patch: "#d67e2c",
    summary: "Turn, straighten, set the size",
    title: "Rotate and resize a photo without uploading it",
    description:
      "Rotate, straighten, flip and resize a photo to exact pixels in your browser. Free, with no upload and no account.",
    heading: "Rotate and resize a photo",
    intro: "Turn a sideways photo, level a horizon, or set an exact width and height for a form or website.",
    steps: [open, "Turn it with the buttons or the slider, then type a width or height.", save],
    questions: [
      [
        "How do I keep the proportions?",
        "Fill in only the width or only the height. The other side is worked out for you.",
      ],
      [
        "What happens to the corners when I straighten?",
        "They are trimmed so no gaps show. Choose Keep the whole photo to leave clear corners instead.",
      ],
    ],
  },
  {
    id: "effect",
    slug: "photo-effects",
    name: "Color effects",
    patch: "#bb5695",
    summary: "Grayscale, sepia, negative, black and white",
    title: "Black and white, sepia and negative photo effects",
    description: "Turn a photo grayscale, sepia, negative or pure black and white in your browser. Free, with no upload.",
    heading: "Black and white, sepia and negative effects",
    intro: "Change the colors of the whole photo in one click. Negative also turns a scanned black and white film negative into a picture.",
    steps: [open, "Pick an effect. Add Adjust on top if you want more contrast.", save],
    questions: [
      [
        "What is the difference between Grayscale and Black and white?",
        "Grayscale keeps every shade of grey. Black and white uses only pure black and pure white, like a photocopy.",
      ],
    ],
  },
  {
    id: "filter",
    slug: "photo-filters",
    name: "Filters",
    patch: "#576c43",
    summary: "Blur, smooth, sharpen, emboss",
    title: "Blur, sharpen and emboss photo filters",
    description: "Blur, smooth, sharpen, emboss or outline a photo in your browser at full size. Free, with no upload.",
    heading: "Blur, sharpen and emboss a photo",
    intro: "Six classic filters with a strength slider. The file you download looks the same as the preview.",
    steps: [open, "Pick a filter and set its strength.", save],
    questions: [
      [
        "Can I blur only part of the photo?",
        "No. Filters change the whole photo. Do not rely on blur to hide a name or number, because light blur can sometimes be reversed.",
      ],
    ],
  },
  {
    id: "outline",
    slug: "edge-detection",
    name: "Line drawing",
    patch: "#0885a1",
    summary: "Find the edges",
    title: "Edge detection: turn a photo into a line drawing",
    description:
      "Turn a photo into a line drawing with Canny edge detection, in your browser. Good for stencils and tracing. Free, no upload.",
    heading: "Turn a photo into a line drawing",
    intro: "Find the edges in a photo and draw only those. Useful for stencils, tracing and coloring pages.",
    steps: [open, "Choose dark or light lines and set how much detail to keep.", save],
    questions: [
      [
        "Which method does it use?",
        "Canny edge detection. The photo is blurred slightly, edges are thinned to a line, and faint ones are kept only where they join a strong one.",
      ],
      [
        "How do I get a cleaner drawing?",
        "Lower the detail, or remove the background first so that only the subject is drawn.",
      ],
    ],
  },
  {
    id: "vignette",
    slug: "vignette",
    name: "Vignette",
    patch: "#5e3c6c",
    summary: "Darken or tint the corners",
    title: "Add a vignette to a photo online",
    description: "Darken or tint the corners of a photo to draw the eye to the middle. Free, in your browser, no upload.",
    heading: "Add a vignette to a photo",
    intro: "Fade the corners to black, white or any color, so the eye goes to the middle of the photo.",
    steps: [open, "Set the strength and choose a color.", save],
    questions: [
      ["Can I make a white vignette?", "Yes. Set the color to white for a faded, old-print look."],
    ],
  },
  {
    id: "watermark",
    slug: "add-watermark",
    name: "Watermark",
    patch: "#af363c",
    summary: "Your name on the photo",
    title: "Add a watermark to a photo, free and private",
    description:
      "Put your name or copyright line on a photo in your browser. Choose the size, color, position and opacity. No upload.",
    heading: "Add a text watermark to a photo",
    intro: "Put your name or a copyright line on a photo before you share it. We never add a mark of our own.",
    steps: [open, "Type your text, then set its size, color and position.", save],
    questions: [
      ["Can I use a logo?", "Not yet. Watermarks are text only."],
      [
        "Will a watermark stop people copying my photo?",
        "It makes your name hard to miss, but a determined person can crop or edit it out. A larger mark in the centre is harder to remove.",
      ],
    ],
  },
  {
    id: "frame",
    slug: "photo-frame",
    name: "Frame",
    patch: "#e7c71f",
    summary: "Solid, double line or shadow",
    title: "Add a frame or border to a photo",
    description: "Add a solid, double-line or shadow frame to a photo in any color. Free, in your browser, no upload.",
    heading: "Add a frame or border to a photo",
    intro: "Put a border in any color around your photo. The frame goes outside the picture, so nothing is covered.",
    steps: [open, "Set the width, then choose a color and style.", save],
    questions: [
      ["Does the frame make the file larger?", "It adds pixels on every side. A 5% frame adds 5% of the shorter side to each edge."],
    ],
  },
  {
    id: "text",
    slug: "image-to-text",
    name: "Copy text",
    patch: "#735244",
    summary: "Read the words in a photo",
    title: "Image to text: copy words from a photo privately",
    description:
      "Copy text out of a photo or screenshot in your browser. English, French, Spanish and German. The image is never uploaded.",
    heading: "Copy the text from a photo",
    intro:
      "Turn a photo of a page, receipt or screenshot into text you can copy. Documents are often private, so they are read on your own device.",
    steps: [open, "Tick the languages in the photo and press Read text.", "Fix any mistakes in the box and copy the text."],
    questions: [
      ["Can it read handwriting?", "Not reliably. It is made for printed text that is sharp, straight and well lit."],
      [
        "How can I get better results?",
        "Straighten the photo with Rotate and raise the contrast with Adjust. The text is read from the edited photo.",
      ],
    ],
  },
];

/** Black or white, whichever is easier to read on this color. */
export function inkOn(patch: string): string {
  const value = Number.parseInt(patch.slice(1), 16);
  const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.05 ? "#ffffff" : "#000000";
}
