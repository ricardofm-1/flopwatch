import { describe, expect, it } from "vitest";
import { call } from "./helpers";

describe("pages", () => {
  it("board has the expandable submit panel and the nav Connect link hook", async () => {
    const r = await call("/");
    expect(r.status).toBe(200);
    expect(r.text).toContain('<details class="submit-panel" id="submit-panel">');
    expect(r.text).toContain("<summary>Submit a signed receipt + rating</summary>");
    expect(r.text).toContain('id="submit-auth-note"');
    expect(r.text).toContain('class="nav-connect"');
    expect(r.text).toMatch(/\/static\/app\.js\?v=\w+[\s\S]*\/static\/submit\.js\?v=\w+/);
    expect(r.text).toMatch(/\/static\/style\.css\?v=\w+/);
  });

  it("every page loads app.js (nav session state); connect page has no submit form", async () => {
    for (const path of ["/methodology", "/connect"]) {
      const r = await call(path);
      expect(r.text).toContain("/static/app.js");
      expect(r.text).toContain('class="nav-connect"');
    }
    const c = await call("/connect");
    expect(c.text).not.toContain('id="step3"');
    expect(c.text).not.toContain('id="envelope"');
    expect(c.text).not.toContain("Submit a signed receipt");
    expect(c.text).not.toContain("/static/submit.js");
  });

  it("serves the shared scripts", async () => {
    for (const s of ["app.js", "submit.js", "connect.js"]) expect((await call(`/static/${s}`)).status).toBe(200);
  });
});

describe("board default order", () => {
  it("sorts miners by last seen, newest first, unless a column is chosen", async () => {
    const { env } = await import("cloudflare:test");
    const { randomSs58 } = await import("./helpers");
    const older = randomSs58();
    const newer = randomSs58();
    const ins = (miner: string, successRate: number, lastSeen: string) =>
      env.DB.prepare(
        `INSERT INTO miner_stats (network, miner, model, window, is_sample, n, success_rate, last_seen, computed_at)
         VALUES ('testnet', ?, 'order-model', 'all', 0, 3, ?, ?, ?)`,
      ).bind(miner, successRate, lastSeen, Date.now()).run();
    await ins(older, 1.0, "2026-11-20T10:00:00Z"); // better success, older
    await ins(newer, 0.5, "2026-11-30T10:00:00Z"); // worse success, newer
    const r = await call("/?model=order-model&t=order");
    expect(r.text.indexOf(newer.slice(0, 6))).toBeLessThan(r.text.indexOf(older.slice(0, 6)));
    expect(r.text).toMatch(/aria-sort="descending"><a href="\?[^"]*sort=seen/);
    const bySuccess = await call("/?model=order-model&sort=success&dir=desc&t=order");
    expect(bySuccess.text.indexOf(older.slice(0, 6))).toBeLessThan(bySuccess.text.indexOf(newer.slice(0, 6)));
  });
});
