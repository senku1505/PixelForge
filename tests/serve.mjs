// Serve dist/ the way Vercel does, with the headers and clean URLs from vercel.json.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const root = new URL("../dist", import.meta.url).pathname;
const { headers } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".xml": "application/xml",
  ".txt": "text/plain", ".woff2": "font/woff2",
};

createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") return response.writeHead(405).end();
  const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
  for (const rule of headers) {
    if (new RegExp(`^${rule.source}$`).test(path)) for (const { key, value } of rule.headers) response.setHeader(key, value);
  }
  const file = [path === "/" ? "/index.html" : path, `${path}.html`]
    .map((name) => join(root, name))
    .find((name) => existsSync(name) && statSync(name).isFile());
  const found = file ?? join(root, "404.html");
  response.setHeader("Content-Type", types[extname(found)] ?? "application/octet-stream");
  response.setHeader("Content-Length", statSync(found).size);
  response.writeHead(file ? 200 : 404);
  createReadStream(found).pipe(response);
}).listen(4173, () => console.log("http://localhost:4173"));
