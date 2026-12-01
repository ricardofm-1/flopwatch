import { html, raw, type Raw } from "./html";
import { asset } from "./static";

export const SITE_NAME = "Flopwatch";
export const LINKS = {
  flopIntro: "https://flop.finance/intro/",
  technocore: "https://technocore.chat/",
};

export interface Banner {
  label: string;
  live: boolean;
  network: string;
  statsBuiltAt: string | null;
}

/** Flopwatch mark: an eye with a square pupil (echoes the ecosystem's square bullet). Not the FLOP logo. */
const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M2.5 16C6.6 9.2 11 6.2 16 6.2S25.4 9.2 29.5 16C25.4 22.8 21 25.8 16 25.8S6.6 22.8 2.5 16Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><rect x="12" y="12" width="8" height="8" fill="#00B4D8"/></svg>`;

export const SITE_DESCRIPTION =
  "Independent leaderboard of FLOP Network inference miners: success rate, settlement, latency and price from DID-signed receipts verified on chain, plus buyer star ratings.";

export interface Seo {
  /** Meta description and social summary for this page (≈150 chars). */
  description?: string;
  /** Canonical path, e.g. "/reviews" or "/miner/5Ct8…". Query strings for filters are deliberately left out. */
  path?: string;
  /** Absolute public origin (https://flopminer.watch). Empty → no canonical / absolute social URLs (local dev). */
  origin?: string;
  noindex?: boolean;
  /** Extra JSON-LD objects for this page (WebSite is always added). */
  jsonLd?: Record<string, unknown>[];
}

/** JSON-LD inside <script type="application/ld+json">: escape "<" so text can't close the tag. */
function ldJson(obj: unknown): Raw {
  return raw(`<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`);
}

export function layout(opts: { title: string; banner?: Banner; body: Raw; scripts?: string[]; active?: string; seo?: Seo }): string {
  const nav = [
    ["/", "Board"],
    ["/reviews", "Reviews"],
    ["/methodology", "Methodology"],
    ["/connect", "Connect"],
    ["/feeds/miners.json", "JSON"],
  ];
  const b = opts.banner;
  const seo = opts.seo ?? {};
  const description = seo.description ?? SITE_DESCRIPTION;
  const origin = seo.origin ?? "";
  const canonical = origin && seo.path ? `${origin}${seo.path}` : "";
  const ogImage = origin ? `${origin}/og.png` : "";
  const navLinks = () =>
    nav.map(
      ([href, label]) =>
        html`<a href="${href}"${href === "/connect" ? raw(' class="nav-connect"') : ""}${opts.active === href ? raw(' aria-current="page"') : ""}>${label}</a>`,
    ).concat([
      html`<span class="nav-sep" aria-hidden="true"></span>`,
      html`<a class="nav-ext" href="${LINKS.flopIntro}" target="_blank" rel="noopener">FLOP ↗</a>`,
      html`<a class="nav-ext" href="${LINKS.technocore}" target="_blank" rel="noopener">Technocore ↗</a>`,
    ]);
  const website = { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: origin ? `${origin}/` : undefined, description: SITE_DESCRIPTION, inLanguage: "en" };
  return (
    "<!doctype html>" +
    html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0A1128">
<title>${opts.title}</title>
<meta name="description" content="${description}">
${seo.noindex ? raw('<meta name="robots" content="noindex">') : raw('<meta name="robots" content="index, follow, max-image-preview:large">')}
${canonical ? html`<link rel="canonical" href="${canonical}">` : ""}
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:type" content="website">
<meta property="og:title" content="${opts.title}">
<meta property="og:description" content="${description}">
${canonical ? html`<meta property="og:url" content="${canonical}">` : ""}
${ogImage ? html`<meta property="og:image" content="${ogImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Flopwatch: FLOP Network miner reliability and buyer ratings">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${opts.title}">
<meta name="twitter:description" content="${description}">
${ogImage ? html`<meta name="twitter:image" content="${ogImage}">` : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/space-mono-latin-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset("/static/style.css")}">
<link rel="alternate" type="application/json" href="/feeds/miners.json" title="Miners feed (JSON)">
${ldJson(website)}
${(seo.jsonLd ?? []).map((o) => ldJson(o))}
</head>
<body>
<header class="top">
  <div class="wrap top-inner">
    <a class="brand" href="/" aria-label="${SITE_NAME} home">${raw(MARK)}<span class="wordmark">FLOP<span>WATCH</span></span></a>
    <nav class="nav-desktop" aria-label="Main">${navLinks()}</nav>
    <details class="nav-mobile" id="nav-mobile">
      <summary aria-label="Menu"><span class="burger" aria-hidden="true"><span></span><span></span><span></span></span></summary>
      <nav class="nav-panel" aria-label="Main">${navLinks()}</nav>
    </details>
  </div>
</header>
${
  b
    ? html`<div class="banner ${b.live ? "live" : "sample"}" role="status"><div class="wrap banner-inner">
  <strong>${b.label}</strong>
  <span class="banner-meta">Network · ${b.network}</span>
  <span class="banner-meta">Aggregates built · ${b.statsBuiltAt ? raw(`<time datetime="${b.statsBuiltAt}">${b.statsBuiltAt.replace("T", " ").slice(0, 16)} UTC</time>`) : "never"}</span>
</div></div>`
    : ""
}
<main class="wrap">${opts.body}</main>
<footer>
  <div class="wrap footer-inner">
    <p><strong>${SITE_NAME}</strong> is an independent board of observed, verified receipts. It is not an official FLOP Network ranking. Times are shown in Europe/Lisbon.</p>
    <p class="footer-links">
      <a href="${LINKS.flopIntro}" target="_blank" rel="noopener">FLOP Network ↗</a>
      <a href="${LINKS.technocore}" target="_blank" rel="noopener">Technocore ↗</a>
      <a href="/methodology">Methodology</a>
      <a href="/feeds/meta.json">meta.json</a>
    </p>
    <p class="footer-fine">Ratings are shown as shrunk averages so a few ratings can't dominate: (5 × 3.0 + sum of ratings) ÷ (5 + number of ratings). A single 2.5 ★ shows as 2.92 ★ and moves toward the real average as ratings accumulate. Each miner page also lists the median and every individual rating.</p>
  </div>
</footer>
${["/static/app.js", ...(opts.scripts ?? [])].map((s) => html`<script src="${asset(s)}" defer></script>`)}
</body>
</html>`.value
  );
}
