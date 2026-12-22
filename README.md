# Hdpeduct Website

Vite-built frontend with Supabase providing shared catalogue/site data and administrator authentication. Public browsing needs only static hosting; admin picture uploads additionally need the small PHP endpoint included in `public/api/` (for example on Hostinger, where your 20 GB file storage lives). Supabase stores database references only, never image bytes. The whole site (markup, styles, and application logic) lives in `index.html`; `utils/supabase.ts` creates the Supabase client.

## Site overview

**Design — "Engineering Dossier":** warm drafting-paper theme (light by default) with a dark blueprint mode, ink typography (Archivo), mono spec labels (IBM Plex Mono), safety orange accents, hard offset shadows, a drafting-sheet page frame, and a **scroll gauge** — a ruler on the right frame edge whose carriage shows live scroll percentage and can be dragged/clicked to jump. The theme toggle in the header is **persisted in `localStorage` (`hdpeduct-theme`)** and re-applied before first paint, so reloads and return visits keep the visitor's choice.

**Sections, in order:**

1. **Hero slider** — auto-advancing slides (arrows, dots, counter) with a fixed-size title box (3 lines) and fixed-height visual card, so switching slides never shifts the layout below.
2. **01 · Product Classification** — category grid. Each category shows its own line icon matched to its title (microduct bundle, stacked miniducts, main pipe, wrench, warning triangle, hex nut accessories, rope coil, spacer grid, signal tower, corrugated wave); an admin-set image URL overrides the icon.
3. **02 · Product Catalogue** — sidebar search + category filter with counts, and products inside a **fixed-height scroll box** (740px desktop / 680px tablet / 600px mobile; 3 per row on desktop, 2 on smaller screens) so browsing products never lengthens the page. Every product name/description gets a uniform 2-line box. Details opens a spec modal; Inquire pre-fills the contact form.
4. **03 · Collaborative Network** — partner ledger rows.
5. **04 · About / Our Story** — dark chapter with drop-cap story, orange plate, and values grid.
6. **05 · Blog / Project Journal** — compact cards (date · category, title, short description, status chip: Upcoming/Ongoing/Completed/Announcement, "Read more" expander). Managed from the admin **Blog Posts** tab.
7. **Footer** — ink colophon with oversized outlined wordmark.

The hazard-striped ticker, scroll-reveal animations, back-to-top button, and the left revision rail (live `section · %` readout) run throughout. The site is fully responsive (verified at 390/360/768px): grids collapse gracefully, the catalogue box scrolls internally, and tables/tabs scroll inside their own containers on mobile.

**Header:** top bar with email, WhatsApp number (orange square WhatsApp-style icon linking to `wa.me`), and location; main nav with Home, Products dropdown (all classifications), About Us, Blog, Contact.

**Logos:** `Images/hdpeduct-logo-woven.svg` (header/footer brand mark), `Images/hdpeduct-logo.svg` (favicon), and the original `Images/logo.png` kept as fallback/product placeholder.

## Configure Supabase

1. In your Supabase project, open **Project Settings → API** and copy the project URL and **publishable** key. Never use a secret or `service_role` key in this frontend.
2. Copy `.env.example` to `.env.local` and set:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

   These are build-time values. The publishable key is delivered to the browser and is not a secret; secure data writes with Supabase Auth and the supplied row-level security policies. Do not commit `.env.local`.
3. In the Supabase SQL Editor, run the migrations **in order**:
   - [`supabase/migrations/20261110000000_site_data.sql`](./supabase/migrations/20261110000000_site_data.sql) — base tables (`products`, `categories`, `partners`, `hero_slides`, `sales_settings`, `cloudinary_settings`, `admin_users`) with public-read / admin-write RLS.
   - [`supabase/migrations/20261204000000_network_category_metadata.sql`](./supabase/migrations/20261204000000_network_category_metadata.sql) — adds `categories.image`, `partners.role`, `partners.link`.
   - [`supabase/migrations/20261206120000_blog_posts.sql`](./supabase/migrations/20261206120000_blog_posts.sql) — creates the `blog_posts` table so blog posts sync to the database.

   The frontend tolerates the optional columns/table being absent (it probes for them): category images, partner role/link, and blog DB sync simply stay local until their migrations are applied.
4. To populate an empty products table with the site's starter catalogue, run [`supabase/seed.sql`](./supabase/seed.sql) in the SQL Editor. It supports both the legacy flat product columns and the JSON-backed schema, and leaves existing product IDs unchanged.
5. In **Authentication → Users**, create the administrator account (current admin email: `admin@hdpeduct.com`) with a **strong password**, then register it in the admin allowlist:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'admin@hdpeduct.com'
   on conflict do nothing;
   ```

   Only users in `admin_users` can change products or site content. Visitors can read the public catalogue and site content. Successful edits sync to Supabase and appear for all visitors after a refresh.
6. Install dependencies and run the local development server:

   ```powershell
   npm install
   npm run dev
   ```

## Admin dashboard

Sign in from the **Admin** button in the header (Supabase Auth email + password; the account must also exist in `admin_users`). Tabs:

- **All Products** — product table with edit/delete and hero-slide toggle.
- **Classifications** — add/edit/remove categories with optional image URL. Renaming a category reassigns its products; changes update the Products dropdown, classification grid, catalogue sidebar, and product-form dropdown immediately and sync to Supabase.
- **Collaborative Network** — partner entries (name, relationship, comment, link).
- **Hero Slides** — homepage banner slides (also manageable by featuring a product).
- **Blog Posts** — write/edit/delete posts (title, status, category, date, image URL, content) for the public Blog section.
- **Add / Edit Form** — product editor with image upload (resized in the browser, then saved to your external file storage) or an existing image URL/file path, category select, and "feature in homepage carousel" option.

Data behaviour:

- On load, shared content is read from Supabase (`products`, `categories`, `partners`, `hero_slides`, `sales_settings`, `cloudinary_settings`, and `blog_posts` when available). Saves are queued so overlapping edits cannot resurrect deleted rows.
- If Supabase is unreachable or a table is empty/missing, the site falls back to built-in starter data plus browser `localStorage` copies (`hdpeduct-products`, `hdpeduct-categories`, `hdpeduct-partners`, `hdpeduct-hero-slides`, `hdpeduct-blog-posts`). Changes made without a signed-in admin stay on that device only and show a "saved on this device only" toast.
- Product, category, blog, and hero images are stored as references only: either a site-relative path such as `/catalogue-images/name.webp` returned by the upload endpoint, or an https URL. Embedded `data:` image bytes are rejected before records are written to Supabase or `localStorage`. `sales_settings` / `cloudinary_settings` rows are loaded and preserved on sync; edit them in the Supabase Table Editor if needed.

## Admin image file storage

Admin-uploaded catalogue images are written to the host's filesystem under `catalogue-images/`. The browser resizes uploads to WebP (max 800 px, quality 0.85), sends the binary file to `/api/catalogue-image.php`, and receives a path such as `/catalogue-images/product-123.webp`. That path — not the image data — is what gets saved in Supabase and `localStorage`.

`public/api/catalogue-image.php` is the production endpoint for PHP-capable hosting such as Hostinger. It verifies the signed-in Supabase admin access token, checks the account email against an allowlist, accepts only WebP/PNG/JPEG up to 8 MB, and writes into `catalogue-images/`. `public/api/catalogue-config.php` contains only public Supabase values and defaults; override them with host environment variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ADMIN_EMAILS`) where supported.

Deploy **both** `dist/api/` and `dist/catalogue-images/` with the site. Keep `catalogue-images/.htaccess` in place (no directory listing, no executable scripts, only image files); uploaded images themselves are intentionally gitignored. A purely static host such as Render's static site service cannot run the PHP endpoint — on that host, use "Paste Existing Image URL / File Path" and upload files manually, or deploy the PHP endpoint on the Hostinger account that has the 20 GB storage.

`vite.config.js` includes an equivalent local middleware for `npm run dev` and `npm run preview`, so the same storage flow works locally without PHP.

## Build and static hosting

Run `npm run build` to generate `dist/`, then deploy that folder (or the repo) to a static host. Vite uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the build environment when provided, and otherwise falls back to the public values in `.env.example`. The values are embedded into the browser bundle at build time; rebuilding is required after changing them. `esbuild` is pinned to `0.28.1` in `package.json` (also via `overrides`), and Vite is configured with `esnext` targets for both production builds and dev dependency pre-bundling so that version transpiles cleanly.

For a Render Web Service, set the build command to `npm ci && npm run build` and the start command to `npm start`. The included [`render.yaml`](./render.yaml) configures those commands for Blueprint-based deployments. If the service exists, update its **Settings → Build & Deploy → Start Command** to `npm start` and redeploy; changing the YAML alone does not update an existing service's dashboard settings. The start script (`utils/preview-server.js`) serves the built site on Render's `PORT`; do not use bare `npm run` as the start command because it only lists scripts and exits.

Products and images from the previous browser-only version are not migrated automatically. Before switching, export the site data from the old version and import it after Supabase is configured and an administrator is signed in.

## Repository files

- `index.html` — the entire site (markup, CSS design layers, application and admin JavaScript).
- `utils/supabase.ts` — Supabase client from `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`.
- `utils/preview-server.js` — production static server used by `npm start`.
- `Images/` — logo files (`logo.png` original, `hdpeduct-logo-woven.svg` brand mark, `hdpeduct-logo.svg` favicon/mark).
- `supabase/migrations/` — ordered SQL migrations (base schema, category/partner metadata, blog posts).
- `supabase/seed.sql` — starter catalogue seed.
- `public/api/` — production PHP upload endpoint and its public configuration; `public/catalogue-images/` — uploaded image storage (gitignored except `.htaccess`/`.gitkeep`); `public/admin/dashboard.html` — admin-only markup injected into `/admin/`.
- `data/seo-catalogue.json` — static SEO catalogue and project journal used to prerender clean product, category, blog, About, and Contact pages.
- `utils/generate-seo-pages.js` — build-time generator for prerendered HTML pages, JSON-LD, and `sitemap.xml`.
- `vite.config.js`, `render.yaml`, `.env.example` — build/host configuration.

## Security notes

- The Supabase publishable key is public by design. Never include a `service_role`/secret key in frontend code or in any `VITE_`-prefixed environment variable.
- Apply all SQL migrations and add only trusted Auth user UUIDs to `admin_users`. Row-level security lets anyone read the public website data but limits writes to authorized accounts.
- Use a strong, unique admin password (do not reuse sample/test passwords), and rotate it if it was ever shared.
- The upload endpoint re-verifies the Supabase access token and email allowlist; keep `catalogue-images/` non-executable and review uploaded files periodically. The Supabase values in `public/api/catalogue-config.php` are publishable values only — never add a `service_role` key there.
- Cloudinary unsigned upload presets are public. Restrict allowed formats, size, and folder in Cloudinary; do not put an API secret in this site.
- Contact and product inquiry forms send directly from the browser through EmailJS to `info@hdpeduct.net` with `hdpepipe10@gmail.com` copied, using `{{email}}` as Reply-To, and fall back to a Gmail compose link only if EmailJS is unavailable/fails. No auto-reply is configured; the top-bar phone number links to WhatsApp (`wa.me`).

## SEO pages and admin route

`npm run build` prerenders crawlable HTML for every catalogued product, category, blog post, plus `/about/`, `/contact/`, and `/admin/`, and writes `dist/sitemap.xml` from `data/seo-catalogue.json` (canonical domain `https://hdpeducts.com`). `public/robots.txt` disallows `/admin` and `/api/`, and `/admin/` carries `<meta name="robots" content="noindex, nofollow">`. The public homepage seeds category, product, partner, and blog cards in raw HTML so crawlers see product names and descriptions without executing JavaScript; the header **Admin** button links to `/admin/`, keeping admin markup off the crawlable homepage.
