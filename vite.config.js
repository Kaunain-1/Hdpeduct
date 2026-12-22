import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import { generateSeoPages } from "./utils/generate-seo-pages.js";

const staticDirectories = ["Images", "assets"];

function parseEnvDefaults(source) {
  const values = {};
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2];
    values[match[1]] = value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")
      ? value.slice(1, -1)
      : value;
  }
  return values;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_EXTENSIONS = {
  "image/webp": ".webp",
  "image/png": ".png",
  "image/jpeg": ".jpg"
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function detectImageExtension(buffer) {
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  if (buffer.toString("hex", 0, 8) === "89504e470d0a1a0a") return ".png";
  if (buffer.toString("hex", 0, 3) === "ffd8ff") return ".jpg";
  return "";
}

// Local equivalent of public/api/catalogue-image.php so `npm run dev` and
// `npm run preview` use the same storage flow as Hostinger production.
function catalogueUploadMiddleware(directory) {
  return async (req, res, next) => {
    const pathname = (req.url || "").split("?")[0];
    if (pathname !== "/api/catalogue-image" && pathname !== "/api/catalogue-image.php") return next();
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required." });

    const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const expectedExtension = IMAGE_EXTENSIONS[contentType];
    if (!expectedExtension) {
      return sendJson(res, 415, { error: "Only WebP, PNG and JPEG images are accepted." });
    }

    const chunks = [];
    let total = 0;
    try {
      for await (const chunk of req) {
        total += chunk.length;
        if (total > MAX_IMAGE_BYTES) {
          return sendJson(res, 413, { error: "Image is too large (maximum 8 MB)." });
        }
        chunks.push(chunk);
      }
    } catch (_) {
      return sendJson(res, 400, { error: "Could not read the uploaded image." });
    }

    const buffer = Buffer.concat(chunks);
    if (buffer.length < 32 || detectImageExtension(buffer) !== expectedExtension) {
      return sendJson(res, 415, { error: "File content does not match the upload type." });
    }

    const base = String(req.headers["x-file-name"] || "catalogue-image")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28) || "catalogue-image";
    const filename = `${base}-${Date.now()}-${randomUUID().slice(0, 8)}${expectedExtension}`;

    try {
      await mkdir(directory, { recursive: true });
      await writeFile(resolve(directory, filename), buffer);
    } catch (error) {
      console.error("Catalogue image upload failed:", error);
      return sendJson(res, 500, { error: "Could not save the uploaded image." });
    }

    return sendJson(res, 200, {
      url: `/catalogue-images/${filename}`,
      name: filename,
      size: buffer.length
    });
  };
}

export default defineConfig(async ({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), "VITE_");
  const exampleEnv = parseEnvDefaults(await readFile(resolve(process.cwd(), ".env.example"), "utf8"));
  const getPublicConfig = (name, fallback) =>
    process.env[name] || fileEnv[name] || exampleEnv[name] || fallback || "";
  const renderHostname = process.env.RENDER_EXTERNAL_HOSTNAME || "hdpeduct-w8oa.onrender.com";

  return {
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(getPublicConfig(
        "VITE_SUPABASE_URL",
        "https://rndqgrlxrqbkgxeupbev.supabase.co"
      )),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(getPublicConfig(
        "VITE_SUPABASE_PUBLISHABLE_KEY",
        "sb_publishable_HybFTf2rPqZ2_9X8XsoRlA_siI6nrqi"
      ))
    },
    preview: {
      allowedHosts: [renderHostname]
    },
    publicDir: "public",
    // esbuild 0.28.1 does not need to down-level modern syntax here; all
    // evergreen browsers targeted by this site support it natively. The dev
    // dependency pre-bundler has its own target, so set it explicitly too.
    build: { target: "esnext" },
    optimizeDeps: { esbuildOptions: { target: "esnext" } },
    plugins: [{
      name: "copy-static-site-directories",
      configureServer(server) {
        server.middlewares.use(catalogueUploadMiddleware(resolve(process.cwd(), "public", "catalogue-images")));
      },
      configurePreviewServer(server) {
        server.middlewares.use(catalogueUploadMiddleware(resolve(process.cwd(), "dist", "catalogue-images")));
      },
      async closeBundle() {
        for (const directory of staticDirectories) {
          const source = resolve(process.cwd(), directory);
          const destination = resolve(process.cwd(), "dist", directory);
          try {
            await mkdir(destination, { recursive: true });
            await cp(source, destination, { recursive: true, force: true });
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
        await generateSeoPages(resolve(process.cwd(), "dist"));
      }
    }]
  };
});
