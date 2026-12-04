import path from "node:path";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { PluginOption } from "vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(rootDir, "src/content");
const productsFilePath = path.resolve(rootDir, "src/data/products.ts");
const homeSettingsFilePath = path.resolve(rootDir, "src/data/home-settings.ts");
const envelopeFilePath = path.resolve(rootDir, "src/newsletter/default-envelope.json");
const envelopeAssetsDir = path.resolve(rootDir, "public/envelope-assets");

type ProductRecord = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  href: string;
  kind: string;
  iconUrl?: string;
  cardBackgroundColor?: string;
  ribbonLabel?: string;
  featuredOnHome?: boolean;
  homeTitle?: string;
  homeSubtitle?: string;
};

type HomeSettingsRecord = {
  signupBackgroundImageUrl?: string;
  signupBackgroundColor?: string;
  signupButtonColor?: string;
  portfolioIconUrl?: string;
  shopBackgroundColor?: string;
};

type CreateNotePayload = {
  title?: string;
  excerpt?: string;
  readTime?: string;
  markdown?: string;
};

function serializeProductsModule(products: ProductRecord[]) {
  const serialized = JSON.stringify(products, null, 2).replace(
    /^(\s*)"([A-Za-z_$][\w$]*)":/gm,
    "$1$2:",
  );

  return `export type Product = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  href: string;
  kind: string;
  iconUrl?: string;
  cardBackgroundColor?: string;
  ribbonLabel?: string;
  featuredOnHome?: boolean;
  homeTitle?: string;
  homeSubtitle?: string;
};

export const products: Product[] = ${serialized};
`;
}

function serializeHomeSettingsModule(settings: HomeSettingsRecord) {
  const serialized = JSON.stringify(settings, null, 2).replace(
    /^(\s*)"([A-Za-z_$][\w$]*)":/gm,
    "$1$2:",
  );

  return `export type HomeSettings = {
  signupBackgroundImageUrl?: string;
  signupBackgroundColor?: string;
  signupButtonColor?: string;
  portfolioIconUrl?: string;
  shopBackgroundColor?: string;
};

export const homeSettings: HomeSettings = ${serialized};
`;
}

async function readRequestBody<T>(req: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function slugifyNoteTitle(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function formatNoteDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** Set when the envelope editor writes the file itself, so the open editor isn't reloaded. */
let lastEnvelopeSave = 0;

function markdownSavePlugin(): PluginOption {
  return {
    name: "markdown-save-plugin",
    handleHotUpdate(ctx) {
      // the editor already has these changes; the page picks them up on the next load
      if (ctx.file === envelopeFilePath && Date.now() - lastEnvelopeSave < 3000) return [];
    },
    configureServer(server) {
      server.middlewares.use("/__save-markdown", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        try {
          const chunks: Buffer[] = [];

          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }

          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            filePath?: string;
            content?: string;
          };

          if (!body.filePath || typeof body.content !== "string") {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          const targetPath = path.resolve(rootDir, body.filePath);
          const relativeToContent = path.relative(contentDir, targetPath);
          const isMarkdownFile = targetPath.endsWith(".md");
          const isInsideContentDir =
            relativeToContent !== "" &&
            !relativeToContent.startsWith("..") &&
            !path.isAbsolute(relativeToContent);

          if (!isMarkdownFile || !isInsideContentDir) {
            res.statusCode = 403;
            res.end("Saving is only allowed for markdown files in src/content");
            return;
          }

          await fs.writeFile(targetPath, body.content, "utf8");

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: false,
              error: error instanceof Error ? error.message : "Unknown save error",
            }),
          );
        }
      });

      server.middlewares.use("/__create-note", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        try {
          const body = await readRequestBody<CreateNotePayload>(req);
          const title = body.title?.trim() || "Untitled";
          const excerpt = body.excerpt?.trim() || "Draft note.";
          const readTime = body.readTime?.trim() || "3 min read";
          const baseSlug = slugifyNoteTitle(title) || "untitled";
          const existingContentFiles = await fs.readdir(contentDir);
          const existingSlugs = existingContentFiles
            .filter((fileName) => fileName.endsWith(".md"))
            .map((fileName) => fileName.replace(/\.md$/, ""));
          let slug = baseSlug;
          let counter = 2;

          while (existingSlugs.includes(slug)) {
            slug = `${baseSlug}-${counter}`;
            counter += 1;
          }

          const markdown =
            body.markdown?.trim() ||
            `---
collection: notes
title: ${title}
excerpt: ${excerpt}
date: ${formatNoteDate(new Date())}
readTime: ${readTime}
---

## ${title}

`;
          const filePath = `src/content/${slug}.md`;
          const targetPath = path.resolve(rootDir, filePath);

          await fs.writeFile(targetPath, `${markdown}\n`, "utf8");

          server.moduleGraph.invalidateAll();

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true, slug }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: false,
              error: error instanceof Error ? error.message : "Unknown create note error",
            }),
          );
        }
      });

      server.middlewares.use("/__save-products", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        try {
          const chunks: Buffer[] = [];

          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }

          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            products?: ProductRecord[];
          };

          if (!Array.isArray(body.products)) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          const sanitizedProducts = body.products.map((product) => ({
            ...product,
            iconUrl: product.iconUrl?.trim() || undefined,
            cardBackgroundColor: product.cardBackgroundColor?.trim() || undefined,
          }));

          await fs.writeFile(productsFilePath, serializeProductsModule(sanitizedProducts), "utf8");

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: false,
              error: error instanceof Error ? error.message : "Unknown save error",
            }),
          );
        }
      });

      // Envelope editor: length and title of a YouTube / Vimeo video (no API keys needed).
      server.middlewares.use("/__video-meta", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        try {
          const link = new URL(req.url ?? "", "http://x").searchParams.get("url") ?? "";
          const yt =
            /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i.exec(
              link,
            )?.[1];
          const vimeo = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(link)?.[1];
          let duration: number | undefined;
          let title: string | undefined;
          if (yt) {
            const page = await fetch(`https://www.youtube.com/watch?v=${yt}&hl=ru`, {
              headers: {
                "Accept-Language": "ru,en;q=0.8",
                Cookie: "CONSENT=YES+1; SOCS=CAI",
                "User-Agent":
                  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
              },
            }).then((r) => r.text());
            const secs = /"lengthSeconds":"(\d+)"/.exec(page)?.[1];
            const iso = /itemprop="duration" content="PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"/.exec(
              page,
            );
            if (secs) duration = Number(secs);
            else if (iso) duration = (+(iso[1] ?? 0) * 60 + +(iso[2] ?? 0)) * 60 + +(iso[3] ?? 0);
            const o = await fetch(
              `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt}`)}`,
            )
              .then((r) => (r.ok ? (r.json() as Promise<{ title?: string }>) : null))
              .catch(() => null);
            title = o?.title;
          } else if (vimeo) {
            const o = await fetch(
              `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${vimeo}`)}`,
            ).then((r) =>
              r.ok ? (r.json() as Promise<{ title?: string; duration?: number }>) : null,
            );
            duration = o?.duration;
            title = o?.title;
          }
          res.end(JSON.stringify({ ok: true, duration, title }));
        } catch (error) {
          res.end(JSON.stringify({ ok: false, error: String(error) }));
        }
      });

      // Envelope editor: writes the envelope JSON and its uploaded images into the project.
      server.middlewares.use("/__save-envelope", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        try {
          const body = await readRequestBody<{
            scene?: {
              version?: number;
              items?: { image?: string; pics?: { image?: string }[] }[];
              envelope?: { sealImage?: string };
            };
            assets?: Record<string, string>;
          }>(req);
          const scene = body.scene;

          if (!scene || scene.version !== 2 || !Array.isArray(scene.items)) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: "Invalid envelope" }));
            return;
          }

          const extensions: Record<string, string> = {
            png: "png",
            jpeg: "jpg",
            webp: "webp",
            gif: "gif",
          };
          const written = new Map<string, string>();
          await fs.mkdir(envelopeAssetsDir, { recursive: true });

          for (const [id, dataUrl] of Object.entries(body.assets ?? {})) {
            const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(
              dataUrl,
            );
            if (!/^[a-z0-9-]{1,64}$/.test(id) || !match) continue;
            const fileName = `${id}.${extensions[match[1]]}`;
            await fs.writeFile(
              path.join(envelopeAssetsDir, fileName),
              Buffer.from(match[2], "base64"),
            );
            written.set(`asset:${id}`, `/envelope-assets/${fileName}`);
          }

          const seal = { image: scene.envelope?.sealImage };
          const pics = scene.items.flatMap((i) => i.pics ?? []);
          for (const item of [...scene.items, ...pics, seal]) {
            if (item.image && written.has(item.image)) item.image = written.get(item.image);
            else if (item.image?.startsWith("asset:")) delete item.image;
          }
          // a placed picture without a file is dropped
          for (const item of scene.items)
            if (item.pics) item.pics = item.pics.filter((p) => p.image);
          if (scene.envelope) scene.envelope.sealImage = seal.image;

          lastEnvelopeSave = Date.now();
          await fs.writeFile(envelopeFilePath, `${JSON.stringify(scene, null, 2)}\n`, "utf8");

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true, scene }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: false,
              error: error instanceof Error ? error.message : "Unknown save error",
            }),
          );
        }
      });

      server.middlewares.use("/__save-home-settings", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        try {
          const chunks: Buffer[] = [];

          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }

          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            signupBackgroundImageUrl?: string;
            signupBackgroundColor?: string;
            signupButtonColor?: string;
            portfolioIconUrl?: string;
            shopBackgroundColor?: string;
          };

          if (
            typeof body.signupBackgroundImageUrl !== "string" &&
            typeof body.signupBackgroundImageUrl !== "undefined"
          ) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          if (
            typeof body.signupBackgroundColor !== "string" &&
            typeof body.signupBackgroundColor !== "undefined"
          ) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          if (
            typeof body.signupButtonColor !== "string" &&
            typeof body.signupButtonColor !== "undefined"
          ) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          if (
            typeof body.portfolioIconUrl !== "string" &&
            typeof body.portfolioIconUrl !== "undefined"
          ) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          if (
            typeof body.shopBackgroundColor !== "string" &&
            typeof body.shopBackgroundColor !== "undefined"
          ) {
            res.statusCode = 400;
            res.end("Invalid payload");
            return;
          }

          const sanitizedSettings: HomeSettingsRecord = {
            signupBackgroundImageUrl: body.signupBackgroundImageUrl?.trim() || undefined,
            signupBackgroundColor: body.signupBackgroundColor?.trim() || undefined,
            signupButtonColor: body.signupButtonColor?.trim() || undefined,
            portfolioIconUrl: body.portfolioIconUrl?.trim() || undefined,
            shopBackgroundColor: body.shopBackgroundColor?.trim() || undefined,
          };

          await fs.writeFile(
            homeSettingsFilePath,
            serializeHomeSettingsModule(sanitizedSettings),
            "utf8",
          );

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true }));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: false,
              error: error instanceof Error ? error.message : "Unknown save error",
            }),
          );
        }
      });
    },
  };
}

/** Umami Cloud visit stats: added to every page of the production build (never in dev). */
const UMAMI_WEBSITE_ID = "bf370eb5-7801-42a8-a45e-2fb44a549bf4";
function umamiPlugin(): PluginOption {
  return {
    name: "umami-analytics",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "script",
        attrs: {
          defer: true,
          src: "https://cloud.umami.is/script.js",
          "data-website-id": UMAMI_WEBSITE_ID,
        },
        injectTo: "head",
      },
    ],
  };
}

// Notes live only inside the main app's router. Opening /notes/ straight from
// the server (a link from /mail/, a refresh, a shared link) needs a real file
// there, or the host answers "Not Found": copy the app's page to each notes URL.
function notesPagesPlugin(): PluginOption {
  return {
    name: "notes-pages",
    apply: "build",
    async closeBundle() {
      const dist = path.resolve(rootDir, "dist");
      const page = await fs.readFile(path.join(dist, "index.html"), "utf8");
      const slugs = (await fs.readdir(path.resolve(rootDir, "src/content")))
        .filter((f) => f.endsWith(".md"))
        .map((f) => f.replace(/\.md$/, ""));
      for (const dir of ["notes", ...slugs.map((s) => `notes/${s}`)]) {
        await fs.mkdir(path.join(dist, dir), { recursive: true });
        await fs.writeFile(path.join(dist, dir, "index.html"), page);
      }
    },
  };
}

// the current issue's name, for the nav's "new letter" badge
function newsletterIssue() {
  try {
    const env = JSON.parse(
      readFileSync(path.resolve(rootDir, "src/newsletter/default-envelope.json"), "utf8"),
    );
    return String(env.issue || env.title || "");
  } catch {
    return "";
  }
}

export default defineConfig({
  define: { __NEWSLETTER_ISSUE__: JSON.stringify(newsletterIssue()) },
  plugins: [
    react(),
    tailwindcss(),
    tsconfigPaths(),
    markdownSavePlugin(),
    umamiPlugin(),
    notesPagesPlugin(),
  ],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(rootDir, "index.html"),
        artistKit: path.resolve(rootDir, "artist-kit/index.html"),
        gamedevArtistBundle: path.resolve(rootDir, "bundles/gamedev-artist/index.html"),
        bookGameArtGuidebook: path.resolve(rootDir, "books/game-art-guidebook/index.html"),
        artistPathInGamedev: path.resolve(rootDir, "courses/artist-path-in-gamedev/index.html"),
        privacyPolicy: path.resolve(rootDir, "privacy-policy/index.html"),
        shop: path.resolve(rootDir, "shop/index.html"),
        live: path.resolve(rootDir, "live/index.html"),
        mail: path.resolve(rootDir, "mail/index.html"),
        signup: path.resolve(rootDir, "signup/index.html"),
        newsletterThanks: path.resolve(rootDir, "newsletter-thanks/index.html"),
        termsOfService: path.resolve(rootDir, "terms-of-service/index.html"),
        newsletter: path.resolve(rootDir, "newsletter/index.html"),
      },
    },
  },
});
