// Static, crawlable pages generated from the data (build step 5):
//   public/robot/<id>.html   one page per robot (title, description, canonical, Open Graph, JSON-LD)
//   public/robots.html       list of every robot, grouped by category and brand
//   public/controllers.html  outside controllers, the robots they can work with, and the makers' own controllers
//   public/sitemap.xml, public/robots.txt
// and refreshes the <!-- seo:start --> … <!-- seo:end --> block in index.html and about.html.
// Reuses the browser modules (spec rows, key specs) so the static and live pages always agree.
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { esc, typeLabel, CATEGORIES, inCategory, brandStyle, confirmNote } from "../public/js/util.js";
import { specRows, missing, reachDrawing, COBOT_NOTE } from "../public/js/ui/detail.js";
import { keySpec } from "../public/js/ui/table.js";
import { controlCard, linkFacts, linkScope, networkNames, outsideName, sources, verifyTag, ROUTES } from "../public/js/ui/control.js";

const SITE = "Industrial Robot Catalogue";

/** The header logo, inlined so its colours follow the site's own light/dark toggle (CSS: .site-logo).
 *  Source: public/img/logo.svg. Its <style> (OS dark-mode query) and provenance metadata are dropped here only. */
let logoCache;
export function logoMarkup() {
  if (logoCache) return logoCache;
  const src = readFileSync(new URL("../public/img/logo.svg", import.meta.url), "utf8");
  logoCache = src
    .replace(/<metadata>[\s\S]*?<\/metadata>/, "")
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .replace(/\s+xmlns:c2pa="[^"]*"/, "")
    .replace(/\s+width="\d+"\s+height="\d+"/, "")
    .replace("<svg ", '<svg class="site-logo" focusable="false" ');
  return logoCache;
}
const THEME_BOOT = `<script>(function(){var t=null;try{t=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")})();</script>`;
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Head tags shared by every page. url/image are omitted when site.url is not set. */
function seoTags({ title, desc, url, image }) {
  return [
    url && `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    url && `<meta property="og:url" content="${esc(url)}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    image && `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
  ].filter(Boolean).join("\n");
}

function shell({ title, desc, head = "", body, depth, url, image }) {
  const up = depth ? "../" : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; upgrade-insecure-requests">
${seoTags({ title, desc, url, image })}
${head}
${THEME_BOOT}
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${up}fonts/hanken-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}css/app.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brandmark" href="${up}index.html#/select">
    <div class="site-title">${logoMarkup()}</div>
    <p class="tagline">Answer questions about your job and get a robot shortlist with reasons.</p>
  </a>
  <nav class="nav" aria-label="Main">
    <a href="${up}index.html#/select">Find a robot</a>
    <a href="${up}index.html#/finder">All robots</a>
    <a href="${up}index.html#/compare">Compare</a>
    <a href="${up}controllers.html" data-view="controllers">Controllers</a>
    <a href="${up}about.html" data-view="about">About</a>
  </nav>
  <button type="button" id="theme" class="icon-btn" aria-label="Switch theme">☾</button>
</header>
${body}
<script type="module">import { initTheme } from "${up || "./"}js/ui/theme.js"; initTheme(document.getElementById("theme"));</script>
</body>
</html>
`;
}

function footer(meta, up) {
  return `<footer class="foot">
  <span>Data last updated: <strong>${fmtDate(meta.built)}</strong> · ${meta.count.toLocaleString("en")} robots · ${meta.brands} brands</span>
  <a href="${up}robots.html">All robots</a>
  <a href="${up}controllers.html">Controllers</a>
  <a href="${up}about.html">About, method &amp; reporting errors</a>
  <span class="muted">Independent reference, not affiliated with any manufacturer. Specs may contain errors. Always confirm with the datasheet.</span>
  <span class="muted">© 2026 Industrial Robot Catalogue · <a href="https://creativecommons.org/licenses/by-nc/4.0/" rel="license noopener noreferrer" target="_blank">CC BY-NC 4.0</a></span>
</footer>`;
}

function robotPage(c, b, ctx) {
  const { meta, base, image, robots, brandMap, links, outside } = ctx;
  const name = `${b.name} ${c.model}`;
  const title = `${name} specs – ${typeLabel(c)} | ${SITE}`;
  const desc = clip(`${name} (${c.family}, ${typeLabel(c).toLowerCase()}): ${keySpec(c)}. Full specs with source link.`, 158);
  const url = base && `${base}/robot/${c.id}.html`;
  const rows = specRows(c);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name, model: c.model,
    brand: { "@type": "Brand", name: b.name }, category: typeLabel(c), description: desc,
    additionalProperty: rows.map(([k, v]) => ({ "@type": "PropertyValue", name: k, value: v })),
    ...(url ? { url } : {}),
  };
  // Internal links: same family, then same category.
  const related = [
    ...robots.filter((x) => x.id !== c.id && x.family === c.family && x.brand === c.brand),
    ...robots.filter((x) => x.id !== c.id && x.category === c.category && x.family !== c.family),
  ].slice(0, 8);
  let host = c.source_url; try { host = new URL(c.source_url).hostname; } catch {}
  const body = `
<main id="main" class="page static-bot" tabindex="-1">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html#/finder">All robots</a> › <a href="../index.html#/finder?cat=${c.category}">${esc(typeLabel(c))}</a> › <a href="../index.html#/finder?cat=${c.category}&amp;b=${b.id}">${esc(b.name)}</a></nav>
  <header class="bot-head" style="${brandStyle(b)}">
    <div>
      <span class="brand-pill">${esc(b.name)}</span>
      <h1>${esc(c.model)} ${c.verify ? '<span class="verify" title="A value is inferred or the maker\'s documents disagree">verify</span>' : ""}</h1>
      <p class="muted">${esc(c.family)} · ${esc(typeLabel(c))}</p>
    </div>
    <div class="head-actions">
      <a class="btn primary" href="../index.html#/robot/${encodeURIComponent(c.id)}">Open to compare →</a>
      <a class="btn" href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Source ↗</a>
    </div>
  </header>
  ${confirmNote()}
  <div class="bot-grid static">
    <section class="card specs"><h2 class="h3">Specifications</h2>
      <dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
      ${c.notes ? `<p class="note"><strong>Notes:</strong> ${esc(c.notes)}</p>` : ""}
      <p class="note">Source: <a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${esc(host)}</a> · checked ${esc(c.checked)}${c.verify ? " · contains a value marked <em>verify</em>, see notes" : ""}</p>
    </section>
    <section class="card"><h2 class="h3">Before you shortlist it</h2>
      ${c.cobot ? `<p>${esc(COBOT_NOTE)}</p>` : ""}
      ${missing(c).length ? `<p><strong>Not found in the source:</strong> ${esc(missing(c).join(", "))}.</p>` : ""}
      <div class="diagrams" style="${brandStyle(b)}">${reachDrawing(c)}</div>
      ${related.length ? `<h2 class="h3" style="margin-top:16px">Related robots</h2><ul class="related">${related.map((r) => {
        const rb = brandMap.get(r.brand);
        return `<li style="${brandStyle(rb)}"><a href="${r.id}.html"><span class="brand-tag"><i></i>${esc(rb.name)}</span> <strong>${esc(r.model)}</strong></a><span class="muted small">${esc(keySpec(r))}</span></li>`;
      }).join("")}</ul>` : ""}
    </section>
    ${controlCard(c, links, outside, { up: "../", h: "h2" })}
  </div>
</main>
${footer(meta, "../")}`;
  const head = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  return shell({ title, desc, head, body, depth: 1, url, image });
}

function listPage(ctx) {
  const { meta, base, image, robots, brandMap } = ctx;
  const title = `All ${meta.count.toLocaleString("en")} industrial robots by type and brand | ${SITE}`;
  const desc = clip(`Every robot in the ${SITE}: ${CATEGORIES.filter((c) => c.id !== "all" && c.id !== "cobot" && meta.byCategory[c.id]).map((c) => `${meta.byCategory[c.id]} ${c.label.toLowerCase()}`).join(", ")}. Each links to full specs and its source.`, 158);
  const sections = CATEGORIES.filter((k) => k.id !== "all" && k.id !== "cobot").map((k) => {
    const inCat = robots.filter((c) => inCategory(c, k.id));
    if (!inCat.length) return "";
    const byBrand = [...new Set(inCat.map((c) => c.brand))].map((id) => brandMap.get(id)).sort((a, b) => a.name.localeCompare(b.name));
    return `<section class="card"><h2 class="h3">${esc(k.label)} <span class="count">${inCat.length}</span></h2>
      ${byBrand.map((b) => `<h3 class="brand-h" style="${brandStyle(b)}"><i></i>${esc(b.name)}</h3><ul class="related">
        ${inCat.filter((c) => c.brand === b.id).map((c) => `<li style="${brandStyle(b)}"><a href="robot/${c.id}.html"><strong>${esc(c.model)}</strong></a> <span class="muted small">${esc(c.family)} · ${esc(keySpec(c))}</span></li>`).join("")}
      </ul>`).join("")}</section>`;
  }).join("");
  const body = `<main id="main" class="page about robot-list" tabindex="-1">
  <div class="page-head"><h1>All robots</h1><p class="muted">${meta.count.toLocaleString("en")} robots from ${meta.brands} brands. <a href="index.html#/select">Answer a few questions</a> to get a shortlist, or <a href="index.html#/finder">filter and sort the list</a>. Cobots are listed under their mechanical type.</p></div>
  ${confirmNote()}
  ${sections}
</main>
${footer(meta, "")}`;
  return shell({ title, desc, body, depth: 0, url: base && `${base}/robots.html`, image });
}

const KINDS = { plc: "PLC", cnc: "CNC", "pc-based": "PC-based controller", software: "Control software" };

function controllersPage(ctx) {
  const { meta, base, image, robots, brandMap, controllers, outside, links } = ctx;
  const title = `Robot controllers and PLCs: ports, networks and compatible robots | ${SITE}`;
  const desc = clip(`PLCs and controllers from Siemens, Rockwell Automation, Beckhoff, Mitsubishi and others, with ports and networks, and the industrial robots they can work with. Every link has a source.`, 158);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const kv = (rows) => `<dl class="kv">${rows.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  const temp = (c) => (c.temp_min_c != null && c.temp_max_c != null ? `${c.temp_min_c} to ${c.temp_max_c} °C` : "");
  const notStated = (o) => [!o.ports && "ports", !o.networks && "networks", !o.supply && "supply", o.temp_min_c == null && "temperature", !o.lifecycle && "lifecycle status"].filter(Boolean).join(", ");
  const scope = (l) => {
    if (l.robots_not_stated) return "robots not stated";
    const n = robots.filter((r) => linkScope(l, r) === "in").length;
    const by = [l.controllers && `controller ${l.controllers.join(", ")}`, l.families && `family ${l.families.join(", ")}`, l.excluded_families && `not ${l.excluded_families.join(", ")}`].filter(Boolean).join("; ");
    return `${n} robot${n === 1 ? "" : "s"}${by ? ` (${by})` : ""}`;
  };
  const outsideCards = outside.map((o) => {
    const brands = [...new Set(links.filter((l) => l.outside_controllers?.includes(o.id)).map((l) => l.brand))].map((id) => brandMap.get(id)).sort(byName);
    return `<article class="ctl-link" id="${o.id}"><h3>${esc(outsideName(o))}${verifyTag(o)}</h3>
      ${kv([["Type", KINDS[o.kind]], ["Ports", o.ports?.join("; ")], ["Networks", networkNames(o.networks)], ["Robot functions", o.robot_support], ["Supply", o.supply], ["Temperature", temp(o)], ["Protection", o.ip], ["Lifecycle status", o.lifecycle], ["Not found", notStated(o)], ["Notes", o.notes]])}
      <p class="ctl-brands">${brands.length ? `Robot brands: ${brands.map((b) => `<a href="#links-${b.id}">${esc(b.name)}</a>`).join(", ")}` : "No robot link recorded yet."}</p>
      <p class="note">${sources(o)}</p></article>`;
  }).join("");
  const linkBrands = [...new Set(links.map((l) => l.brand))].map((id) => brandMap.get(id)).sort(byName);
  const linkCards = linkBrands.map((b) => `<div id="links-${b.id}"><h3 class="brand-h" style="${brandStyle(b)}"><i></i>${esc(b.name)}</h3>
    ${links.filter((l) => l.brand === b.id).map((l) => `<details class="ctl-link"><summary><strong>${esc(l.method)}</strong>${verifyTag(l)} <span class="muted small">${esc([...new Set((l.outside_controllers || []).map((id) => outside.find((o) => o.id === id).maker))].join(", ") || (l.route === "built-in" ? "Built in" : "Any PLC on the network"))} · ${esc(scope(l))}</span></summary>
      ${kv([["How", ROUTES[l.route].title], ...linkFacts(l, outside, l.controllers)])}
      <p class="ctl-brands">${l.robots_not_stated ? "The source doesn't say which robots this covers. Ask the maker." : `Robots: ${robots.filter((r) => linkScope(l, r) === "in").map((r) => `<a href="robot/${r.id}.html">${esc(r.model)}</a>`).join(", ")}`}</p>
      ${l.excluded_note ? `<p class="note">${esc(l.excluded_note)}</p>` : ""}
      <p class="note">${sources(l)}</p></details>`).join("")}</div>`).join("");
  const own = [...new Set(controllers.map((c) => c.brand))].map((id) => brandMap.get(id)).sort(byName).map((b) => {
    const mine = controllers.filter((c) => c.brand === b.id);
    return `<details class="ctl-link"><summary><strong>${esc(b.name)}</strong> <span class="muted small">${mine.length} controller${mine.length === 1 ? "" : "s"}</span></summary>
      ${mine.map((c) => {
        const n = robots.filter((r) => r.brand === c.brand && r.controller?.includes(c.name)).length;
        return `<h4>${esc(c.name)}${verifyTag(c)}</h4>
        ${kv([["Robots", String(n)], ["Networks", networkNames(c.networks)], ["Digital inputs / outputs", c.io_in != null && c.io_out != null ? `${c.io_in} / ${c.io_out}` : ""], ["Supply", c.supply], ["Cabinet (mm)", c.cabinets?.join("; ")], ["Temperature", temp(c)], ["Protection", c.ip], ["Notes", c.notes]])}
        <p class="note">${sources(c)}</p>`;
      }).join("")}</details>`;
  }).join("");
  const body = `<main id="main" class="page about controllers" tabindex="-1">
  <div class="page-head"><h1>Controllers and PLCs</h1><p class="muted">PLCs and controllers sold separately, the robots they can work with, and the robot makers' own controllers.</p></div>
  ${confirmNote()}
  <section class="card"><h2 class="h3">How to read this page</h2>
    <dl class="kv">${Object.values(ROUTES).map((r) => `<dt>${esc(r.title)}</dt><dd>${esc(r.text)}</dd>`).join("")}</dl>
    <p>This is a first list. A robot or controller that isn't here is <strong>not ruled out</strong>: ask the maker. Networks include options that cost extra. Lifecycle status is from the date checked, so look again before you order. Most robot makers name a PLC maker or family, not a model. The models here are examples: confirm the exact one.</p>
    <p>The safety functions, warranty and CE documents can change when you use another controller. Agree them with the robot maker first.</p>
    <p class="ctl-brands"><a href="#outside">Outside controllers</a> · <a href="#links">Which robots they work with</a> · <a href="#makers">Robot makers' own controllers</a></p>
  </section>
  <section class="card" id="outside"><h2 class="h3">Outside controllers <span class="count">${outside.length}</span></h2><div class="ctl-grid">${outsideCards}</div></section>
  <section class="card" id="links"><h2 class="h3">Which robots they work with <span class="count">${links.length} links, ${linkBrands.length} brands</span></h2>${linkCards}</section>
  <section class="card" id="makers"><h2 class="h3">Robot makers' own controllers <span class="count">${controllers.length}</span></h2>${own}</section>
</main>
${footer(meta, "")}`;
  return shell({ title, desc, body, depth: 0, url: base && `${base}/controllers.html`, image }).replace('data-view="controllers"', 'data-view="controllers" aria-current="page"');
}

/** Replace the seo block in a hand-written page, using its own <title> and description. */
function refreshSeo(file, url, image) {
  if (!existsSync(file)) return;
  let html = readFileSync(file, "utf8");
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? SITE;
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
  const unesc = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
  const block = `<!-- seo:start (generated by scripts/build.mjs) -->\n${seoTags({ title: unesc(title), desc: unesc(desc), url, image })}\n<!-- seo:end -->`;
  html = /<!-- seo:start[\s\S]*?<!-- seo:end -->/.test(html)
    ? html.replace(/<!-- seo:start[\s\S]*?<!-- seo:end -->/, block)
    : html.replace(/(<meta name="description"[^>]*>)/, `$1\n${block}`);
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; upgrade-insecure-requests">`;
  if (!html.includes('http-equiv="Content-Security-Policy"')) html = html.replace(/(<meta name="color-scheme"[^>]*>)/, `$1\n${csp}`);
  html = html.replace(/<!-- logo:start -->[\s\S]*?<!-- logo:end -->/, `<!-- logo:start -->${logoMarkup()}<!-- logo:end -->`);
  writeFileSync(file, html);
}

export function writePages({ root, robots, brands, controllers, outside, links, meta, settings }) {
  const pub = join(root, "public");
  const base = (settings.site?.url || "").trim().replace(/\/+$/, "");
  const warnings = [];
  if (!base) warnings.push("settings.json site.url is empty: canonical URLs, og:url, og:image and sitemap.xml are left out. Set it before publishing.");
  else if (!/^https:\/\//.test(base)) warnings.push(`site.url "${base}" should start with https://`);
  const image = base && existsSync(join(pub, "og-image.png")) ? `${base}/og-image.png` : null;
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const ctx = { meta, base, image, robots, brandMap, controllers, outside, links };

  // Robot pages: start from an empty folder so deleted robots don't leave stale pages.
  const botDir = join(pub, "robot");
  rmSync(botDir, { recursive: true, force: true });
  mkdirSync(botDir, { recursive: true });
  for (const c of robots) writeFileSync(join(botDir, `${c.id}.html`), robotPage(c, brandMap.get(c.brand), ctx));
  writeFileSync(join(pub, "robots.html"), listPage(ctx));
  writeFileSync(join(pub, "controllers.html"), controllersPage(ctx));

  // 404: GitHub Pages serves it for any missing path at any depth, so pin links to the site root.
  const notFound = shell({
    title: `Page not found | ${SITE}`, desc: "This page does not exist.", depth: 0,
    head: `${base ? `<base href="${esc(base)}/">` : ""}<meta name="robots" content="noindex">`,
    body: `<main id="main" class="page about" tabindex="-1"><section class="card">
  <h1>Page not found</h1>
  <p>That address doesn't match a page. The robot may have been renamed or removed.</p>
  <p><a class="btn primary" href="index.html#/select">Find a robot</a> <a class="btn" href="robots.html">All robots</a></p>
</section></main>
${footer(meta, "")}`,
  });
  writeFileSync(join(pub, "404.html"), notFound);

  // Sitemap + robots.
  const day = meta.built.slice(0, 10);
  if (base) {
    const urls = [[`${base}/`, day], [`${base}/robots.html`, day], [`${base}/controllers.html`, day], [`${base}/about.html`, day],
      ...robots.map((c) => [`${base}/robot/${c.id}.html`, c.checked])];
    writeFileSync(join(pub, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `  <url><loc>${esc(u)}</loc><lastmod>${d}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  } else rmSync(join(pub, "sitemap.xml"), { force: true });
  writeFileSync(join(pub, "robots.txt"), `User-agent: *\nAllow: /\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`);

  refreshSeo(join(pub, "index.html"), base && `${base}/`, image);
  refreshSeo(join(pub, "about.html"), base && `${base}/about.html`, image);
  return { pages: robots.length + 2, warnings };
}
