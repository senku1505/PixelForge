import type { APIRoute } from "astro";
import { tools } from "../tools";

export const GET: APIRoute = ({ site }) => {
  const pages = ["/", ...tools.map(({ slug }) => `/${slug}`), "/privacy"];
  const urls = pages.map((page) => `<url><loc>${new URL(page, site).href}</loc></url>`).join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
