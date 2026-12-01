import { describe, expect, it } from "vitest";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { app } from "../src/index";
import { call, envelope, login, makePayload, newKey, submit, uniqueIp } from "./helpers";

/** Fetch through the app with a production-like public origin (tests run on board.test without one). */
async function prod(path: string) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(`https://flopminer.watch${path}`), { ...env, CANONICAL_ORIGIN: "https://flopminer.watch" }, ctx);
  await waitOnExecutionContext(ctx);
  return { status: res.status, text: await res.text(), headers: res.headers };
}

const meta = (html: string, attr: string, key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];

describe("mobile burger menu", () => {
  it("every page has the desktop nav and a <details> burger with the same links; works without JS", async () => {
    const r = await call("/?t=menu");
    expect(r.text).toContain('<nav class="nav-desktop" aria-label="Main">');
    expect(r.text).toContain('<details class="nav-mobile" id="nav-mobile">');
    expect(r.text).toContain('<summary aria-label="Menu">');
    const panel = r.text.slice(r.text.indexOf('class="nav-panel"'), r.text.indexOf("</nav>", r.text.indexOf('class="nav-panel"')));
    for (const href of ["/", "/reviews", "/methodology", "/connect", "/feeds/miners.json"]) expect(panel).toContain(`href="${href}"`);
    expect((r.text.match(/class="nav-connect"/g) ?? []).length).toBe(2); // both copies get "Connected"
  });
});

describe("SEO", () => {
  it("each page has its own title, description, canonical, Open Graph and Twitter tags", async () => {
    const pages = ["/", "/reviews", "/methodology", "/connect"];
    const titles = new Set<string>();
    const descs = new Set<string>();
    for (const p of pages) {
      const r = await prod(`${p}${p.includes("?") ? "&" : "?"}t=seo`);
      expect(r.status, p).toBe(200);
      const title = r.text.match(/<title>([^<]+)<\/title>/)![1]!;
      titles.add(title);
      descs.add(meta(r.text, "name", "description")!);
      expect(r.text).toContain(`<link rel="canonical" href="https://flopminer.watch${p}">`); // no filter query in canonical
      expect(meta(r.text, "property", "og:url")).toBe(`https://flopminer.watch${p}`);
      expect(meta(r.text, "property", "og:image")).toBe("https://flopminer.watch/og.png");
      expect(meta(r.text, "name", "twitter:card")).toBe("summary_large_image");
      expect(meta(r.text, "name", "robots")).toMatch(/^index, follow/);
    }
    expect(titles.size).toBe(pages.length);
    expect(descs.size).toBe(pages.length);
  });

  it("miner pages describe that miner from its own numbers", async () => {
    const ip = uniqueIp();
    const key = newKey();
    const token = await login(key, ip);
    const p = makePayload(key.did, { review: { rating: 4.5 } });
    await submit(token, envelope(key, p), ip);
    const r = await prod(`/miner/${p.miner}?t=seo`);
    expect(r.text).toMatch(/<title>FLOP miner .+ \(llama-3\.1-8b-instruct\) — reliability &amp; ratings \| Flopwatch<\/title>/);
    const d = meta(r.text, "name", "description")!;
    expect(d).toContain(p.miner);
    expect(d).toContain("1 verified testnet receipt");
    expect(d).toContain("buyer rating 3.25/5 from 1 rating");
    expect(r.text).toContain(`<link rel="canonical" href="https://flopminer.watch/miner/${p.miner}">`);
  });

  it("structured data: WebSite everywhere, Dataset on the board; no review-star markup", async () => {
    const home = await prod("/?t=ld");
    const blocks = [...home.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
    expect(blocks.map((b) => b["@type"])).toEqual(["WebSite", "Dataset"]);
    expect(blocks[1].distribution[0].contentUrl).toBe("https://flopminer.watch/feeds/miners.json");
    for (const path of ["/", "/reviews"]) expect((await prod(`${path}?t=ld2`)).text).not.toContain("AggregateRating");
  });

  it("robots.txt and sitemap.xml", async () => {
    const robots = await prod("/robots.txt");
    expect(robots.text).toContain("Disallow: /v1/");
    expect(robots.text).toContain("Sitemap: https://flopminer.watch/sitemap.xml");
    const sm = await prod("/sitemap.xml?t=1");
    expect(sm.headers.get("content-type")).toContain("application/xml");
    expect(sm.text).toContain("<loc>https://flopminer.watch/</loc>");
    expect(sm.text).toContain("<loc>https://flopminer.watch/reviews</loc>");
    expect(sm.text).toMatch(/<loc>https:\/\/flopminer\.watch\/miner\/5[^<]+<\/loc>/);
  });

  it("404 pages are noindex", async () => {
    const r = await prod("/nope");
    expect(r.status).toBe(404);
    expect(meta(r.text, "name", "robots")).toBe("noindex");
  });
});

describe("mobile banner", () => {
  it("network and build time are marked so phones can hide them; the data label stays", async () => {
    const r = await call("/?t=banner");
    expect((r.text.match(/class="banner-meta"/g) ?? []).length).toBe(2);
    const { STYLE_CSS } = await import("../src/pages/static");
    const mobile = STYLE_CSS.slice(STYLE_CSS.indexOf("@media (max-width:760px){\n .top .nav-desktop"));
    expect(mobile).toContain(".banner-meta{display:none}");
  });
});
