import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the finished exhibition", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Museum of Unmade Choices<\/title>/i);
  assert.match(html, /ENTER THE EXHIBITION/);
  assert.match(html, /MOVE TO CHOOSE/);
  assert.match(html, /PAUSE TO MULTIPLY/);
  assert.match(html, /CLICK TO COMMIT/);
  assert.match(html, /class="choice-field"/);
  assert.match(html, /property="og:image"/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/);
});

test("ships the interactive and social-preview assets", async () => {
  const [page, styles, layout] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    access(new URL("../public/og.png", import.meta.url)),
  ]);

  assert.match(page, /requestAnimationFrame/);
  assert.match(page, /AudioContext/);
  assert.match(page, /spawnGhosts/);
  assert.match(page, /downloadPortrait/);
  assert.match(page, /replayVisit/);
  assert.match(styles, /prefers-reduced-motion/);
  assert.match(styles, /@media \(max-width: 800px\)/);
  assert.match(layout, /summary_large_image/);
});
