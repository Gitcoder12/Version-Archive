import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  classifyNotes,
  esc,
  filterSoftware,
  formatReleaseDate,
  initApp,
  isValidRepository,
  renderCompareMarkup,
  renderEmptyReleasesMarkup,
  renderReleaseItemMarkup,
  resolveSourceLabel,
  safeUrl,
} from "../assets/app.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("esc escapes HTML special characters safely", () => {
  assert.equal(esc(`<script>alert("x" & 'y')</script>`), "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
});

test("safeUrl allows http/https and blocks javascript/data schemes", () => {
  assert.equal(safeUrl("https://github.com/org/repo/releases"), "https://github.com/org/repo/releases");
  assert.equal(safeUrl("http://example.com/path"), "http://example.com/path");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("  JAVASCRIPT:alert(1)  "), "");
  assert.equal(safeUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(safeUrl("not a url"), "");
  assert.equal(safeUrl(null), "");
});

test("isValidRepository and resolveSourceLabel handle GitHub and external projects", () => {
  assert.equal(isValidRepository("nodejs/node"), true);
  assert.equal(isValidRepository("vercel/next.js"), true);
  assert.equal(isValidRepository(""), false);
  assert.equal(isValidRepository("bad/repo/extra"), false);

  assert.equal(
    resolveSourceLabel({ repository: "nodejs/node", website: "https://nodejs.org/" }),
    "nodejs/node",
  );
  assert.equal(
    resolveSourceLabel({
      repository: "",
      website: "https://ubuntu.com/",
      releasesUrl: "https://releases.ubuntu.com/",
    }),
    "releases.ubuntu.com",
  );
});

test("formatReleaseDate handles valid, missing, and malformed dates", () => {
  assert.equal(formatReleaseDate(""), "Date unavailable");
  assert.equal(formatReleaseDate(null), "Date unavailable");
  assert.equal(formatReleaseDate("not-a-date"), "Date unavailable");
  assert.notEqual(formatReleaseDate("2026-06-15T12:00:00Z"), "Date unavailable");
});

test("filterSoftware trims query whitespace and filters by category", () => {
  const software = [
    { name: "React", category: "Frameworks", description: "UI library", repository: "facebook/react" },
    { name: "Rust", category: "Languages", description: "Systems language", repository: "rust-lang/rust" },
  ];
  assert.equal(filterSoftware(software, "All", "  react  ").length, 1);
  assert.equal(filterSoftware(software, "Languages", "react").length, 0);
  assert.equal(filterSoftware(software, "Languages", "").length, 1);
});

test("classifyNotes buckets release lines accurately", () => {
  const notes = [
    "- Breaking change: removed legacy API endpoint",
    "- Security fix for CVE-2026-0001 vulnerability",
    "- Fix crash when parsing malformed payloads",
    "- Added support for streaming responses",
    "- Updated internal build pipeline metadata",
  ].join("\n");
  const groups = classifyNotes(notes);
  assert.equal(groups.Breaking.length, 1);
  assert.equal(groups.Security.length, 1);
  assert.equal(groups.Fixes.length, 1);
  assert.equal(groups.Features.length, 1);
  assert.equal(groups.Other.length, 1);
});

test("renderReleaseItemMarkup escapes XSS, blocks unsafe hrefs, and adds expand button only for long notes", () => {
  const unsafeHtml = renderReleaseItemMarkup(
    {
      tag_name: "v1.0.0",
      name: "Release <img src=x onerror=alert(1)>",
      published_at: "2026-01-01T00:00:00Z",
      body: "Short note.",
      prerelease: true,
      html_url: "javascript:alert(1)",
    },
    0,
  );
  assert.ok(unsafeHtml.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!unsafeHtml.includes("javascript:"));
  assert.ok(unsafeHtml.includes("PRE-RELEASE"));
  assert.ok(!unsafeHtml.includes("notes-toggle"));

  const longHtml = renderReleaseItemMarkup(
    {
      tag_name: "v2.0.0",
      name: "v2.0.0",
      published_at: "2026-02-01T00:00:00Z",
      body: "Line ".repeat(100),
      html_url: "https://github.com/org/repo/releases/tag/v2.0.0",
    },
    1,
  );
  assert.ok(longHtml.includes("notes-toggle"));
  assert.ok(longHtml.includes('rel="noopener noreferrer"'));
  assert.ok(longHtml.includes('href="https://github.com/org/repo/releases/tag/v2.0.0"'));
});

test("renderCompareMarkup and renderEmptyReleasesMarkup sanitize URLs and omit GitHub tags for external projects", () => {
  const compareHtml = renderCompareMarkup(
    { tag_name: "v1.0.0", published_at: "2026-01-01T00:00:00Z", body: "Fix crash in parser.", html_url: "javascript:evil()" },
    { tag_name: "v2.0.0", published_at: "2026-02-01T00:00:00Z", body: "Added new feature support.", html_url: "https://github.com/org/repo/releases/tag/v2.0.0" },
  );
  assert.ok(!compareHtml.includes("javascript:"));
  assert.ok(compareHtml.includes("TARGET RELEASE NOTES"));
  assert.ok(!compareHtml.includes("BASE RELEASE NOTES"));

  const externalEmpty = renderEmptyReleasesMarkup(
    { repository: "", website: "https://ubuntu.com/", releasesUrl: "https://releases.ubuntu.com/" },
    "External only",
  );
  assert.ok(externalEmpty.includes("UPSTREAM RELEASES"));
  assert.ok(externalEmpty.includes("OFFICIAL WEBSITE"));
  assert.ok(!externalEmpty.includes("GITHUB TAGS"));

  const githubEmpty = renderEmptyReleasesMarkup(
    { repository: "python/cpython", website: "https://www.python.org/", releasesUrl: "https://github.com/python/cpython/releases" },
    "No releases",
  );
  assert.ok(githubEmpty.includes("https://github.com/python/cpython/tags"));
});

test("index.html contains all DOM hooks expected by assets/app.js", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const id of [
    "search",
    "software-count",
    "categories",
    "software-grid",
    "release-section",
    "release-title",
    "release-description",
    "release-links",
    "close-releases",
    "release-status",
    "release-list",
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in index.html`);
  }
});

// Lightweight DOM stub for end-to-end initApp() regression tests
function createMockDom() {
  class FakeClassList {
    constructor(initial = []) {
      this.set = new Set(initial);
    }
    add(...names) {
      names.forEach((n) => this.set.add(n));
    }
    remove(...names) {
      names.forEach((n) => this.set.delete(n));
    }
    contains(name) {
      return this.set.has(name);
    }
    toggle(name) {
      if (this.set.has(name)) {
        this.set.delete(name);
        return false;
      }
      this.set.add(name);
      return true;
    }
  }

  const byId = new Map();
  const byClass = new Map();

  class FakeElement {
    constructor(tagName, id = "", classes = []) {
      this.tagName = tagName.toUpperCase();
      this.id = id;
      this.classList = new FakeClassList(classes);
      this.dataset = {};
      this.attributes = new Map();
      this.listeners = new Map();
      this.children = [];
      this.textContent = "";
      this.value = "";
      this.disabled = false;
      this._innerHTML = "";
      if (id) byId.set(id, this);
      classes.forEach((c) => byClass.set(c, this));
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(val) {
      this._innerHTML = String(val);
      this.children = [];
      // Register synthetic cards/buttons parsed from rendered markup when needed
      for (const match of this._innerHTML.matchAll(/data-slug="([^"]+)"/g)) {
        const card = new FakeElement("article", "", ["software-card"]);
        card.dataset.slug = match[1];
        this.children.push(card);
      }
      for (const match of this._innerHTML.matchAll(/data-category="([^"]+)"/g)) {
        const btn = new FakeElement("button", "", ["category-btn"]);
        btn.dataset.category = match[1];
        this.children.push(btn);
      }
      // Register dynamic release-tools child elements
      if (this.id === "release-tools") {
        new FakeElement("div", "compare-panel");
        new FakeElement("select", "compare-a");
        new FakeElement("select", "compare-b");
        new FakeElement("button", "compare-button");
        new FakeElement("div", "compare-result");
        new FakeElement("button", "load-older");
      }
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, event = {}) {
      for (const fn of this.listeners.get(type) || []) {
        fn(event);
      }
    }
    append(child) {
      this.children.push(child);
    }
    querySelectorAll(selector) {
      if (selector === ".software-card") {
        return this.children.filter((c) => c.classList.contains("software-card"));
      }
      if (selector === "button") {
        return this.children.filter((c) => c.tagName === "BUTTON");
      }
      return [];
    }
    scrollIntoView() {}
    focus() {}
    select() {}
    blur() {}
    setAttribute(k, v) {
      this.attributes.set(k, v);
    }
  }

  new FakeElement("div", "software-grid");
  new FakeElement("nav", "categories");
  new FakeElement("input", "search");
  new FakeElement("span", "software-count");
  new FakeElement("section", "catalog-section", ["catalog-section"]);
  new FakeElement("section", "release-section", ["hidden"]);
  new FakeElement("h2", "release-title");
  new FakeElement("p", "release-description");
  new FakeElement("div", "release-links");
  new FakeElement("button", "close-releases");
  new FakeElement("div", "release-status");
  new FakeElement("div", "release-list");

  const docListeners = new Map();
  const fakeDocument = {
    activeElement: null,
    querySelector(selector) {
      if (selector.startsWith("#")) return byId.get(selector.slice(1)) || null;
      if (selector.startsWith(".")) return byClass.get(selector.slice(1)) || null;
      return null;
    },
    createElement(tag) {
      const el = new FakeElement(tag);
      const originalDescriptor = Object.getOwnPropertyDescriptor(FakeElement.prototype, "id");
      let idVal = "";
      Object.defineProperty(el, "id", {
        get() {
          return idVal;
        },
        set(v) {
          idVal = v;
          if (v) byId.set(v, el);
        },
      });
      void originalDescriptor;
      return el;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  return { fakeDocument, byId };
}

async function flushMicrotasks() {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

test("initApp renders releases, fixes compare empty-selection bug, falls back to snapshot, and prevents stale races", async () => {
  const { fakeDocument, byId } = createMockDom();
  const prevDocument = globalThis.document;
  const prevFetch = globalThis.fetch;

  const catalogue = [
    {
      name: "Alpha",
      slug: "alpha",
      category: "Tools",
      description: "Alpha project",
      repository: "org/alpha",
      website: "https://alpha.example",
      releasesUrl: "https://github.com/org/alpha/releases",
    },
    {
      name: "Beta",
      slug: "beta",
      category: "Tools",
      description: "Beta project (rate-limited -> snapshot)",
      repository: "org/beta",
      website: "https://beta.example",
      releasesUrl: "https://github.com/org/beta/releases",
    },
    {
      name: "EmptyRepo",
      slug: "empty-repo",
      category: "Tools",
      description: "No GitHub releases",
      repository: "org/empty",
      website: "https://empty.example",
      releasesUrl: "https://github.com/org/empty/releases",
    },
    {
      name: "Ubuntu",
      slug: "ubuntu",
      category: "Operating Systems",
      description: "External release feed",
      repository: "",
      website: "https://ubuntu.com/",
      releasesUrl: "https://releases.ubuntu.com/",
    },
  ];

  let resolveSlowAlpha;
  let slowAlphaMode = false;
  const fetchedUrls = [];

  globalThis.document = fakeDocument;
  globalThis.fetch = async (url, options = {}) => {
    fetchedUrls.push(String(url));
    if (url === "./data/software.json") {
      return { ok: true, status: 200, json: async () => catalogue };
    }
    if (url.includes("/repos/org/alpha/releases")) {
      if (slowAlphaMode) {
        return new Promise((resolve, reject) => {
          options.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
          resolveSlowAlpha = () =>
            resolve({
              ok: true,
              status: 200,
              json: async () => [{ id: 99, tag_name: "v9.9.9", body: "Stale alpha" }],
            });
        });
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 2, tag_name: "v2.0.0", published_at: "2026-02-01T00:00:00Z", body: "Added new streaming mode.", html_url: "https://github.com/org/alpha/releases/tag/v2.0.0" },
          { id: 1, tag_name: "v1.0.0", published_at: "2026-01-01T00:00:00Z", body: "Fix crash on startup.", html_url: "https://github.com/org/alpha/releases/tag/v1.0.0" },
        ],
      };
    }
    if (url.includes("/repos/org/beta/releases")) {
      return {
        ok: false,
        status: 403,
        headers: new Map(),
      };
    }
    if (url === "./data/releases/beta.json") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          software: "Beta",
          repository: "org/beta",
          fetched_at: "2026-12-21T10:55:47Z",
          release_count: 2,
          releases: [
            { id: 20, tag_name: "v2.0.0", body: "Snapshot v2", html_url: "https://github.com/org/beta/releases/tag/v2.0.0" },
            { id: 10, tag_name: "v1.0.0", body: "Snapshot v1", html_url: "https://github.com/org/beta/releases/tag/v1.0.0" },
          ],
        }),
      };
    }
    if (url.includes("/repos/org/empty/releases")) {
      return { ok: true, status: 200, json: async () => [] };
    }
    return { ok: false, status: 404, headers: new Map() };
  };

  try {
    initApp();
    await flushMicrotasks();

    const cards = byId.get("software-grid").querySelectorAll(".software-card");
    assert.equal(cards.length, 4);

    // 1. Clicking Alpha renders releases cleanly (regression for missing renderReleases)
    cards.find((c) => c.dataset.slug === "alpha").dispatch("click");
    await flushMicrotasks();
    assert.ok(byId.get("release-list").innerHTML.includes("v2.0.0"));
    assert.ok(byId.get("release-list").innerHTML.includes("v1.0.0"));
    assert.equal(byId.get("compare-a").value, "1");
    assert.equal(byId.get("compare-b").value, "0");

    // 2. Regression: empty #compare-a must NOT silently become index 0 (Number("") === 0)
    byId.get("compare-a").value = "";
    byId.get("compare-b").value = "1";
    byId.get("compare-button").dispatch("click");
    assert.equal(byId.get("compare-result").textContent, "Select both versions to compare.");

    // Same release index rejected even without id
    byId.get("compare-a").value = "0";
    byId.get("compare-b").value = "0";
    byId.get("compare-button").dispatch("click");
    assert.equal(byId.get("compare-result").textContent, "Choose two different releases.");

    // Valid comparison renders markup
    byId.get("compare-a").value = "1";
    byId.get("compare-b").value = "0";
    byId.get("compare-button").dispatch("click");
    assert.ok(byId.get("compare-result").innerHTML.includes("compare-summary"));

    // 3. Rate-limited Beta seamlessly falls back to archived snapshot
    cards.find((c) => c.dataset.slug === "beta").dispatch("click");
    await flushMicrotasks();
    assert.ok(byId.get("release-status").textContent.includes("SHOWING ARCHIVED SNAPSHOT"));
    assert.ok(byId.get("release-list").innerHTML.includes("Snapshot v2"));

    // 4. Empty GitHub Releases renders helpful links and hides release tools
    cards.find((c) => c.dataset.slug === "empty-repo").dispatch("click");
    await flushMicrotasks();
    assert.ok(byId.get("release-list").innerHTML.includes("https://github.com/org/empty/tags"));
    assert.equal(byId.get("release-tools").classList.contains("hidden"), true);

    // 5. External-only project (Ubuntu) never calls api.github.com
    const beforeUbuntuCalls = fetchedUrls.length;
    cards.find((c) => c.dataset.slug === "ubuntu").dispatch("click");
    await flushMicrotasks();
    const ubuntuCalls = fetchedUrls.slice(beforeUbuntuCalls);
    assert.ok(!ubuntuCalls.some((u) => u.includes("api.github.com")));
    assert.ok(byId.get("release-list").innerHTML.includes("https://releases.ubuntu.com/"));

    // 6. Race condition test: slow Alpha clicked, then Beta clicked before Alpha finishes
    slowAlphaMode = true;
    cards.find((c) => c.dataset.slug === "alpha").dispatch("click");
    cards.find((c) => c.dataset.slug === "beta").dispatch("click");
    if (resolveSlowAlpha) resolveSlowAlpha();
    await flushMicrotasks();
    assert.equal(byId.get("release-title").textContent, "Beta releases");
    assert.ok(byId.get("release-list").innerHTML.includes("Snapshot v2"));
  } finally {
    globalThis.document = prevDocument;
    globalThis.fetch = prevFetch;
  }
});
