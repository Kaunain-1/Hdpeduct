import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

const slugify = value => String(value || "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "")
  .slice(0, 70)
  .replace(/-+$/g, "");

function absoluteAssets(markup, domain) {
  return markup
    .replace(/\bhref="#/g, `href="${domain}/#`)
    .replace(/\bhref="\/admin\/"/g, `href="${domain}/admin/"`)
    .replace(/\bhref="javascript:void\(0\)" class="open-contact-trigger"/g,
      `href="${domain}/?inquire=General%20Inquiry#catalog"`)
    .replace(/\bsrc="(Images|assets)\//g, `src="${domain}/$1/`)
    .replace(/\bsrc='(Images|assets)\//g, `src='${domain}/$1/`)
    .replace(/this\.src='(Images|assets)\//g, `this.src='${domain}/$1/`)
    .replace(/this\.src="(Images|assets)\//g, `this.src="${domain}/$1/"`)
    .replace(new RegExp(`<a href="${domain.replace(/\./g, "\\.")}/#catalog" class="footer-cat-link" data-cat="([^"]+)">`, "g"),
      (_, category) => `<a href="${domain}/products/${slugify(category)}/" class="footer-cat-link" data-cat="${escapeHTML(category)}">`)
    .replace(new RegExp(`<a href="${domain.replace(/\./g, "\\.")}/#about">About Us</a>`, "g"),
      `<a href="${domain}/about/">About Us</a>`)
    .replace(new RegExp(`<a href="${domain.replace(/\./g, "\\.")}/\\?inquire=General%20Inquiry#catalog">Contact</a>`, "g"),
      `<a href="${domain}/contact/">Contact</a>`);
}

function extractSharedChrome(builtHtml, domain) {
  const styles = [...builtHtml.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)]
    .map(match => match[0]).join("\n");
  const fontLinks = [...builtHtml.matchAll(/<(?:link|preconnect)\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/gi)]
    .map(match => match[0]).join("\n  ");
  const favicon = builtHtml.match(/<link rel="icon"[^>]*>/i)?.[0] || "";

  const topbarStart = builtHtml.indexOf('<div class="topbar">');
  const headerEnd = builtHtml.indexOf("</header>", topbarStart) + "</header>".length;
  const header = absoluteAssets(builtHtml.slice(topbarStart, headerEnd), domain);

  const footerStart = builtHtml.indexOf('<footer class="site-footer">');
  const footerEnd = builtHtml.indexOf("</footer>", footerStart) + "</footer>".length;
  const footer = absoluteAssets(builtHtml.slice(footerStart, footerEnd), domain);

  return { styles, fontLinks, favicon, header, footer };
}

function pageShell({ chrome, domain, title, description, canonical, jsonLd, content, robots = "index, follow, max-image-preview:large" }) {
  const ld = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#efece4">
  <meta name="robots" content="${robots}">
  <title>${escapeHTML(title)}</title>
  <meta name="description" content="${escapeHTML(description)}">
  <meta name="author" content="Hdpeduct">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Hdpeduct">
  <meta property="og:locale" content="en_US">
  <meta property="og:title" content="${escapeHTML(title)}">
  <meta property="og:description" content="${escapeHTML(description)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${domain}/Images/logo.png">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escapeHTML(title)}">
  <meta name="twitter:description" content="${escapeHTML(description)}">
  <meta name="twitter:image" content="${domain}/Images/logo.png">
  ${chrome.favicon}
  ${chrome.fontLinks}
  ${chrome.styles}
  ${ld.map(node => `  <script type="application/ld+json">\n${JSON.stringify(node, null, 2)}\n  </script>`).join("\n")}
</head>
<body data-theme="light">
  ${chrome.header}
  <main>
${content}
  </main>
  ${chrome.footer}
</body>
</html>
`;
}

function breadcrumb(items, domain) {
  return `    <nav aria-label="Breadcrumb" class="container" style="padding-top:34px; font-size:12px; color:var(--text-muted);">
      <a href="${domain}/" style="color:inherit;">Home</a>
      ${items.map(item => ` &rsaquo; ${item.url ? `<a href="${item.url}" style="color:inherit;">${escapeHTML(item.name)}</a>` : `<span>${escapeHTML(item.name)}</span>`}`).join("")}
    </nav>`;
}

function ctaBox(domain, productName) {
  const inquire = `${domain}/?inquire=${encodeURIComponent(productName || "General Inquiry")}#catalog`;
  return `    <section class="container" style="margin-top:52px; padding:34px; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--bg-card);">
      <span class="eyebrow" style="color:var(--accent); font-weight:700; font-size:12px; letter-spacing:0.14em; text-transform:uppercase;">Request Specifications</span>
      <h2 style="font-size:clamp(24px,3vw,34px); margin:10px 0;">Need pricing or technical data for ${escapeHTML(productName || "our HDPE solutions")}?</h2>
      <p style="color:var(--text-muted); max-width:680px; margin-bottom:22px;">Our engineering sales team in Riyadh can advise on sizes, SDR ratings, quantities, and delivery schedules for telecom, utility, and civil infrastructure projects across Saudi Arabia and the GCC.</p>
      <div style="display:flex; flex-wrap:wrap; gap:12px;">
        <a class="btn btn-accent" href="${inquire}">Send Inquiry &rarr;</a>
        <a class="btn btn-outline" href="https://wa.me/966553584598" target="_blank" rel="noopener noreferrer">WhatsApp +966 55 358 4598</a>
        <a class="btn btn-outline" href="mailto:info@hdpeduct.net?subject=${encodeURIComponent(`Inquiry: ${productName || "HDPE Pipes & Ducts"}`)}">info@hdpeduct.net</a>
      </div>
    </section>`;
}

function productCard(product, domain, productSlug) {
  const url = `${domain}/products/${productSlug}/`;
  return `          <article class="product-card">
            <div class="product-thumb">
              <img loading="lazy" decoding="async" src="${domain}/Images/logo.png" alt="${escapeHTML(product.name)}" width="320" height="240">
            </div>
            <div class="product-info">
              <span class="product-category-label">${escapeHTML(product.category)}</span>
              <h3><a href="${url}" style="color:inherit; text-decoration:none;">${escapeHTML(product.name)}</a></h3>
              <p>${escapeHTML(product.description)}</p>
              <div class="product-card-actions">
                <a class="btn btn-outline" href="${url}">Details &rarr;</a>
                <a class="btn btn-primary" href="${domain}/?inquire=${encodeURIComponent(product.name)}#catalog">Inquire</a>
              </div>
            </div>
          </article>`;
}

export async function generateSeoPages(distDir) {
  const catalogue = JSON.parse(await readFile(resolve(root, "data/seo-catalogue.json"), "utf8"));
  const domain = catalogue.domain.replace(/\/+$/, "");
  const builtHtml = await readFile(resolve(distDir, "index.html"), "utf8");
  const chrome = extractSharedChrome(builtHtml, domain);

  const catSlug = name => slugify(name);
  const prodSlug = product => slugify(product.name);
  const postSlug = post => slugify(post.title);

  const today = new Date().toISOString().slice(0, 10);
  const sitemapUrls = [{ loc: `${domain}/`, priority: "1.0" }];

  // Category pages (/products/<category>/)
  for (const category of catalogue.categories) {
    const slug = catSlug(category);
    const url = `${domain}/products/${slug}/`;
    const items = catalogue.products.filter(p => p.category === category);
    sitemapUrls.push({ loc: url, priority: "0.8" });

    const title = `${category} | HDPE Pipes & Ducts in Saudi Arabia | Hdpeduct`;
    const description = `Explore Hdpeduct ${category}: HDPE pipes, ducts, microducts and conduit accessories for telecom, fiber and utility networks across Saudi Arabia and the GCC. Request specifications and pricing.`;
    const content = `${breadcrumb([{ name: "Products", url: `${domain}/#catalog` }, { name: category }], domain)}
    <section class="container" style="padding-top:38px;">
      <div class="section-header">
        <span class="eyebrow">Product Classification</span>
        <h1>${escapeHTML(category)}</h1>
        <p>${items.length} Hdpeduct ${escapeHTML(category.toLowerCase())} solutions engineered to ISO/DIN standards for Saudi Arabian and GCC infrastructure projects.</p>
      </div>
      <div class="products-grid">
${items.map(p => productCard(p, domain, prodSlug(p))).join("\n")}
      </div>
      ${ctaBox(domain, category)}
    </section>`;

    const jsonLd = [
      {
        "@context": "https://schema.org", "@type": "CollectionPage",
        "@id": `${url}#webpage`, "url": url, "name": title, "description": description,
        "isPartOf": { "@id": `${domain}/#website` }
      },
      {
        "@context": "https://schema.org", "@type": "ItemList",
        "name": `${category} Products`, "numberOfItems": items.length,
        "itemListElement": items.map((p, index) => ({
          "@type": "ListItem", "position": index + 1, "name": p.name,
          "url": `${domain}/products/${prodSlug(p)}/`
        }))
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": `${domain}/` },
          { "@type": "ListItem", "position": 2, "name": "Products", "item": `${domain}/#catalog` },
          { "@type": "ListItem", "position": 3, "name": category, "item": url }
        ]
      }
    ];
    const target = resolve(distDir, "products", slug, "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, pageShell({ chrome, domain, title, description, canonical: url, jsonLd, content }), "utf8");
  }

  // Product pages (/products/<product>/)
  for (const product of catalogue.products) {
    const slug = prodSlug(product);
    const url = `${domain}/products/${slug}/`;
    const catUrl = `${domain}/products/${catSlug(product.category)}/`;
    sitemapUrls.push({ loc: url, priority: "0.7" });

    const title = `${product.name} | ${product.category} | Hdpeduct`;
    const description = `${product.description} Hdpeduct supplies ${product.name} for telecom and utility infrastructure across Saudi Arabia and the GCC. Request specifications and quotation.`;
    const related = catalogue.products.filter(p => p.category === product.category && p.id !== product.id).slice(0, 4);
    const content = `${breadcrumb([
      { name: "Products", url: `${domain}/#catalog` },
      { name: product.category, url: catUrl },
      { name: product.name }
    ], domain)}
    <section class="container" style="padding-top:38px;">
      <div class="about-grid" style="align-items:start;">
        <div class="about-text">
          <span class="eyebrow" style="color:var(--accent); font-weight:700; font-size:12px; letter-spacing:0.12em; text-transform:uppercase;">Hdpeduct Product</span>
          <h1 style="font-size:clamp(28px,3.6vw,42px); line-height:1.2;">${escapeHTML(product.name)}</h1>
          <p style="font-size:16px; line-height:1.7;">${escapeHTML(product.description)}</p>
          <dl style="display:grid; grid-template-columns:auto 1fr; gap:10px 20px; margin-top:26px; font-size:14px;">
            <dt style="color:var(--text-muted);">Classification</dt><dd><a href="${catUrl}" style="color:var(--primary);">${escapeHTML(product.category)}</a></dd>
            <dt style="color:var(--text-muted);">Standards</dt><dd>ISO / DIN / SDR compliant HDPE solutions</dd>
            <dt style="color:var(--text-muted);">Supply Region</dt><dd>Riyadh, Saudi Arabia &amp; GCC</dd>
            <dt style="color:var(--text-muted);">Product Reference</dt><dd>${escapeHTML(product.id.toUpperCase())}</dd>
          </dl>
          <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:28px;">
            <a class="btn btn-accent" href="${domain}/?inquire=${encodeURIComponent(product.name)}#catalog">Request Quotation &rarr;</a>
            <a class="btn btn-outline" href="${domain}/#catalog">Browse Full Catalogue</a>
          </div>
        </div>
        <div class="about-banner" style="display:flex; align-items:center; justify-content:center; min-height:280px;">
          <img src="${domain}/Images/logo.png" alt="${escapeHTML(product.name)}" loading="lazy" style="max-width:80%; max-height:220px; object-fit:contain;">
        </div>
      </div>
      ${related.length ? `<div style="margin-top:60px;">
        <div class="section-header"><span class="eyebrow">Related Products</span><h2>More in ${escapeHTML(product.category)}</h2></div>
        <div class="products-grid">
${related.map(p => productCard(p, domain, prodSlug(p))).join("\n")}
        </div>
      </div>` : ""}
      ${ctaBox(domain, product.name)}
    </section>`;

    const jsonLd = [
      {
        "@context": "https://schema.org", "@type": "Product",
        "@id": `${url}#product`, "name": product.name, "sku": product.id.toUpperCase(),
        "description": product.description, "category": product.category,
        "image": `${domain}/Images/logo.png`, "url": url,
        "brand": { "@id": `${domain}/#organization` },
        "manufacturer": { "@id": `${domain}/#organization` }
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": `${domain}/` },
          { "@type": "ListItem", "position": 2, "name": "Products", "item": `${domain}/#catalog` },
          { "@type": "ListItem", "position": 3, "name": product.category, "item": catUrl },
          { "@type": "ListItem", "position": 4, "name": product.name, "item": url }
        ]
      }
    ];
    const target = resolve(distDir, "products", slug, "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, pageShell({ chrome, domain, title, description, canonical: url, jsonLd, content }), "utf8");
  }

  // Blog / Project Journal pages (/blog/<post>/)
  for (const post of catalogue.posts) {
    const slug = postSlug(post);
    const url = `${domain}/blog/${slug}/`;
    sitemapUrls.push({ loc: url, priority: "0.6" });

    const title = `${post.title} | Project Journal | Hdpeduct`;
    const description = post.content.length > 155 ? `${post.content.slice(0, 152).trimEnd()}...` : post.content;
    const content = `${breadcrumb([{ name: "Project Journal", url: `${domain}/#blog` }, { name: post.title }], domain)}
    <section class="container" style="padding-top:38px; max-width:880px;">
      <span class="eyebrow" style="color:var(--accent); font-weight:700; font-size:12px; letter-spacing:0.14em; text-transform:uppercase;">${escapeHTML(post.category)} &middot; ${escapeHTML(post.status)}</span>
      <h1 style="font-size:clamp(28px,3.6vw,42px); line-height:1.2; margin:12px 0;">${escapeHTML(post.title)}</h1>
      <div style="color:var(--text-muted); font-size:13px; margin-bottom:26px;">${escapeHTML(post.date)} &middot; Hdpeduct Project Journal</div>
      <p style="font-size:16px; line-height:1.8;">${escapeHTML(post.content)}</p>
      <div style="margin-top:30px;"><a class="btn btn-outline" href="${domain}/#blog">&larr; Back to Project Journal</a></div>
      ${ctaBox(domain, post.title)}
    </section>`;

    const jsonLd = [
      {
        "@context": "https://schema.org", "@type": "BlogPosting",
        "@id": `${url}#article`, "headline": post.title, "description": description,
        "articleBody": post.content, "datePublished": post.date,
        "image": `${domain}/Images/logo.png`, "url": url, "inLanguage": "en",
        "author": { "@id": `${domain}/#organization` },
        "publisher": { "@id": `${domain}/#organization` },
        "mainEntityOfPage": { "@type": "WebPage", "@id": url }
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": `${domain}/` },
          { "@type": "ListItem", "position": 2, "name": "Project Journal", "item": `${domain}/#blog` },
          { "@type": "ListItem", "position": 3, "name": post.title, "item": url }
        ]
      }
    ];
    const target = resolve(distDir, "blog", slug, "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, pageShell({ chrome, domain, title, description, canonical: url, jsonLd, content }), "utf8");
  }

  // About page (/about/)
  {
    const url = `${domain}/about/`;
    sitemapUrls.push({ loc: url, priority: "0.8" });
    const title = "About Hdpeduct | HDPE Pipes & Microducts Supplier in Saudi Arabia";
    const description = "Learn about Hdpeduct, a Riyadh-based supplier of HDPE pipes, microducts, corrugated ducts and conduit accessories engineered to ISO, DIN and SDR standards for Saudi Arabia and the GCC.";
    const content = `${breadcrumb([{ name: "About Us" }], domain)}
    <section class="container" style="padding-top:38px;">
      <div class="about-grid" style="align-items:start;">
        <div class="about-text">
          <span class="eyebrow" style="color:var(--accent); font-weight:700; font-size:12px; letter-spacing:0.12em; text-transform:uppercase;">Our Story</span>
          <h1 style="font-size:clamp(28px,3.6vw,42px); line-height:1.2;">Connecting Critical Networks Across Saudi Arabia</h1>
          <p>Hdpeduct delivers high-strength ducting solutions designed specifically for telecommunications, electrical utilities, municipal drainage, and civil cabling developments.</p>
          <p>Built to exceed ISO, DIN, and SDR standards, our conduits withstand extreme Middle Eastern temperatures, soil loads, and environmental stress cracking.</p>
          <p>From our base in Riyadh, Kingdom of Saudi Arabia, we supply HDPE microducts, miniducts, main ducts, corrugated ducts, warning tapes, spacers, and installation equipment to telecom operators, utility authorities, and civil contractors across Saudi Arabia and the GCC.</p>
          <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:28px;">
            <a class="btn btn-accent" href="${domain}/contact/">Contact Engineering Team &rarr;</a>
            <a class="btn btn-outline" href="${domain}/#catalog">Browse Product Catalogue</a>
          </div>
        </div>
        <div class="about-banner">
          <h3>HDPEDUCT</h3>
          <span>Infrastructure Conduit &amp; Microduct Specialists</span>
        </div>
      </div>
      <div class="values-grid" style="margin-top:44px;">
        <div class="value-card"><h3>Quality Certified</h3><p>Fabricated strictly to DIN/ISO guidelines using high-grade virgin HDPE polymers.</p></div>
        <div class="value-card"><h3>Rapid Dispatch</h3><p>Responsive logistics and stock reserves to keep major infrastructure projects on track.</p></div>
        <div class="value-card"><h3>Future-Ready Scalability</h3><p>Multi-way microduct pathways optimized for long-distance air-blown optical fiber installation.</p></div>
        <div class="value-card"><h3>Extreme Resistance</h3><p>Engineered for high ring stiffness, UV stability, and endurance against corrosive desert soils.</p></div>
      </div>
    </section>`;
    const jsonLd = [
      {
        "@context": "https://schema.org", "@type": "AboutPage",
        "@id": `${url}#webpage`, "url": url, "name": title, "description": description,
        "isPartOf": { "@id": `${domain}/#website` }, "about": { "@id": `${domain}/#organization` }
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": `${domain}/` },
          { "@type": "ListItem", "position": 2, "name": "About Us", "item": url }
        ]
      }
    ];
    const target = resolve(distDir, "about", "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, pageShell({ chrome, domain, title, description, canonical: url, jsonLd, content }), "utf8");
  }

  // Contact page (/contact/)
  {
    const url = `${domain}/contact/`;
    sitemapUrls.push({ loc: url, priority: "0.8" });
    const title = "Contact Hdpeduct | HDPE Pipe & Duct Inquiries in Riyadh, Saudi Arabia";
    const description = "Contact Hdpeduct in Riyadh, Saudi Arabia for HDPE pipes, microducts and conduit specifications. Call or WhatsApp +966 55 358 4598 or email info@hdpeduct.net.";
    const content = `${breadcrumb([{ name: "Contact" }], domain)}
    <section class="container" style="padding-top:38px;">
      <div class="section-header">
        <span class="eyebrow">Contact Engineering Sales</span>
        <h1>Request HDPE Pipe &amp; Duct Specifications</h1>
        <p>Reach our Riyadh team for product datasheets, project quotations, and delivery schedules across Saudi Arabia and the GCC.</p>
      </div>
      <div class="about-grid" style="align-items:start;">
        <div class="about-text">
          <h2>Direct Contact</h2>
          <dl style="display:grid; grid-template-columns:auto 1fr; gap:14px 20px; margin-top:20px; font-size:15px;">
            <dt style="color:var(--text-muted);">Location</dt><dd>Riyadh, Kingdom of Saudi Arabia</dd>
            <dt style="color:var(--text-muted);">Phone / WhatsApp</dt><dd><a href="https://wa.me/966553584598" style="color:var(--primary);">+966 55 358 4598</a></dd>
            <dt style="color:var(--text-muted);">Email</dt><dd><a href="mailto:info@hdpeduct.net" style="color:var(--primary);">info@hdpeduct.net</a></dd>
            <dt style="color:var(--text-muted);">Secondary Email</dt><dd><a href="mailto:hdpepipe10@gmail.com" style="color:var(--primary);">hdpepipe10@gmail.com</a></dd>
          </dl>
          <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:28px;">
            <a class="btn btn-accent" href="${domain}/?inquire=General%20Inquiry#catalog">Send an Online Inquiry &rarr;</a>
            <a class="btn btn-outline" href="https://wa.me/966553584598" target="_blank" rel="noopener noreferrer">WhatsApp +966 55 358 4598</a>
          </div>
        </div>
        <div class="about-banner">
          <h3>HDPEDUCT</h3>
          <span>Riyadh, Saudi Arabia</span>
          <p style="margin-top:16px; font-size:14px;">HDPE Microducts &middot; Miniducts &middot; Main Ducts &middot; Corrugated Ducts &middot; Duct Accessories</p>
        </div>
      </div>
    </section>`;
    const jsonLd = [
      {
        "@context": "https://schema.org", "@type": "ContactPage",
        "@id": `${url}#webpage`, "url": url, "name": title, "description": description,
        "isPartOf": { "@id": `${domain}/#website` }, "about": { "@id": `${domain}/#organization` }
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": `${domain}/` },
          { "@type": "ListItem", "position": 2, "name": "Contact", "item": url }
        ]
      }
    ];
    const target = resolve(distDir, "contact", "index.html");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, pageShell({ chrome, domain, title, description, canonical: url, jsonLd, content }), "utf8");
  }

  // Admin route (/admin/) — noindex, nofollow; admin markup kept out of the public homepage.
  const adminFragment = await readFile(resolve(root, "public/admin/dashboard.html"), "utf8");
  const adminHtml = builtHtml
    .replace(/  <!-- ADMIN_DASHBOARD_MARKER -->/, adminFragment)
    .replace('<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">',
      '<meta name="robots" content="noindex, nofollow">')
    .replace(/  <link rel="canonical" href="[^"]*">\n?/, "")
    .replace(/  <title>[^<]*<\/title>/, "  <title>Admin Dashboard | Hdpeduct</title>")
    .replace("  <script>", "  <script>window.hdpeductAdminRoute = true;</script>\n  <script>");
  const adminTarget = resolve(distDir, "admin", "index.html");
  await mkdir(dirname(adminTarget), { recursive: true });
  await writeFile(adminTarget, adminHtml, "utf8");

  // Sitemap
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(entry => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${entry.priority === "1.0" ? "weekly" : "monthly"}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
  await writeFile(resolve(distDir, "sitemap.xml"), xml, "utf8");
  await writeFile(resolve(root, "public/sitemap.xml"), xml, "utf8");
  console.log(`SEO pages generated: ${sitemapUrls.length} URLs`);
}
