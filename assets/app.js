const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const API_HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};
const NOTES_PREVIEW_LIMIT = 280;
const NOTES_MAX_LENGTH = 6000;

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function safeUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

export function isValidRepository(repo) {
  return typeof repo === "string" && REPO_PATTERN.test(repo.trim());
}

export function resolveSourceLabel(item) {
  if (isValidRepository(item?.repository)) {
    return item.repository.trim();
  }
  const fallback = safeUrl(item?.releasesUrl) || safeUrl(item?.website);
  if (fallback) {
    try {
      return new URL(fallback).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }
  return "";
}

export function formatReleaseDate(value) {
  if (!value) return "Date unavailable";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Date unavailable";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function filterSoftware(software, category, query) {
  const normalizedQuery = String(query ?? "").trim().toLowerCase();
  return software.filter((item) => {
    const matchesCategory = category === "All" || item.category === category;
    if (!matchesCategory) return false;
    if (!normalizedQuery) return true;
    const haystack = [item.name, item.category, item.description, item.repository]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export function classifyNotes(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*#>]+\s*/, "").trim())
    .filter((line) => line.length > 12);

  const groups = {
    Breaking: [],
    Features: [],
    Fixes: [],
    Security: [],
    Other: [],
  };

  for (const line of lines) {
    const lower = line.toLowerCase();
    const key = /breaking|incompatib|removed api|migration/.test(lower)
      ? "Breaking"
      : /security|cve-|vulnerab|exploit/.test(lower)
        ? "Security"
        : /fix|bug|crash|patch|correct/.test(lower)
          ? "Fixes"
          : /add|new |introduc|support for|feature/.test(lower)
            ? "Features"
            : "Other";

    if (groups[key].length < 5) {
      groups[key].push(line.slice(0, 240));
    }
  }

  return groups;
}

function renderNoteList(items) {
  if (!items.length) {
    return '<p class="no-notes">No matching notes found.</p>';
  }
  return `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
}

export function renderReleaseItemMarkup(release, index) {
  const version = release.tag_name || release.name || `Release ${index + 1}`;
  const title = release.name || release.tag_name || "Release";
  const date = formatReleaseDate(release.published_at || release.created_at);
  const rawBody = typeof release.body === "string" ? release.body.trim() : "";
  const fullNotes = rawBody
    ? rawBody.slice(0, NOTES_MAX_LENGTH) + (rawBody.length > NOTES_MAX_LENGTH ? "\n…" : "")
    : "No release notes provided.";
  const isLong = rawBody.length > NOTES_PREVIEW_LIMIT || fullNotes.split(/\r?\n/).length > 4;
  const href = safeUrl(release.html_url);
  const badges =
    (release.prerelease ? '<span class="prerelease">PRE-RELEASE</span>' : "") +
    (release.draft ? '<span class="prerelease">DRAFT</span>' : "");
  const sourceLink = href
    ? `<a class="release-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">SOURCE NOTES ↗</a>`
    : "";
  const toggleBtn = isLong
    ? `<button type="button" class="notes-toggle" aria-expanded="false">EXPAND NOTES</button>`
    : "";

  return (
    `<article class="release-item">` +
      `<div>` +
        `<div class="release-version">${esc(version)}</div>` +
        `<div class="release-date">${esc(date)}</div>` +
      `</div>` +
      `<div>` +
        `<div class="release-name">${esc(title)}${badges}</div>` +
        `<div class="release-notes">${esc(fullNotes)}</div>` +
        toggleBtn +
      `</div>` +
      sourceLink +
    `</article>`
  );
}

export function renderCompareMarkup(releaseA, releaseB) {
  const groupsA = classifyNotes(releaseA.body);
  const groupsB = classifyNotes(releaseB.body);
  const groupNames = ["Breaking", "Features", "Fixes", "Security", "Other"];
  const urlA = safeUrl(releaseA.html_url);
  const urlB = safeUrl(releaseB.html_url);
  const links = [
    urlA
      ? `<a href="${esc(urlA)}" target="_blank" rel="noopener noreferrer">BASE RELEASE NOTES ↗</a>`
      : "",
    urlB
      ? `<a href="${esc(urlB)}" target="_blank" rel="noopener noreferrer">TARGET RELEASE NOTES ↗</a>`
      : "",
  ].filter(Boolean).join("");

  return (
    `<div class="compare-summary">` +
      `<div>` +
        `<span>BASE</span>` +
        `<strong>${esc(releaseA.tag_name || releaseA.name || "Base")}</strong>` +
        `<small>${esc(formatReleaseDate(releaseA.published_at || releaseA.created_at))}</small>` +
      `</div>` +
      `<div class="compare-arrow" aria-hidden="true">→</div>` +
      `<div>` +
        `<span>TARGET</span>` +
        `<strong>${esc(releaseB.tag_name || releaseB.name || "Target")}</strong>` +
        `<small>${esc(formatReleaseDate(releaseB.published_at || releaseB.created_at))}</small>` +
      `</div>` +
    `</div>` +
    `<p class="compare-disclaimer">Release-note keyword analysis only. This is not a source-code diff and may miss changes not described in the notes.</p>` +
    groupNames
      .map(
        (group) =>
          `<div class="change-group">` +
            `<h4>${esc(group)}</h4>` +
            `<div class="change-columns">` +
              `<div><b>BASE NOTES</b>${renderNoteList(groupsA[group])}</div>` +
              `<div><b>TARGET NOTES</b>${renderNoteList(groupsB[group])}</div>` +
            `</div>` +
          `</div>`,
      )
      .join("") +
    (links ? `<div class="compare-links">${links}</div>` : "")
  );
}

export function renderEmptyReleasesMarkup(item, message) {
  const links = [];
  const releasesHref = safeUrl(item?.releasesUrl);
  const websiteHref = safeUrl(item?.website);
  const tagsHref = isValidRepository(item?.repository)
    ? safeUrl(`https://github.com/${item.repository.trim()}/tags`)
    : "";

  if (releasesHref) {
    links.push(
      `<a class="release-link" href="${esc(releasesHref)}" target="_blank" rel="noopener noreferrer">UPSTREAM RELEASES ↗</a>`,
    );
  }
  if (tagsHref) {
    links.push(
      `<a class="release-link" href="${esc(tagsHref)}" target="_blank" rel="noopener noreferrer">GITHUB TAGS ↗</a>`,
    );
  }
  if (websiteHref) {
    links.push(
      `<a class="release-link" href="${esc(websiteHref)}" target="_blank" rel="noopener noreferrer">OFFICIAL WEBSITE ↗</a>`,
    );
  }

  return (
    `<div class="release-empty">` +
      `<p>${esc(message)}</p>` +
      (links.length ? `<div class="release-empty-links">${links.join("")}</div>` : "") +
    `</div>`
  );
}

export function initApp() {
  const state = {
    software: [],
    category: "All",
    query: "",
    selected: null,
    releases: [],
    page: 1,
    source: "none",
    loading: false,
    requestId: 0,
    abortController: null,
  };

  const $ = (selector) => document.querySelector(selector);
  const grid = $("#software-grid");
  const categories = $("#categories");
  const search = $("#search");
  const closeReleasesBtn = $("#close-releases");

  if (!grid || !categories || !search || !closeReleasesBtn) {
    return state;
  }

  function updateSoftwareCount(visibleCount) {
    const countEl = $("#software-count");
    if (!countEl) return;
    const total = state.software.length;
    const isFiltered = state.category !== "All" || state.query.trim() !== "";
    countEl.textContent = isFiltered
      ? `SHOWING ${visibleCount} OF ${total} SOFTWARE PROJECTS`
      : `${total} SOFTWARE PROJECTS INDEXED`;
  }

  function renderProjectLinks(item) {
    const container = $("#release-links");
    if (!container) return;
    const links = [];
    const websiteHref = safeUrl(item.website);
    const releasesHref = safeUrl(item.releasesUrl);
    if (websiteHref) {
      links.push(
        `<a class="release-link" href="${esc(websiteHref)}" target="_blank" rel="noopener noreferrer">OFFICIAL WEBSITE ↗</a>`,
      );
    }
    if (releasesHref) {
      links.push(
        `<a class="release-link" href="${esc(releasesHref)}" target="_blank" rel="noopener noreferrer">UPSTREAM RELEASES ↗</a>`,
      );
    }
    container.innerHTML = links.join("");
  }

  function renderCategories() {
    const all = ["All", ...new Set(state.software.map((item) => item.category))];
    categories.innerHTML = all
      .map((category) => {
        const active = state.category === category;
        return (
          `<button type="button" class="category-btn${active ? " active" : ""}" ` +
          `aria-pressed="${active ? "true" : "false"}" data-category="${esc(category)}">` +
          `${esc(category.toUpperCase())}</button>`
        );
      })
      .join("");

    categories.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        state.category = button.dataset.category || "All";
        renderCategories();
        renderGrid();
      });
    });
  }

  function renderGrid() {
    const rows = filterSoftware(state.software, state.category, state.query);
    updateSoftwareCount(rows.length);
    if (!rows.length) {
      grid.innerHTML =
        '<div class="empty">No matching software. Try another search or category.</div>';
      return;
    }

    grid.innerHTML = rows
      .map((item) => {
        const source = resolveSourceLabel(item);
        return (
          `<article class="software-card" tabindex="0" role="button" ` +
          `aria-label="Inspect ${esc(item.name)} releases" data-slug="${esc(item.slug)}">` +
            `<div class="card-top">` +
              `<span class="software-icon" aria-hidden="true">${esc(item.icon || "◇")}</span>` +
              `<span class="category-tag">${esc(item.category)}</span>` +
            `</div>` +
            `<h3>${esc(item.name)}</h3>` +
            `<p>${esc(item.description)}</p>` +
            `<div class="card-bottom">` +
              `<span>EXPLORE RELEASES ↗</span>` +
              `<span class="source">${esc(source)}</span>` +
            `</div>` +
          `</article>`
        );
      })
      .join("");

    grid.querySelectorAll(".software-card").forEach((card) => {
      const open = () => showReleases(card.dataset.slug);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      });
    });
  }

  function ensureTools() {
    if ($("#release-tools")) return;
    const section = $("#release-section");
    const tools = document.createElement("div");
    tools.id = "release-tools";
    tools.innerHTML =
      `<div id="compare-panel" class="compare-panel">` +
        `<div>` +
          `<p class="eyebrow">03 / VERSION COMPARISON</p>` +
          `<h3>Compare two releases</h3>` +
          `<p class="release-description">Choose any two versions to inspect their dates and release-note differences.</p>` +
        `</div>` +
        `<div class="compare-controls">` +
          `<label>OLDER / BASE VERSION` +
            `<select id="compare-a"><option value="">Select version</option></select>` +
          `</label>` +
          `<label>NEWER / TARGET VERSION` +
            `<select id="compare-b"><option value="">Select version</option></select>` +
          `</label>` +
          `<button id="compare-button" type="button" class="compare-button">COMPARE VERSIONS</button>` +
        `</div>` +
        `<div id="compare-result" class="compare-result"></div>` +
      `</div>` +
      `<div class="pagination-wrap">` +
        `<button id="load-older" type="button" class="category-btn">LOAD OLDER RELEASES</button>` +
      `</div>`;
    section.append(tools);
    $("#compare-button").addEventListener("click", compareVersions);
    $("#load-older").addEventListener("click", loadMoreReleases);
  }

  function populateCompare() {
    const selectA = $("#compare-a");
    const selectB = $("#compare-b");
    const comparePanel = $("#compare-panel");
    if (!selectA || !selectB || !comparePanel) return;

    if (state.releases.length < 2) {
      comparePanel.classList.add("hidden");
      selectA.innerHTML = '<option value="">Select version</option>';
      selectB.innerHTML = '<option value="">Select version</option>';
      return;
    }

    comparePanel.classList.remove("hidden");
    const prevA = selectA.value;
    const prevB = selectB.value;
    const options = state.releases
      .map(
        (release, index) =>
          `<option value="${index}">${esc(release.tag_name || release.name || `Release ${index + 1}`)}</option>`,
      )
      .join("");

    selectA.innerHTML = `<option value="">Select version</option>${options}`;
    selectB.innerHTML = `<option value="">Select version</option>${options}`;

    const maxIndex = state.releases.length - 1;
    const validPrev = (value) =>
      value !== "" && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= maxIndex;

    selectA.value = validPrev(prevA) ? prevA : String(maxIndex);
    selectB.value = validPrev(prevB) ? prevB : "0";
  }

  function renderReleases() {
    const list = $("#release-list");
    if (!list) return;

    if (!state.releases.length) {
      list.classList.add("is-empty");
      const message = isValidRepository(state.selected?.repository)
        ? `No public GitHub Releases were found for ${state.selected.repository}. This project may publish versions via Git tags or its official website.`
        : "This project publishes releases outside GitHub. Use the official links below to browse its release history.";
      list.innerHTML = renderEmptyReleasesMarkup(state.selected, message);
      populateCompare();
      return;
    }

    list.classList.remove("is-empty");
    list.innerHTML = state.releases
      .map((release, index) => renderReleaseItemMarkup(release, index))
      .join("");

    list.querySelectorAll(".notes-toggle").forEach((button) => {
      button.addEventListener("click", () => {
        const notesEl = button.previousElementSibling;
        if (!notesEl) return;
        const expanded = notesEl.classList.toggle("expanded");
        button.setAttribute("aria-expanded", expanded ? "true" : "false");
        button.textContent = expanded ? "COLLAPSE NOTES" : "EXPAND NOTES";
      });
    });

    populateCompare();
  }

  function compareVersions() {
    const selectA = $("#compare-a");
    const selectB = $("#compare-b");
    const output = $("#compare-result");
    if (!selectA || !selectB || !output) return;

    const rawA = selectA.value;
    const rawB = selectB.value;
    if (rawA === "" || rawB === "") {
      output.textContent = "Select both versions to compare.";
      return;
    }

    const idxA = Number(rawA);
    const idxB = Number(rawB);
    const releaseA = Number.isInteger(idxA) ? state.releases[idxA] : undefined;
    const releaseB = Number.isInteger(idxB) ? state.releases[idxB] : undefined;

    if (!releaseA || !releaseB) {
      output.textContent = "Select both versions to compare.";
      return;
    }
    if (idxA === idxB) {
      output.textContent = "Choose two different releases.";
      return;
    }

    output.innerHTML = renderCompareMarkup(releaseA, releaseB);
  }

  async function fetchReleasePage(item, page, signal) {
    if (!isValidRepository(item.repository)) {
      throw new Error("No GitHub repository configured for this project.");
    }
    const url = `https://api.github.com/repos/${item.repository.trim()}/releases?per_page=100&page=${page}`;
    const response = await fetch(url, { headers: API_HEADERS, signal });
    if (response.status === 404) {
      throw new Error("No public GitHub Releases found for this repository.");
    }
    if (response.status === 403 || response.status === 429) {
      const reset = response.headers.get("X-RateLimit-Reset");
      const resetHint = reset
        ? `Try again after ${new Date(Number(reset) * 1000).toLocaleTimeString()}.`
        : "Please wait and try again.";
      throw new Error(`GitHub API rate limit reached. ${resetHint}`);
    }
    if (!response.ok) {
      throw new Error(`Release source returned HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) {
      throw new Error("Unexpected release API response.");
    }
    return data;
  }

  async function fetchSnapshot(item, signal) {
    const response = await fetch(`./data/releases/${encodeURIComponent(item.slug)}.json`, {
      signal,
    });
    if (!response.ok) return null;
    const snapshot = await response.json();
    if (!snapshot || !Array.isArray(snapshot.releases)) return null;
    return snapshot;
  }

  async function showReleases(slug) {
    const item = state.software.find((entry) => entry.slug === slug);
    if (!item) return;

    if (state.abortController) {
      state.abortController.abort();
    }
    const controller = new AbortController();
    state.abortController = controller;
    state.requestId += 1;
    const requestId = state.requestId;

    state.selected = item;
    state.releases = [];
    state.page = 1;
    state.source = "none";
    state.loading = false;

    const section = $("#release-section");
    section.classList.remove("hidden");
    $("#release-title").textContent = `${item.name} releases`;
    $("#release-description").textContent = item.description;
    renderProjectLinks(item);
    $("#release-list").innerHTML = "";
    $("#release-list").classList.remove("is-empty");
    ensureTools();
    $("#compare-result").innerHTML = "";
    $("#compare-a").value = "";
    $("#compare-b").value = "";
    $("#release-tools").classList.add("hidden");
    $("#load-older").disabled = true;
    $("#load-older").textContent = "LOADING RELEASES…";
    section.scrollIntoView({ behavior: "smooth", block: "start" });

    if (!isValidRepository(item.repository)) {
      $("#release-status").textContent = "EXTERNAL RELEASE SOURCE · NO GITHUB RELEASES FEED";
      try {
        const snapshot = await fetchSnapshot(item, controller.signal);
        if (requestId !== state.requestId) return;
        if (snapshot && snapshot.releases.length) {
          state.releases = snapshot.releases;
          state.source = "snapshot";
          renderReleases();
          $("#release-tools").classList.remove("hidden");
          $("#load-older").disabled = true;
          $("#load-older").textContent = "COMPLETE SNAPSHOT LOADED";
          $("#release-status").textContent =
            `SHOWING ARCHIVED SNAPSHOT · ${snapshot.releases.length} RELEASES · CAPTURED ${snapshot.fetched_at || "UNKNOWN"}`;
          return;
        }
      } catch (err) {
        if (err?.name === "AbortError" || requestId !== state.requestId) return;
      }
      renderReleases();
      return;
    }

    $("#release-status").textContent =
      `FETCHING RELEASE HISTORY FROM ${item.repository.toUpperCase()}…`;

    try {
      const releases = await fetchReleasePage(item, 1, controller.signal);
      if (requestId !== state.requestId) return;
      state.releases = releases;
      state.source = "api";
      renderReleases();

      if (!releases.length) {
        $("#release-status").textContent =
          `0 GITHUB RELEASES FOUND FOR ${item.repository.toUpperCase()} · CHECK TAGS OR OFFICIAL SITE`;
        $("#release-tools").classList.add("hidden");
        return;
      }

      $("#release-tools").classList.remove("hidden");
      $("#release-status").textContent =
        `LOADED ${releases.length} RELEASES · PAGE 1 · SOURCE: GITHUB API`;
      $("#load-older").disabled = releases.length < 100;
      $("#load-older").textContent =
        releases.length < 100 ? "ALL AVAILABLE RELEASES LOADED" : "LOAD OLDER RELEASES";
    } catch (apiError) {
      if (apiError?.name === "AbortError" || requestId !== state.requestId) return;

      try {
        const snapshot = await fetchSnapshot(item, controller.signal);
        if (requestId !== state.requestId) return;

        if (snapshot && snapshot.releases.length) {
          state.releases = snapshot.releases;
          state.page = 1;
          state.source = "snapshot";
          renderReleases();
          $("#release-tools").classList.remove("hidden");
          $("#release-status").textContent =
            `SHOWING ARCHIVED SNAPSHOT · ${snapshot.releases.length} RELEASES · ` +
            `CAPTURED ${snapshot.fetched_at || "UNKNOWN"} · LIVE API: ${apiError.message}`;
          $("#load-older").disabled = true;
          $("#load-older").textContent = "COMPLETE SNAPSHOT LOADED";
          return;
        }

        if (snapshot && snapshot.releases.length === 0) {
          state.releases = [];
          state.source = "snapshot";
          renderReleases();
          $("#release-tools").classList.add("hidden");
          $("#release-status").textContent =
            `0 GITHUB RELEASES ARCHIVED FOR ${item.repository.toUpperCase()} · LIVE API: ${apiError.message}`;
          return;
        }
      } catch (snapshotError) {
        if (snapshotError?.name === "AbortError" || requestId !== state.requestId) return;
      }

      $("#release-status").textContent =
        `${apiError.message} · Open the upstream release page for alternate history.`;
      const list = $("#release-list");
      list.classList.add("is-empty");
      list.innerHTML = renderEmptyReleasesMarkup(
        item,
        `${apiError.message} Open the upstream release links below to inspect version history directly.`,
      );
      $("#release-tools").classList.add("hidden");
    }
  }

  async function loadMoreReleases() {
    if (state.loading || !state.selected || state.source !== "api") return;
    const requestId = state.requestId;
    const item = state.selected;
    const signal = state.abortController?.signal;

    state.loading = true;
    const button = $("#load-older");
    button.disabled = true;
    button.textContent = `FETCHING PAGE ${state.page + 1}…`;

    try {
      const next = await fetchReleasePage(item, state.page + 1, signal);
      if (requestId !== state.requestId) return;

      if (!next.length) {
        button.disabled = true;
        button.textContent = "ALL AVAILABLE RELEASES LOADED";
        $("#release-status").textContent =
          `LOADED ${state.releases.length} RELEASES · COMPLETE PUBLIC GITHUB RELEASE HISTORY`;
        return;
      }

      state.page += 1;
      state.releases.push(...next);
      renderReleases();
      button.disabled = next.length < 100;
      button.textContent =
        next.length < 100 ? "ALL AVAILABLE RELEASES LOADED" : "LOAD OLDER RELEASES";
      $("#release-status").textContent =
        `LOADED ${state.releases.length} RELEASES · PAGE ${state.page} · SOURCE: GITHUB API`;
    } catch (error) {
      if (error?.name === "AbortError" || requestId !== state.requestId) return;
      button.disabled = false;
      button.textContent = "RETRY LOADING OLDER RELEASES";
      $("#release-status").textContent = error.message;
    } finally {
      if (requestId === state.requestId) {
        state.loading = false;
      }
    }
  }

  async function loadCatalogue() {
    try {
      const response = await fetch("./data/software.json");
      if (!response.ok) throw new Error("Could not load catalogue");
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error("Invalid catalogue format");
      state.software = items.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }),
      );
      renderCategories();
      renderGrid();
    } catch {
      grid.innerHTML =
        '<div class="empty">Catalogue could not be loaded. Run this site through a local HTTP server.</div>';
      const countEl = $("#software-count");
      if (countEl) countEl.textContent = "CATALOGUE UNAVAILABLE";
    }
  }

  function closeReleases() {
    if (state.abortController) {
      state.abortController.abort();
      state.abortController = null;
    }
    state.requestId += 1;
    state.loading = false;
    $("#release-section").classList.add("hidden");
    const catalog = document.querySelector(".catalog-section");
    if (catalog) {
      catalog.scrollIntoView({ behavior: "smooth" });
    }
  }

  search.addEventListener("input", () => {
    state.query = search.value;
    renderGrid();
  });

  closeReleasesBtn.addEventListener("click", closeReleases);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping =
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    if (event.key === "/" && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      search.focus();
      search.select();
      return;
    }

    if (event.key === "Escape") {
      if (document.activeElement === search) {
        if (search.value) {
          search.value = "";
          state.query = "";
          renderGrid();
        } else {
          search.blur();
        }
      } else if (!isTyping && !$("#release-section").classList.contains("hidden")) {
        closeReleases();
      }
    }
  });

  loadCatalogue();
  return state;
}

if (typeof document !== "undefined") {
  initApp();
}
