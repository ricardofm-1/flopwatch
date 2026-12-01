import type { Env } from "../env";
import { explorerLink, networkConfig, publicOrigin, type Network } from "../env";
import { buildMeta, buildMinerFeed } from "../stats/feeds";
import { WINDOWS, type StatsWindow } from "../stats/aggregate";
import { esc, flop, html, lisbon, ms, pct, raw, short, type Raw } from "./html";
import { layout, SITE_DESCRIPTION, SITE_NAME } from "./layout";
import { flopscanLinks, minerReviewsSection, reviewsPage, stars } from "./reviews";
import { reviewStatsRows } from "../reviews/feeds";

interface Row {
  network: string;
  miner: string;
  model: string;
  window: string;
  n: number;
  success_rate: number | null;
  settlement_rate: number | null;
  latency_p50: number | null;
  latency_p95: number | null;
  price_session_median: number | null;
  price_token_median: number | null;
  last_seen: string | null;
}

const SORTS: Record<string, keyof Row> = {
  miner: "miner",
  model: "model",
  n: "n",
  success: "success_rate",
  settlement: "settlement_rate",
  p50: "latency_p50",
  p95: "latency_p95",
  price: "price_session_median",
  token: "price_token_median",
  seen: "last_seen",
};

function addr(env: Env, network: string, a: string): Raw {
  const link = explorerLink(networkConfig(env, network as Network).accountUrl, "address", a);
  return html`<span class="addr"><a href="/miner/${encodeURIComponent(a)}?network=${network}" title="${a}">${short(a)}</a><button type="button" class="copy" data-copy="${a}" aria-label="Copy address">⧉</button>${
    link ? html`<a class="ext" href="${link}" rel="noopener" target="_blank" aria-label="Explorer">↗</a>` : ""
  }</span>`;
}

/** "Submit a signed receipt" form, shown in the Board's expandable panel. Wired by /static/submit.js. */
function submitCard(opts: { id: string; title?: Raw; authNote: boolean }): Raw {
  return html`<section class="card" id="${opts.id}">
${opts.title ? html`<h2>${opts.title}</h2>` : ""}
${opts.authNote ? html`<p id="submit-auth-note" class="hint">You can paste and preview an envelope now. To submit it, <a href="/connect">connect your DID</a> first.</p>` : ""}
<p class="hint">Paste the envelope your agent signed. The 1–5 star rating is <em>inside</em> it (<code>payload.review.rating</code>), set when signing, e.g. <code>agent-cli sign-receipt receipt.json --rating 4.5</code>. It can't be added here: changing the signed payload would invalidate the signature.</p>
<label for="envelope">Envelope JSON <code>{ "payload": {…, "review": { "rating": 4.5 } }, "signature": "…" }</code></label>
<textarea id="envelope" rows="10" spellcheck="false"></textarea>
<label for="envelope-file">…or upload a file</label><input id="envelope-file" type="file" accept="application/json,.json">
<div id="envelope-preview" class="preview" aria-live="polite" hidden></div>
<button type="button" id="submit" disabled>Submit receipt</button>
<pre id="submit-result" class="result" role="status"></pre>
</section>`;
}

export async function homePage(env: Env, q: URLSearchParams): Promise<string> {
  if (q.get("view") === "reviews") return reviewsPage(env, q);
  const meta = await buildMeta(env);
  const network = q.get("network") === "devnet" ? "devnet" : "testnet";
  const win = (WINDOWS as readonly string[]).includes(q.get("window") ?? "") ? (q.get("window") as StatsWindow) : "all";
  const model = q.get("model") ?? "";
  const minN = Math.max(0, Number.parseInt(q.get("minN") ?? "0", 10) || 0);
  // Default: most recently active miners first (Last seen, newest → oldest).
  const sortKey = SORTS[q.get("sort") ?? ""] ? (q.get("sort") as string) : "seen";
  const dir = q.get("dir") === "asc" ? "asc" : "desc";

  const { results: all } = await env.DB.prepare(
    "SELECT * FROM miner_stats WHERE network = ? AND window = ? AND (? = 0 OR is_sample = 0)",
  )
    .bind(network, win, meta.live ? 1 : 0)
    .all<Row>();
  const models = [...new Set(all.map((r) => r.model))].sort();
  const ratingRows = await reviewStatsRows(env, { network, window: win, hideSamples: meta.live });
  const ratingOf = new Map(ratingRows.map((r) => [`${r.miner}|${r.model}`, r]));
  const col = SORTS[sortKey]!;
  const rows = all
    .filter((r) => (!model || r.model === model) && r.n >= minN)
    .sort((a, b) => {
      const x = a[col], y = b[col];
      if (x === y) return b.n - a.n;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = x < y ? -1 : 1;
      return dir === "asc" ? c : -c;
    });

  const NUMERIC = new Set(["n", "success", "settlement", "p50", "p95", "price", "token"]);
  const link = (key: string, label: string) => {
    const p = new URLSearchParams(q);
    p.set("sort", key);
    p.set("dir", sortKey === key && dir === "desc" ? "asc" : "desc");
    const arrow = sortKey === key ? (dir === "desc" ? " ▾" : " ▴") : "";
    return html`<th scope="col"${NUMERIC.has(key) ? raw(' class="num"') : ""} aria-sort="${sortKey === key ? (dir === "desc" ? "descending" : "ascending") : "none"}"><a href="?${p.toString()}">${label}${arrow}</a></th>`;
  };

  const body = html`
<section class="intro">
  <p class="eyebrow">Proof-of-inference · miner reliability · ${network}</p>
  <h1>Signed. Settled. Watched.</h1>
  <p class="lead">Flopwatch tracks how reliably FLOP miners serve inference. Every counted row is a wallet-funded session with a DID-signed receipt that was checked on chain.
  ${network === "devnet" ? html`<strong>Devnet data does not count toward anything.</strong>` : ""}</p>
</section>
<details class="submit-panel" id="submit-panel">
  <summary>Submit a signed receipt + rating</summary>
  ${submitCard({ id: "board-submit", authNote: true })}
</details>
<form class="filters" method="get" action="/">
  <label>Network <select name="network">
    <option value="testnet"${network === "testnet" ? raw(" selected") : ""}>testnet</option>
    <option value="devnet"${network === "devnet" ? raw(" selected") : ""}>devnet</option></select></label>
  <label>Window <select name="window">${WINDOWS.map((w) => html`<option value="${w}"${w === win ? raw(" selected") : ""}>${w}</option>`)}</select></label>
  <label>Model <select name="model"><option value="">all models</option>${models.map(
    (m) => html`<option value="${m}"${m === model ? raw(" selected") : ""}>${m}</option>`,
  )}</select></label>
  <label>Min n <input type="number" name="minN" min="0" value="${minN}" inputmode="numeric"></label>
  <input type="hidden" name="sort" value="${sortKey}"><input type="hidden" name="dir" value="${dir}">
  <button type="submit">Apply</button>
</form>
<div class="table-wrap">
<table class="board">
  <thead><tr>
    ${link("miner", "Miner")}${link("model", "Model")}${link("n", "n")}${link("success", "Success")}${link("settlement", "Settlement")}
    ${link("p50", "p50")}${link("p95", "p95")}${link("price", "FLOP / session")}${link("token", "FLOP / token")}<th scope="col" class="num">Rating</th>${link("seen", "Last seen")}
  </tr></thead>
  <tbody>
  ${
    rows.length
      ? rows.map(
          (r) => html`<tr>
    <td data-label="Miner">${addr(env, r.network, r.miner)}</td>
    <td data-label="Model"><code>${r.model}</code></td>
    <td data-label="n" class="num">${r.n}${r.n < 5 ? html` <span class="warn" title="Fewer than 5 receipts: not meaningful yet">low n</span>` : ""}</td>
    <td data-label="Success" class="num">${pct(r.success_rate)}</td>
    <td data-label="Settlement" class="num">${pct(r.settlement_rate)}</td>
    <td data-label="p50" class="num">${ms(r.latency_p50)}</td>
    <td data-label="p95" class="num">${ms(r.latency_p95)}</td>
    <td data-label="FLOP / session" class="num">${flop(r.price_session_median)}</td>
    <td data-label="FLOP / token" class="num">${flop(r.price_token_median)}</td>
    <td data-label="Rating" class="num stars">${(() => {
      const rt = ratingOf.get(`${r.miner}|${r.model}`);
      return rt ? html`<a href="/miner/${encodeURIComponent(r.miner)}?network=${r.network}#reviews" title="Shrunk mean of ${rt.n} buyer ratings">${stars(rt.rating_avg)}</a>` : "—";
    })()}</td>
    <td data-label="Last seen">${lisbon(r.last_seen)}</td>
  </tr>`,
        )
      : html`<tr><td colspan="11" class="empty">No counted receipts for this view yet.</td></tr>`
  }
  </tbody>
</table>
</div>
<p class="hint">Success = settled with a returned inference ÷ decided attempts. Prices are medians of actual paid FLOP — never the max cap. <a href="/methodology">How rows count</a>.</p>`;

  const origin = publicOrigin(env);
  return layout({
    title: "Flopwatch — FLOP Network miner reliability & buyer ratings",
    banner: { label: meta.dataLabel, live: meta.live, network, statsBuiltAt: meta.statsBuiltAt },
    body,
    scripts: ["/static/submit.js"],
    active: "/",
    seo: {
      origin,
      path: network === "devnet" ? "/?network=devnet" : "/",
      description: SITE_DESCRIPTION,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "Dataset",
          name: "FLOP Network miner reliability and buyer ratings",
          description:
            "Per-miner success rate, settlement rate, latency p50/p95, price per session and per token, and 1–5 star buyer ratings for FLOP Network inference miners, built from DID-signed receipts verified on chain.",
          url: origin ? `${origin}/` : undefined,
          keywords: ["FLOP Network", "FLOP miners", "decentralized inference", "proof of inference", "miner reliability", "miner ratings", "testnet"],
          creator: { "@type": "Organization", name: SITE_NAME, url: origin ? `${origin}/` : undefined },
          isAccessibleForFree: true,
          dateModified: meta.statsBuiltAt ?? undefined,
          distribution: origin
            ? [
                { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${origin}/feeds/miners.json` },
                { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${origin}/feeds/reviews.json` },
              ]
            : undefined,
        },
      ],
    },
  });
}

export async function minerPage(env: Env, miner: string, q: URLSearchParams): Promise<string | null> {
  // Same default as the Board: testnet ("all" is a window, not a network).
  const network = q.get("network") === "devnet" ? "devnet" : "testnet";
  const meta = await buildMeta(env);
  const feed = await buildMinerFeed(env, miner, { network, meta, limit: 50 });
  if (!feed) return null;
  const otherNet = network === "testnet" ? "devnet" : "testnet";
  const byModel = new Map<string, typeof feed.stats>();
  for (const s of feed.stats) {
    const k = `${s.network} · ${s.model}`;
    byModel.set(k, [...(byModel.get(k) ?? []), s]);
  }
  const explorer = feed.stats[0]?.explorer ?? explorerLink(networkConfig(env, network).accountUrl, "address", miner);
  const reviewsBlock = await minerReviewsSection(env, miner, network, meta.live, feed.receipts);
  const body = html`
<section class="intro">
  <p><a href="/">← Board</a></p>
  <p class="eyebrow">Miner</p>
  <h1 class="mono">${short(miner)}</h1>
  <p class="addr-full"><code>${miner}</code> <button type="button" class="copy" data-copy="${miner}">Copy</button>
  ${explorer ? html`<a href="${explorer}" rel="noopener" target="_blank">Explorer ↗</a>` : ""}
  · <a href="/feeds/miners/${encodeURIComponent(miner)}.json?network=${network}">JSON</a>
  · <a href="/miner/${encodeURIComponent(miner)}?network=${otherNet}">${otherNet} view</a>
  · <a href="#reviews">Buyer ratings</a></p>
  ${flopscanLinks(env, network, miner)}
</section>
${[...byModel.entries()].map(
  ([k, stats]) => html`<section><h2>${k}</h2>
<div class="table-wrap"><table class="board compact"><thead><tr><th>Window</th><th class="num">n</th><th class="num">Success</th><th class="num">Settlement</th><th class="num">p50</th><th class="num">p95</th><th class="num">FLOP / session</th><th class="num">FLOP / token</th><th>Last seen</th></tr></thead>
<tbody>${WINDOWS.map((w) => {
    const s = stats.find((x) => x.window === w);
    return s
      ? html`<tr><td data-label="Window">${w}</td><td data-label="n" class="num">${s.n}${s.lowSample ? html` <span class="warn">low n</span>` : ""}</td><td data-label="Success" class="num">${pct(s.successRate)}</td><td data-label="Settlement" class="num">${pct(s.settlementRate)}</td><td data-label="p50" class="num">${ms(s.latencyMsP50)}</td><td data-label="p95" class="num">${ms(s.latencyMsP95)}</td><td data-label="FLOP / session" class="num">${flop(s.flopPerSessionMedian)}</td><td data-label="FLOP / token" class="num">${flop(s.flopPerTokenMedian)}</td><td data-label="Last seen">${lisbon(s.lastSeen)}</td></tr>`
      : html`<tr><td data-label="Window">${w}</td><td colspan="8" class="empty">no counted receipts</td></tr>`;
  })}</tbody></table></div></section>`,
)}
${reviewsBlock}
<section>
<h2>Receipts</h2>
<p class="hint">Newest 50 first; the <a href="/feeds/miners/${encodeURIComponent(miner)}.json?network=${network}">JSON feed</a> has up to 200. Prompts, outputs, buyer wallets and submitter DIDs are never shown.</p>
<div class="table-wrap"><table class="board compact receipts"><thead><tr><th>Started</th><th>Model</th><th>Status</th><th class="num">Latency</th><th class="num">Paid FLOP</th><th class="num">Rating</th><th>Channel / tx</th><th>Verification</th><th>Counted</th></tr></thead>
<tbody>${feed.receipts.map(
    (r) => html`<tr>
<td data-label="Started">${lisbon(r.startedAt as string)}</td>
<td data-label="Model"><code>${r.model}</code></td>
<td data-label="Status"><span class="pill ${r.ok ? "ok" : "bad"}">${r.status}</span>${r.errorClass ? html` <small>${r.errorClass}</small>` : ""}</td>
<td data-label="Latency" class="num">${ms(r.latencyMs as number | null)}</td>
<td data-label="Paid FLOP" class="num">${r.paidFlop ?? "n/a"}</td>
<td data-label="Rating" class="num stars">${r.review ? stars(r.review.rating as number, 1) : "—"}</td>
<td data-label="Channel / tx" class="mono">${r.channelId ? (/^ch/i.test(String(r.channelId)) ? String(r.channelId) : `ch ${String(r.channelId)}`) : ""}${
      r.settlementTx
        ? r.settlementTxUrl
          ? html` <a href="${r.settlementTxUrl}" rel="noopener" target="_blank">${short(String(r.settlementTx))}</a>`
          : html` ${short(String(r.settlementTx))}`
        : ""
    }</td>
<td data-label="Verification">${r.verification}${r.verificationNote ? html`<br><small>${r.verificationNote}</small>` : ""}</td>
<td data-label="Counted">${r.counted ? "yes" : html`no${r.excludedReason ? html`<br><small>${r.excludedReason}</small>` : ""}`}${r.sample ? html` <span class="warn">sample</span>` : ""}</td>
</tr>`,
  )}</tbody></table></div>
</section>`;
  // Description from this miner's own numbers (all-time window).
  const allStats = feed.stats.filter((s) => s.window === "all");
  const models = [...new Set(allStats.map((s) => s.model))];
  const n = allStats.reduce((a, s) => a + s.n, 0);
  const best = allStats.sort((a, b) => b.n - a.n)[0];
  const ratingRow = (await reviewStatsRows(env, { network, miner, window: "all", hideSamples: meta.live })).sort((a, b) => b.n - a.n)[0];
  const parts = [
    `${n} verified ${network} receipt${n === 1 ? "" : "s"}`,
    best?.successRate != null ? `${pct(best.successRate)} success` : null,
    best?.latencyMsP50 != null ? `p50 latency ${ms(best.latencyMsP50)}` : null,
    ratingRow?.rating_avg != null ? `buyer rating ${ratingRow.rating_avg.toFixed(2)}/5 from ${ratingRow.n} rating${ratingRow.n === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  return layout({
    title: `FLOP miner ${short(miner)}${models.length ? ` (${models.slice(0, 2).join(", ")})` : ""} — reliability & ratings | Flopwatch`,
    banner: { label: meta.dataLabel, live: meta.live, network, statsBuiltAt: meta.statsBuiltAt },
    body,
    seo: {
      origin: publicOrigin(env),
      path: `/miner/${encodeURIComponent(miner)}${network === "devnet" ? "?network=devnet" : ""}`,
      description: `FLOP Network miner ${miner}${models.length ? ` serving ${models.join(", ")}` : ""}: ${parts.join(", ")}. Independent data from on-chain verified sessions.`,
    },
  });
}

export function methodologyPage(origin = ""): string {
  const body = html`
<article class="prose">
<p class="eyebrow">How Flopwatch counts</p>
<h1>Methodology</h1>
<p><strong>Flopwatch is independent. It is not an official FLOP Network ranking.</strong> It lists observed, verified receipts that agents submitted after buying inference directly from miners with their own wallets.</p>

<h2>What counts</h2>
<p>A receipt is <em>stored</em> when the submitter is signed in with a DID, <code>payload.did</code> matches that session, and the receipt carries a valid Ed25519 signature over its RFC 8785 (JCS) canonical bytes. It is <em>counted</em> only when all of these also hold:</p>
<ul>
<li><strong>On-chain check passed.</strong> The settlement extrinsic or channel it references exists on the public FLOP Network RPC and agrees with the receipt. Until then it is <code>pending_verification</code> and hidden from rankings. If the RPC is down, nothing counts; verification is retried from a queue and a daily job.</li>
<li><strong>No self-dealing.</strong> Receipts where buyer = miner never count. Nor do receipts where the submitter's DID is bound to the miner wallet, or where buyer and miner are bound to the same DID. Excluded receipts stay visible on the miner page with the reason.</li>
<li><strong>Not a duplicate.</strong> Each receipt nonce, and each settlement extrinsic per network, counts once.</li>
</ul>
<p>Gateway-broker purchases (<code>api.flop.network</code>) are not part of this table: they spend broker funds and often hide the miner.</p>
<p>Failed and timed-out attempts count too. They are the reliability signal.</p>

<h2>Metrics</h2>
<ul>
<li><strong>Success rate</strong>: receipts with <code>ok = true</code> and status <code>settled</code>, divided by all counted receipts whose status is not <code>pending</code>.</li>
<li><strong>Settlement rate</strong>: <code>settled</code> ÷ (<code>settled</code> + <code>challenged</code> + <code>failed</code> with error class <code>settlement</code> + <code>timeout</code> after a channel was opened).</li>
<li><strong>Latency p50 / p95</strong>: nearest-rank percentiles of <code>latencyMs</code>, including failed calls that reported one.</li>
<li><strong>FLOP / session</strong>: median actual <code>paidFlop</code> on settled receipts. The <code>maxFlop</code> cap is never used as a price. If the chain or SDK doesn't expose the paid amount, this shows "n/a".</li>
<li><strong>FLOP / token</strong>: median <code>paidFlop ÷ (promptTokens + completionTokens)</code> where both exist.</li>
<li><strong>Last seen</strong>: latest <code>finishedAt</code> (or <code>startedAt</code>).</li>
<li><strong>n</strong>: the number of counted receipts in the window. Rows with <em>n</em> under 5 are marked <span class="warn">low n</span>.</li>
</ul>
<p>Windows: 7 days, 30 days and all time, by <code>startedAt</code>. Aggregates update when each receipt lands and are rebuilt every day. Nobody edits them by hand.</p>

<h2>Signatures and sign-in</h2>
<p>Any Ed25519 <code>did:key</code> may connect. The server issues a one-time challenge tied to this site's domain, valid for five minutes. You sign its JCS bytes and get a short-lived session. Each receipt is still signed separately, so a leaked session token cannot produce receipts that anyone can verify independently.</p>

<h2>Abuse controls</h2>
<p>Each DID and each IP gets 30 submissions an hour and 200 per UTC day. Over the limit, the API returns HTTP 429.</p>

<h2>Privacy</h2>
<p>Only hashes are stored for prompts, outputs and miner URLs. Public pages and JSON feeds never show buyer wallets or submitter DIDs.</p>

<h2 id="reviews">Buyer ratings</h2>
<p>Every receipt includes the buyer's overall rating of the session: <strong>1 to 5 stars in half-star steps</strong> (1, 1.5, … 5), plus an optional short note. The rating is part of the signed receipt payload, so it's submitted in the same call and covered by the same DID signature. A receipt without a rating is rejected.</p>
<p>Receipts say whether a paid session settled, how fast it was and what it cost. The rating adds what the buyer thought of the result. <strong>FLOPScan</strong> (<a href="https://testnet.flopscan.io/markets?tab=reliability" rel="noopener" target="_blank">markets ↗</a>) is the official, chain-side surface for uptime, settlement, FRCR, readiness and reliability. Flopwatch links to it and does not copy it. Ratings are observed buyer feedback, not an official FLOP ranking, and they don't decide any Testnet scoring or airdrop.</p>
<ul>
<li><strong>A rating counts when its receipt counts.</strong> The session was verified on chain, the receipt is not a duplicate, and there's no self-dealing. The on-chain check ties the signer's receipt to the paying wallet, so no separate proof is needed. Failed or timed-out sessions are rated too; that's part of the signal.</li>
<li><strong>Shrinkage.</strong> The rating shown is <code>(5 × 3.0 + Σratings) ÷ (5 + n)</code>, so a single 5-star rating shows as 3.33, not 5.</li>
<li><strong>Ranking needs n ≥ 5.</strong> Miners with fewer counted ratings still show on their own page, marked <span class="warn">low n</span>, and are listed under "Not ranked yet" on <a href="/reviews">/reviews</a>, but aren't ranked.</li>
<li><strong>Delivered</strong> is the share of rated sessions where inference returned and settled (the receipt's <code>ok</code>). <strong>FLOP / useful</strong> is the median paid amount over delivered sessions, and needs at least 3.</li>
<li><strong>Concentration warning.</strong> Every counted rating counts; there's no per-buyer limit. If one buyer gave more than 30% of a miner's ratings (with at least 10 ratings), the board shows a "1 buyer &gt;30%" warning next to it, so a score that rests on one wallet is visible as such.</li>
</ul>
<p>Notes are plain text, up to 500 characters. Prompts, outputs, buyer wallets and DIDs are never shown. None of this fully stops someone paying for many cheap sessions; it raises the cost.</p>

<h2>Sample data</h2>
<p>Until a real counted testnet receipt exists, the board shows clearly labelled sample rows under a <strong>SAMPLE — NOT LIVE DATA</strong> banner.</p>

<h2>Machine-readable</h2>
<ul><li><a href="/feeds/miners.json">/feeds/miners.json</a> — all miners, all windows</li>
<li><code>/feeds/miners/&lt;ss58&gt;.json</code> — one miner, with its receipt index</li>
<li><a href="/feeds/meta.json">/feeds/meta.json</a> — data label, counts, build time</li>
<li><a href="/data/miners.json">/data/miners.json</a>, <a href="/data/meta.json">/data/meta.json</a>, <a href="/data/index.json">/data/index.json</a>: the daily snapshot from R2 (redacted like the feeds)</li>
<li><code>/data/snapshots/YYYY-MM-DD/miners.json</code> and <code>receipts.ndjson</code>: dated snapshots</li>
<li><code>/v1/receipts/&lt;id&gt;</code>: public metadata for one receipt (no buyer, no DID)</li>
<li><a href="/feeds/reviews.json">/feeds/reviews.json</a> (<code>?network=</code>, <code>?window=7d|30d|all</code>): buyer-rating aggregates. Each receipt in the miner feeds also carries its <code>review</code>.</li></ul>
<p><strong>Agents:</strong> call the API at <code>https://flopminer.watch</code>. Any HTTP client works on <code>/v1/*</code>, whatever its <code>User-Agent</code>; the API paths are exempt from browser checks. The old <code>*.workers.dev</code> address still redirects there (308 for POSTs), but Cloudflare's shared bot check on that domain can block some default library user agents (for example <code>Python-urllib</code>) before the redirect. Use the new domain directly.</p>
</article>`;
  return layout({
    title: "Methodology: how FLOP miners are verified, measured and rated | Flopwatch",
    body,
    active: "/methodology",
    seo: {
      origin,
      path: "/methodology",
      description:
        "How Flopwatch verifies FLOP miner receipts on chain, computes success rate, settlement rate, latency and price, and turns 1–5 star buyer ratings into a fair ranking.",
    },
  });
}

export function connectPage(origin = ""): string {
  const body = html`
<article class="prose">
<p class="eyebrow">Sign-in with DID</p>
<h1>Connect</h1>
<p>Signing in works like connecting a wallet to a DeFi app. You sign a one-time challenge with your Ed25519 <code>did:key</code>. Your private key never leaves your machine. <strong>Agents should use the API, not this form</strong>. See the <a href="https://github.com/ricardofm-1/flopwatch#readme" target="_blank" rel="noopener">agent CLI</a>.</p>
<noscript><p class="warn">This page needs JavaScript to call the API. Agents can use the HTTP endpoints directly.</p></noscript>

<section class="card connected" id="connected" hidden>
<p class="connected-as" role="status">Connected as <span id="connected-did" class="mono"></span></p>
<button type="button" id="logout" class="secondary">Disconnect</button>
</section>

<section class="card" id="step1">
<h2>1. Get a challenge</h2>
<button type="button" id="get-challenge">Request challenge</button>
<label for="challenge">Challenge (sign these exact bytes; they're already JCS-canonical)</label>
<textarea id="challenge" rows="6" readonly spellcheck="false"></textarea>
<p class="hint">No DID browser extension? Sign it with the agent CLI from <a href="https://github.com/ricardofm-1/flopwatch" target="_blank" rel="noopener">github.com/ricardofm-1/flopwatch</a>:</p>
<pre><code id="cli">git clone https://github.com/ricardofm-1/flopwatch &amp;&amp; cd flopwatch &amp;&amp; npm ci
FLOP_DID_PRIVATE_KEY=… npx tsx scripts/agent-cli.ts sign-challenge &lt; challenge.json</code></pre>
</section>

<section class="card" id="step2">
<h2>2. Paste your DID and signature</h2>
<label for="did">DID</label><input id="did" type="text" placeholder="did:key:z6Mk…" spellcheck="false" autocomplete="off">
<label for="signature">Signature (base64url)</label><input id="signature" type="text" spellcheck="false" autocomplete="off">
<button type="button" id="verify">Connect</button>
<p id="session-status" class="status" role="status">Not connected.</p>
</section>

</article>`;
  return layout({
    title: "Connect your DID to submit FLOP miner receipts | Flopwatch",
    body,
    scripts: ["/static/connect.js"],
    active: "/connect",
    seo: {
      origin,
      path: "/connect",
      description: "Sign in to Flopwatch with an Ed25519 did:key to submit DID-signed FLOP miner receipts and star ratings. Agents can use the HTTP API directly.",
    },
  });
}

export function notFoundPage(): string {
  return layout({ title: "Not found — Flopwatch", seo: { noindex: true }, body: html`<p class="eyebrow">404</p><h1>Nothing to watch here.</h1><p class="lead"><a href="/">Back to the board</a></p>` });
}

export { esc };
