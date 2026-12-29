import type { FileType } from "../engine/messages";
import { defaults, isActive, type Group, type Settings, type Size } from "../engine/types";
import { tools, type ToolId } from "../tools";
import { reveal, setCompare } from "./compare";
import { all, find } from "./dom";
import { ask } from "./engine";
import { readText } from "./ocr";

type Control = HTMLInputElement | HTMLSelectElement;

const editor = find("editor");
const stage = find("stage");
const before = find<HTMLCanvasElement>("before");
const after = find<HTMLCanvasElement>("after");
const status = find("status");
const progress = find<HTMLProgressElement>("progress");
const undo = find<HTMLButtonElement>("undo");
const redo = find<HTMLButtonElement>("redo");
const saveForm = find<HTMLFormElement>("save");
const picker = find<HTMLInputElement>("picker");
const controls = all<Control>("[data-panel] [name*='.']", editor);

/** iPhones and iPads give a canvas at most 16.7 megapixels. */
const isAppleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const MAX_PIXELS = isAppleTouch ? 16_700_000 : 50_000_000;

let settings: Settings = structuredClone(defaults);
let history: Settings[] = [settings];
let position = 0;
/** Goes up with each photo, so results that arrive for an earlier one are ignored. */
let photo = 0;
let fileName = "photo";
let busy = false;
let current = editor.dataset["first"] as ToolId;

function say(message: string, isError = false): void {
  status.textContent = message;
  status.classList.toggle("error", isError);
  if (!editor.hidden) return;
  const landing = document.getElementById("landing-status");
  if (landing) landing.textContent = message;
}
const sayError = (error: unknown) => say(error instanceof Error ? error.message : "Something went wrong.", true);

function showProgress(done?: number): void {
  progress.hidden = done === undefined;
  if (done !== undefined) progress.value = done;
}

/* Settings and the controls that show them */

function valueOf(control: Control): string | number | boolean {
  if (control instanceof HTMLInputElement) {
    if (control.type === "checkbox") return control.checked;
    if (control.type === "range") return control.valueAsNumber;
    if (control.type === "number") return control.validity.valid && control.value ? Math.round(control.valueAsNumber) : 0;
  }
  return control.value;
}

function withValue(control: Control): Settings {
  const [group, key] = control.name.split(".") as [Group, string];
  return { ...settings, [group]: { ...settings[group], [key]: valueOf(control) } };
}

function showSettings(): void {
  for (const control of controls) {
    const [group, key] = control.name.split(".") as [Group, string];
    const value = (settings[group] as Record<string, string | number | boolean>)[key];
    if (control instanceof HTMLInputElement && control.type === "radio") control.checked = control.value === value;
    else if (control instanceof HTMLInputElement && control.type === "checkbox") control.checked = value === true;
    // Leave a field alone while someone is typing in it.
    else if (control !== document.activeElement || control.type === "range") {
      control.value = control.type === "number" && value === 0 ? "" : String(value);
    }
  }
  for (const output of all<HTMLOutputElement>("output[data-for]", editor)) {
    const [group, key] = output.dataset["for"]!.split(".") as [Group, string];
    output.value = `${(settings[group] as Record<string, unknown>)[key]}${output.dataset["unit"]}`;
  }
  undo.disabled = position === 0;
  redo.disabled = position === history.length - 1;

  const applied = tools.filter(({ id }) => id !== "text" && isActive(settings, id));
  find("applied").replaceChildren(
    ...applied.map(({ id, name }) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Remove ${name.toLowerCase()}`;
      if (id === "cutout") button.textContent = "Restore background";
      button.addEventListener("click", () => commit({ ...settings, [id]: structuredClone(defaults[id as Group]) }));
      item.append(name, button);
      return item;
    }),
  );
  editor.querySelector<HTMLElement>(".applied")!.hidden = applied.length === 0;
}

/** Change the settings and make it a step that can be undone. */
function commit(next: Settings): void {
  settings = next;
  if (JSON.stringify(next) !== JSON.stringify(history[position])) {
    history = [...history.slice(0, position + 1), next];
    position = history.length - 1;
  }
  showSettings();
  refresh();
}

function step(by: -1 | 1): void {
  const target = history[position + by];
  if (editor.hidden || !target) return;
  position += by;
  settings = target;
  // Let the field that has focus follow the change too.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  showSettings();
  refresh();
}

/* Preview */

let rendering: Promise<void> | undefined;
let stale = false;

/** Draw the preview. While one is being made only the newest settings wait, so dragging stays smooth. */
function render(): Promise<void> {
  stale = true;
  rendering ??= (async () => {
    stage.ariaBusy = "true";
    try {
      while (stale) {
        stale = false;
        const mine = photo;
        const { preview, size, scale } = await ask("render", { settings });
        if (mine === photo) show(after, preview, size, scale);
        else preview.close();
      }
    } finally {
      rendering = undefined;
      stage.ariaBusy = "false";
    }
  })();
  return rendering;
}
const refresh = () => void render().catch(sayError);

function show(target: HTMLCanvasElement, image: ImageBitmap, size: Size, scale: number): void {
  target.width = image.width;
  target.height = image.height;
  target.getContext("bitmaprenderer")!.transferFromImageBitmap(image);
  if (target !== after) return;
  stage.style.setProperty("--ratio", String(size.width / size.height));
  // A tiny result is shown at its own size, not stretched.
  stage.style.setProperty("--full", `${size.width}px`);
  find("size").textContent =
    `${size.width} × ${size.height} px` + (scale < 1 ? ", made smaller to fit this browser’s limit" : "");
}

/* Opening a photo */

async function openPhoto(file: Blob, name: string): Promise<void> {
  if (busy) {
    say("Wait for the current job to finish, then open the photo.");
    return;
  }
  if (typeof OffscreenCanvas === "undefined") {
    say("PixelForge needs a newer browser. Update this one, or try Chrome, Edge, Firefox or Safari 17.", true);
    return;
  }
  say("Opening your photo…");
  try {
    const { original, preview } = await ask("open", { file, maxPixels: MAX_PIXELS });
    photo++;
    fileName = name.replace(/\.[^.]*$/, "") || "photo";
    settings = structuredClone(defaults);
    history = [settings];
    position = 0;
    find("found").hidden = true;
    editor.hidden = false;
    choose(current);
    document.documentElement.dataset["editing"] = "";
    show(before, preview, original, 1);
    setCompare(stage, 0);
    showSettings();
    await render();
    say("");
    window.scrollTo(0, 0);
  } catch (error) {
    sayError(error);
  }
}

const fileFrom = (list: FileList | undefined | null) => (list ? [...list].find((f) => f.type.startsWith("image/")) ?? list[0] : undefined);

for (const button of all("[data-open]")) button.addEventListener("click", () => picker.click());
picker.addEventListener("change", () => {
  const file = fileFrom(picker.files);
  if (file) void openPhoto(file, file.name);
  picker.value = "";
});

addEventListener("dragover", (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  document.documentElement.dataset["dropping"] = "";
});
addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) delete document.documentElement.dataset["dropping"];
});
addEventListener("drop", (event) => {
  delete document.documentElement.dataset["dropping"];
  const file = fileFrom(event.dataTransfer?.files);
  if (!file) return;
  event.preventDefault();
  void openPhoto(file, file.name);
});
addEventListener("paste", (event) => {
  const file = fileFrom(event.clipboardData?.files);
  if (file) void openPhoto(file, file.name);
});

for (const button of all<HTMLButtonElement>("[data-sample]")) {
  button.addEventListener("click", async () => {
    try {
      const response = await fetch(button.dataset["sample"]!);
      if (!response.ok) throw new Error("The sample photo did not load. Check your connection and try again.");
      await openPhoto(await response.blob(), "sample.jpg");
    } catch (error) {
      sayError(error);
    }
  });
}

/* Tools */

function choose(tool: ToolId): void {
  current = tool;
  for (const button of all("[data-tool]", editor)) {
    const chosen = button.dataset["tool"] === tool;
    button.setAttribute("aria-pressed", String(chosen));
    if (!chosen) continue;
    // On a phone the tools are one scrolling row. Bring the chosen one to the middle.
    const row = button.closest<HTMLElement>(".tools")!;
    row.scrollLeft = button.offsetLeft - row.offsetLeft - (row.clientWidth - button.offsetWidth) / 2;
  }
  for (const panel of all("[data-panel]", editor)) panel.hidden = panel.dataset["panel"] !== tool;
}
for (const button of all("[data-tool]", editor)) {
  button.addEventListener("click", () => choose(button.dataset["tool"] as ToolId));
}
choose(current);

for (const control of controls) {
  control.addEventListener("input", () => {
    settings = withValue(control);
    showSettings();
    refresh();
  });
  control.addEventListener("change", () => commit(withValue(control)));
}
for (const form of all<HTMLFormElement>("[data-panel]", editor)) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    // Enter in a text field finishes typing, as it would leaving the field.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}
for (const button of all("[data-turn]", editor)) {
  button.addEventListener("click", () => {
    let angle = settings.transform.angle + Number(button.dataset["turn"]);
    if (angle > 180) angle -= 360;
    if (angle < -180) angle += 360;
    commit({ ...settings, transform: { ...settings.transform, angle } });
  });
}
undo.addEventListener("click", () => step(-1));
redo.addEventListener("click", () => step(1));
addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || editor.hidden) return;
  const field = event.target;
  // Text fields have their own undo.
  if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && /text|number/.test(field.type))) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  step(key === "y" || event.shiftKey ? 1 : -1);
});

/* Longer jobs */

async function job(button: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  if (busy) {
    say("Wait for the current job to finish first.");
    return;
  }
  busy = true;
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    sayError(error);
  } finally {
    busy = false;
    button.disabled = false;
    showProgress();
  }
}

async function runModel(group: "cutout" | "colorize", working: string, done: string): Promise<void> {
  const quality = editor.querySelector<HTMLInputElement>("[name=quality]:checked");
  const model = group === "colorize" ? "colorize" : (quality?.value as "cutout-best" | "cutout-quick");
  say("Getting the model ready…");
  await ask("analyse", { model }, (received) => {
    showProgress(received);
    say(received < 1 ? `Downloading the model: ${Math.round(received * 100)}%` : working);
    if (received === 1) showProgress();
  });
  commit({ ...settings, [group]: { ...settings[group], on: true } });
  await render();
  reveal(stage);
  say(done);
}

async function runText(): Promise<void> {
  const languages = all<HTMLInputElement>("[name=language]:checked", editor).map((box) => box.value);
  if (!languages.length) {
    say("Tick at least one language.", true);
    return;
  }
  say("Reading the text…");
  const { file } = await ask("save", { settings, type: "image/png", quality: 100 });
  const words = await readText(file, languages, showProgress);
  find("found").hidden = !words;
  find<HTMLTextAreaElement>("words").value = words;
  say(words ? "Text found. Check it before you use it." : "No text was found in this photo.");
}

for (const button of all<HTMLButtonElement>("[data-run]", editor)) {
  button.addEventListener("click", () =>
    job(button, () => {
      if (button.dataset["run"] === "cutout") return runModel("cutout", "Finding the subject…", "Background removed.");
      if (button.dataset["run"] === "colorize") return runModel("colorize", "Choosing colors…", "Color added.");
      return runText();
    }),
  );
}

find("copy").addEventListener("click", async () => {
  const words = find<HTMLTextAreaElement>("words");
  try {
    await navigator.clipboard.writeText(words.value);
    say("Text copied.");
  } catch {
    words.select();
    say("Press Ctrl+C or ⌘C to copy the selected text.");
  }
});

/* Saving */

const type = saveForm.elements.namedItem("type") as HTMLSelectElement;
const quality = saveForm.elements.namedItem("quality") as HTMLInputElement;
type.addEventListener("change", () => {
  saveForm.querySelector<HTMLElement>(".quality")!.hidden = type.value === "image/png";
});
quality.addEventListener("input", () => (saveForm.querySelector("output")!.value = quality.value));

let saved: Settings | undefined;
saveForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void job(saveForm.querySelector("button")!, async () => {
    say("Making the full-size file…");
    const exported = settings;
    const { file, size } = await ask("save", {
      settings,
      type: type.value as FileType,
      quality: quality.valueAsNumber,
    });
    // Browsers that cannot write a format hand back a PNG instead.
    const extension = file.type.replace("image/", "").replace("jpeg", "jpg");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `${fileName}-pixelforge.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    saved = exported;
    const weight = file.size < 1e6 ? `${Math.ceil(file.size / 1000)} KB` : `${(file.size / 1e6).toFixed(1)} MB`;
    const swapped = file.type === type.value ? "" : " This browser cannot write that type, so it is a PNG.";
    say(`Downloaded: ${size.width} × ${size.height} px, ${weight}.${swapped}`);
  });
});

addEventListener("beforeunload", (event) => {
  if (!editor.hidden && position > 0 && settings !== saved) event.preventDefault();
});
