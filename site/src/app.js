// ClearView & Words of Jesus — zero-dependency interactive reading experience.

const ARC_META = [
  { id: "all", title: "All 329", sub: "Complete sequence" },
  { id: "invitation", title: "I. Invitation", sub: "Galilee — open door" },
  { id: "urgency", title: "II. Urgency", sub: "Middle ministry — pressing" },
  { id: "grief", title: "III. Grief", sub: "Jerusalem & Gethsemane" },
  { id: "tenderness", title: "IV. Tenderness", sub: "Post-resurrection" },
  { id: "ascended", title: "V. Ascended", sub: "Acts & Revelation" },
];

const ARC_LABELS = {
  invitation: "Invitation",
  urgency: "Urgency",
  grief: "Grief",
  tenderness: "Tenderness",
  ascended: "Ascended",
};

const STATUS_LABELS = {
  verified: "Verified",
  draft: "Draft",
  scaffold: "Scaffold",
};

const AUDIENCE_LABELS = {
  crowds: "Crowds",
  disciples: "Disciples",
  religious_leaders: "Religious Leaders",
  individuals: "Individuals",
  churches: "Churches",
  father: "To the Father",
  demons_or_nature: "Demons & Nature",
};

const state = {
  data: null,
  manifest: null,
  audioManifest: { schema_version: 1, acts: {}, passages: {} },
  route: "front-door",
  frontFilter: "all",
  openedCards: new Set(),
  bookmarks: new Set(),
  lastReadId: null,
  pendingPassageSlug: null,
  pendingOpenSearch: false,
  openDrawerPassageId: null,
  drawerFocus: null,
  searchFocus: null,
  renderedRoute: null,
  fontScale: 1.0,
  voice: {
    mode: "continuous",
    showContext: false,
    arc: "all",
    audience: "all",
    book: "all",
    otBook: "all",
    query: "",
    onlyEcho: false,
    onlyVerified: false,
    onlyBookmarked: false,
    limit: 40,
  },
  voiceToolsOpen: null,
  oneThingTab: "guide",
  activePathId: null,
  clearviewMode: "full",
  clearviewSection: 1,
  cvTocOpen: false,
  honestyFilter: { E: true, I: true, S: true, steelman: true },
  companionTab: "craft",
};

function passageSlug(p) {
  return String(p.reference || p.id || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function findPassageBySlug(slug) {
  if (!state.data || !slug) return null;
  const target = String(slug).toLowerCase();
  return state.data.passages.find((p) => passageSlug(p) === target || p.id === slug) || null;
}

function passageDeepLink(p) {
  return `${window.location.origin}${window.location.pathname}#voice/${passageSlug(p)}`;
}

function loadLocalPrefs() {
  try {
    const rawMarks = window.localStorage.getItem("cv-bookmarks");
    if (rawMarks) {
      const parsed = JSON.parse(rawMarks);
      if (Array.isArray(parsed)) state.bookmarks = new Set(parsed);
    }
    const lastId = window.localStorage.getItem("cv-last-read");
    if (lastId) state.lastReadId = lastId;
  } catch (_) {
    // ignore storage errors in private mode
  }
}

function recordLastRead(passageId) {
  if (!passageId) return;
  state.lastReadId = passageId;
  try {
    window.localStorage.setItem("cv-last-read", passageId);
  } catch (_) {
    // ignore
  }
}

function toggleBookmark(passageId) {
  if (!passageId) return;
  if (state.bookmarks.has(passageId)) {
    state.bookmarks.delete(passageId);
  } else {
    state.bookmarks.add(passageId);
  }
  try {
    window.localStorage.setItem("cv-bookmarks", JSON.stringify([...state.bookmarks]));
  } catch (_) {
    // ignore
  }
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

// ---- Dual-Backend Audio Controller (Human Recording Hook -> Browser Speech Preview) ----
const player = {
  queue: [],
  index: -1,
  playing: false,
  paused: false,
  rate: 1.0,
  backend: "none", // "human" | "speech" | "none"
  audioEl: null,
  wakeLock: null,
  token: 0,
  speechError: false,

  async acquireWakeLock() {
    if (!("wakeLock" in navigator) || this.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request("screen");
      this.wakeLock.addEventListener("release", () => {
        this.wakeLock = null;
      });
    } catch (_) {
      // Wake Lock is optional (e.g. low battery or background tab)
    }
  },

  releaseWakeLock() {
    if (!this.wakeLock) return;
    const wl = this.wakeLock;
    this.wakeLock = null;
    wl.release().catch(() => {});
  },

  updateMediaSession(p) {
    if (!("mediaSession" in navigator)) return;
    if (!p || (!this.playing && !this.paused)) {
      navigator.mediaSession.playbackState = "none";
      return;
    }
    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: p.reference,
          artist: "Words of Jesus",
          album: ARC_LABELS[p.arc_phase] ? `Act — ${ARC_LABELS[p.arc_phase]}` : "The Voice",
          artwork: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          ],
        });
      }
      navigator.mediaSession.playbackState = this.playing ? "playing" : "paused";
      navigator.mediaSession.setActionHandler("play", () => {
        if (this.paused) this.togglePause();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        if (this.playing) this.togglePause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => this.prev());
      navigator.mediaSession.setActionHandler("nexttrack", () => this.next());
      navigator.mediaSession.setActionHandler("stop", () => this.stop());
    } catch (_) {
      // Ignore partial MediaSession implementations
    }
  },

  current() {
    return this.index >= 0 && this.index < this.queue.length ? this.queue[this.index] : null;
  },

  humanEntryFor(p) {
    if (!p || !state.audioManifest) return null;
    const byPassage = state.audioManifest.passages?.[p.id];
    if (byPassage && byPassage.url) return byPassage;
    return null;
  },

  stop(silent = false) {
    this.speechError = false;
    this.token++;
    this.playing = false;
    this.paused = false;
    this.backend = "none";
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl.pause();
      this.audioEl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    this.releaseWakeLock();
    this.updateMediaSession(null);
    if (!silent) updateListenUI();
  },

  startQueue(passages, startIndex = 0) {
    if (!passages.length) return;
    this.stop(true);
    this.queue = passages;
    this.index = Math.max(0, Math.min(startIndex, passages.length - 1));
    this.playCurrent();
  },

  playCurrent() {
    const p = this.current();
    if (!p) {
      this.stop();
      return;
    }
    recordLastRead(p.id);
    const myToken = ++this.token;
    this.playing = true;
    this.paused = false;
    this.acquireWakeLock();
    this.updateMediaSession(p);

    const human = this.humanEntryFor(p);
    if (human) {
      this.backend = "human";
      const el = new Audio(human.url);
      el.playbackRate = this.rate;
      this.audioEl = el;
      el.onended = () => {
        if (this.token !== myToken) return;
        this.next();
      };
      el.onerror = () => {
        if (this.token !== myToken) return;
        // Fall back honestly to speech preview if a local audio file is unreachable
        this.audioEl = null;
        this.speakBrowser(p, myToken);
      };
      el.play().catch(() => {
        if (this.token !== myToken) return;
        this.audioEl = null;
        this.speakBrowser(p, myToken);
      });
      updateListenUI(true);
      return;
    }

    this.speakBrowser(p, myToken);
  },

  speakBrowser(p, myToken) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      this.stop(true);
      this.speechError = true;
      updateListenUI();
      return;
    }
    window.speechSynthesis.cancel();
    this.backend = "speech";
    const utter = new SpeechSynthesisUtterance(p.spoken_text);
    utter.rate = this.rate;
    utter.onend = () => {
      if (this.token !== myToken) return;
      this.next();
    };
    utter.onerror = () => {
      if (this.token !== myToken) return;
      this.stop(true);
      this.speechError = true;
      updateListenUI();
    };
    window.speechSynthesis.speak(utter);
    updateListenUI(true);
  },

  togglePause() {
    if (!this.playing && !this.paused) {
      const list = getFilteredPassages();
      if (list.length) this.startQueue(list, Math.max(0, this.index));
      return;
    }
    if (this.backend === "human" && this.audioEl) {
      if (this.paused) {
        this.audioEl.play();
        this.paused = false;
        this.playing = true;
        this.acquireWakeLock();
      } else {
        this.audioEl.pause();
        this.paused = true;
        this.playing = false;
        this.releaseWakeLock();
      }
      this.updateMediaSession(this.current());
      updateListenUI();
      return;
    }
    if (this.backend === "speech" && "speechSynthesis" in window) {
      if (this.paused) {
        window.speechSynthesis.resume();
        this.paused = false;
        this.playing = true;
        this.acquireWakeLock();
      } else {
        window.speechSynthesis.pause();
        this.paused = true;
        this.playing = false;
        this.releaseWakeLock();
      }
      this.updateMediaSession(this.current());
      updateListenUI();
    }
  },

  prev() {
    if (!this.queue.length) return;
    this.index = Math.max(0, this.index - 1);
    this.playCurrent();
  },

  next() {
    if (!this.queue.length) return;
    if (this.index + 1 >= this.queue.length) {
      this.stop();
      return;
    }
    this.index += 1;
    this.playCurrent();
  },

  setRate(rate) {
    this.rate = rate;
    if (this.backend === "human" && this.audioEl) {
      this.audioEl.playbackRate = rate;
    } else if (this.playing) {
      this.playCurrent();
    }
    updateListenUI();
  },
};

function updateListenUI(scrollToActive = false) {
  const cur = player.current();
  const activeId = (player.playing || player.paused) && cur ? cur.id : null;

  document.querySelectorAll(".cont-entry").forEach((el) => {
    const isNow = el.dataset.passageId === activeId;
    el.classList.toggle("speaking", isNow);
    if (isNow && scrollToActive) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  const playBtn = document.getElementById("listen-play-pause");
  if (playBtn) {
    playBtn.textContent = player.playing ? "Pause" : player.paused ? "Resume" : "Listen";
  }
  const nowEl = document.getElementById("listen-now");
  const subEl = document.getElementById("listen-sub");
  if (nowEl && subEl) {
    if (activeId && cur) {
      const pos = `${player.index + 1} of ${player.queue.length}`;
      nowEl.textContent = `${player.paused ? "Paused" : "Listening"}: ${cur.reference} (${pos})`;
      subEl.textContent =
        player.backend === "human"
          ? "Human recording (audio-manifest.json)"
          : "Browser speech preview";
    } else {
      const count = getFilteredPassages().length;
      const humanCount = Object.keys(state.audioManifest?.passages || {}).length;
      nowEl.textContent = player.speechError ? "Speech playback unavailable. Try another browser or device." : `Ready to listen (${count} passages in queue)`;
      subEl.textContent =
        humanCount > 0
          ? `${humanCount} human recording(s) linked · browser preview for remaining`
          : "Browser speech preview · no human recordings yet";
    }
  }
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(md) {
  let s = esc(md);
  // Highlight [E], [I], [S] badges inline
  s = s.replace(/\*\*\[(E|I|S)\]\*\*/g, '<span class="badge badge-$1">$1</span>');
  s = s.replace(/\[(E|I|S)\]/g, '<span class="badge badge-$1">$1</span>');
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  return s;
}

// ---- ClearView Appendix B Glossary Popover Helpers ----
let glossaryIndex = null;

function getGlossaryIndex() {
  if (glossaryIndex) return glossaryIndex;
  const list = state.data?.clearview?.glossary || [];
  const entries = [];
  const byKey = new Map();
  for (const item of list) {
    byKey.set(item.term.toLowerCase(), item);
    // Support compound terms like "Corruption / write access"
    const parts = item.term.split("/").map((p) => p.trim()).filter((p) => p.length >= 4);
    for (const part of parts) {
      entries.push({ pattern: part, term: item.term });
    }
  }
  entries.sort((a, b) => b.pattern.length - a.pattern.length);
  const regex = entries.length
    ? new RegExp(
        `\\b(${entries.map((e) => e.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`,
        "gi"
      )
    : null;
  const partToCanonical = new Map(entries.map((e) => [e.pattern.toLowerCase(), e.term]));
  glossaryIndex = { byKey, regex, partToCanonical, list };
  return glossaryIndex;
}

function annotateGlossary(html) {
  const { regex, partToCanonical } = getGlossaryIndex();
  if (!regex) return html;
  // Only replace inside text nodes (never inside HTML tags or existing buttons)
  const tokens = html.split(/(<[^>]+>)/g);
  let insideButton = false;
  return tokens
    .map((tok) => {
      if (tok.startsWith("<")) {
        if (/^<button\b/i.test(tok)) insideButton = true;
        else if (/^<\/button>/i.test(tok)) insideButton = false;
        return tok;
      }
      if (insideButton) return tok;
      return tok.replace(regex, (match) => {
        const canonical = partToCanonical.get(match.toLowerCase());
        if (!canonical) return match;
        return `<button type="button" class="gloss-term" data-gloss-term="${esc(canonical)}" title="Define ${esc(canonical)}">${match}</button>`;
      });
    })
    .join("");
}

let glossaryTrigger = null;
function openGlossaryPopover(canonicalTerm) {
  const { byKey } = getGlossaryIndex();
  const entry = byKey.get(String(canonicalTerm || "").toLowerCase());
  if (!entry) return;
  document.getElementById("gloss-pop-term").textContent = entry.term;
  document.getElementById("gloss-pop-def").textContent = entry.definition;
  glossaryTrigger = document.activeElement;
  document.getElementById("glossary-popover").hidden = false;
  document.getElementById("gloss-pop-close").focus({ preventScroll: true });
}

function closeGlossaryPopover() {
  const pop = document.getElementById("glossary-popover");
  if (pop && !pop.hidden) {
    pop.hidden = true;
    if (pop.contains(document.activeElement) && glossaryTrigger?.isConnected) glossaryTrigger.focus({ preventScroll: true });
    glossaryTrigger = null;
  }
}

function renderBlockMarkdown(block) {
  const md = block.markdown;
  if (block.kind === "quote") {
    const clean = md.replace(/^>\s?/gm, "");
    return `<p>${renderInline(clean)}</p>`;
  }
  if (block.kind === "list") {
    const items = md
      .split("\n")
      .map((l) => l.replace(/^[-*]\s+/, "").trim())
      .filter(Boolean);
    return `<ul>${items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</ul>`;
  }
  if (block.kind === "table") {
    const lines = md.split("\n").filter((l) => l.trim().startsWith("|"));
    if (lines.length < 2) return `<p>${renderInline(md)}</p>`;
    const parseRow = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    const head = parseRow(lines[0]);
    const rows = lines.slice(2).map(parseRow);
    return `<table><thead><tr>${head.map((c) => `<th>${renderInline(c)}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
  }
  return `<p>${renderInline(md)}</p>`;
}

function badgeList(labels) {
  return labels.map((l) => `<span class="badge badge-${l}">${l}</span>`).join(" ");
}

function openVerifyDrawer(passageId) {
  const p = state.data.passages.find((x) => x.id === passageId);
  if (!p) return;
  recordLastRead(p.id);
  const drawer = document.getElementById("verify-drawer");
  if (drawer.hidden) state.drawerFocus = captureFocus(document.activeElement);
  const refreshing = !drawer.hidden;
  const innerFocus = refreshing ? captureFocus(document.activeElement) : null;
  state.openDrawerPassageId = p.id;
  const backdrop = document.getElementById("drawer-backdrop");
  document.getElementById("drawer-ref").textContent = p.reference;

  const isSaved = state.bookmarks.has(p.id);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const audBadges = p.audiences
    .map((a) => `<span class="badge">${esc(AUDIENCE_LABELS[a] || a)}</span>`)
    .join(" ");
  const cvLinks = p.clearview_sections.length
    ? `<div class="layer-box"><div class="layer-label">ClearView v4.0 Cross-Links</div><div class="heard-actions">${p.clearview_sections
        .map((n) => `<button class="btn-secondary" data-jump-cv="${n}">Open ClearView &sect;${n}</button>`)
        .join("")}</div></div>`
    : "";

  document.getElementById("drawer-body").innerHTML = `
    <div>
      <div class="passage-badges" style="margin-bottom:0.5rem">
        <span class="badge">${esc(ARC_LABELS[p.arc_phase] || p.arc_phase || "Unassigned")}</span>
        ${audBadges}
        <span class="badge ${p.enrichment_status === "verified" ? "badge-E" : ""}">${esc(STATUS_LABELS[p.enrichment_status] || p.enrichment_status)}</span>
      </div>
      <p class="passage-context" style="margin:0 0 0.75rem">${esc(p.context)}</p>
      <div class="heard-actions">
        <button class="btn-secondary" data-copy-quote="${esc(p.id)}">Copy Quote</button>
        <button class="btn-secondary" data-copy-link="${esc(p.id)}">Copy Link</button>
        ${canShare ? `<button class="btn-secondary" data-share-passage="${esc(p.id)}">Share</button>` : ""}
        <button class="bookmark-btn ${isSaved ? "saved" : ""}" data-bookmark="${esc(p.id)}" aria-pressed="${isSaved ? "true" : "false"}">
          ${isSaved ? "&#9733; Bookmarked" : "&#9734; Bookmark"}
        </button>
      </div>
    </div>

    <div class="layer-box layer-translation">
      <div class="layer-label">Layer 3 &mdash; Modern English translation</div>
      <p class="serif" style="margin:0;font-size:1.05rem">${esc(p.modern_english)}</p>
    </div>

    <div class="layer-box layer-translation">
      <div class="layer-label">Layer 2 &mdash; King James Version (1769 Oxford)</div>
      <p class="serif" style="margin:0">${esc(p.kjv_text)}</p>
    </div>

    <div class="layer-box layer-original">
      <div class="layer-label">Layer 1 &mdash; Textus Receptus Greek</div>
      <p class="greek-text" style="margin:0">${esc(p.tr_greek)}</p>
    </div>

    ${
      p.greek_notes
        ? `<div class="layer-box layer-notes"><div class="layer-label">Greek nuance &amp; textual variant notes &middot; commentary</div><p style="margin:0;font-size:0.9rem">${esc(p.greek_notes)}</p></div>`
        : ""
    }

    ${
      p.ot_echo
        ? `<div class="ot-echo"><strong>Jewish Context &middot; Old Testament Echo (${esc(p.ot_echo.reference)}):</strong> ${esc(p.ot_echo.note)}</div>
           ${
             (p.ot_echo.sources || []).length
               ? p.ot_echo.sources
                   .map(
                     (src) => `
                     <div class="ot-source-card">
                       <div class="ot-source-head">
                         <span class="ot-source-ref">Primary OT Source: ${esc(src.reference)}</span>
                         <span class="badge badge-E">3-Layer Audit</span>
                       </div>
                       <p class="passage-context" style="margin:0">${esc(src.context)}</p>
                       <div class="layer-box layer-translation">
                         <div class="layer-label">Layer 3 &mdash; Modern English (OT translation)</div>
                         <p class="serif" style="margin:0;font-size:1rem">${esc(src.modern_english)}</p>
                       </div>
                       <div class="layer-box layer-translation">
                         <div class="layer-label">Layer 2 &mdash; King James Version (1769 Oxford)</div>
                         <p class="serif" style="margin:0">${esc(src.kjv_text)}</p>
                       </div>
                       <div class="layer-box layer-original">
                         <div class="layer-label">Layer 1 &mdash; ${esc(src.language)}</div>
                         <p class="hebrew-text">${esc(src.original_text)}</p>
                       </div>
                     </div>
                   `
                   )
                   .join("")
               : ""
           }`
        : ""
    }

    ${cvLinks}
  `;

  drawer.hidden = false;
  backdrop.hidden = false;
  syncBodyScrollLock();
  if (!refreshing || !restoreFocus(innerFocus, drawer)) document.getElementById("drawer-close").focus();
}

function syncBodyScrollLock() {
  const drawerOpen = !document.getElementById("verify-drawer")?.hidden;
  const searchOpen = !document.getElementById("search-modal")?.hidden;
  document.body.classList.toggle("modal-open", drawerOpen || searchOpen);
}

function closeVerifyDrawer() {
  const wasOpen = !document.getElementById("verify-drawer").hidden;
  state.openDrawerPassageId = null;
  document.getElementById("verify-drawer").hidden = true;
  document.getElementById("drawer-backdrop").hidden = true;
  syncBodyScrollLock();
  if (wasOpen) {
    restoreFocus(state.drawerFocus) || document.getElementById("app").focus();
    state.drawerFocus = null;
  }
}

function renderResumeBanner() {
  if (!state.data || !state.lastReadId) return "";
  const p = state.data.passages.find((x) => x.id === state.lastReadId);
  if (!p) return "";
  const savedCount = state.bookmarks.size;
  return `
    <div class="resume-banner" role="region" aria-label="Continue reading">
      <div class="resume-banner-text">
        Continue where you left off: <strong>${esc(p.reference)}</strong>${savedCount ? ` &middot; ${savedCount} bookmarked` : ""}
      </div>
      <div class="resume-banner-actions">
        <button class="btn-primary" data-jump-passage="${esc(p.id)}">Continue Reading</button>
        <button class="btn-secondary" data-verify="${esc(p.id)}">Open Audit</button>
      </div>
    </div>
  `;
}

function jumpToPassage(passageId, openAudit = false) {
  const p = state.data?.passages.find((x) => x.id === passageId);
  if (!p) return;
  recordLastRead(p.id);
  state.route = "voice";
  state.voice.arc = "all";
  state.voice.audience = "all";
  state.voice.book = "all";
  state.voice.query = "";
  state.voice.onlyEcho = false;
  state.voice.onlyVerified = false;
  state.voice.onlyBookmarked = false;
  state.voice.mode = "continuous";
  window.location.hash = `voice/${passageSlug(p)}`;
  render();
  const target = document.querySelector(`[data-passage-id="${CSS.escape(p.id)}"]`);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  if (openAudit) {
    openVerifyDrawer(p.id);
  }
}

function applyPendingPassageDeepLink() {
  if (!state.pendingPassageSlug || !state.data) return;
  const slug = state.pendingPassageSlug;
  state.pendingPassageSlug = null;
  const p = findPassageBySlug(slug);
  if (!p) return;
  recordLastRead(p.id);
  const target = document.querySelector(`[data-passage-id="${CSS.escape(p.id)}"]`);
  if (target) {
    target.scrollIntoView({ behavior: "instant", block: "center" });
  }
  openVerifyDrawer(p.id);
}

// ---- Global Search Modal (All 5 Sources) ----
function snippet(text, q, maxLen = 140) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const idx = clean.toLowerCase().indexOf(q);
  if (idx < 0) return clean.slice(0, maxLen).trim() + "…";
  const start = Math.max(0, idx - 45);
  const end = Math.min(clean.length, start + maxLen);
  return (start > 0 ? "…" : "") + clean.slice(start, end).trim() + (end < clean.length ? "…" : "");
}

function openSearchModal() {
  const modal = document.getElementById("search-modal");
  const backdrop = document.getElementById("search-backdrop");
  const input = document.getElementById("global-search-input");
  if (!modal || !backdrop || !input) return;
  if (modal.hidden) state.searchFocus = captureFocus(document.activeElement);
  modal.hidden = false;
  backdrop.hidden = false;
  syncBodyScrollLock();
  renderSearchResults(input.value);
  input.focus();
  input.select();
}

function closeSearchModal() {
  const modal = document.getElementById("search-modal");
  const backdrop = document.getElementById("search-backdrop");
  const wasOpen = modal && !modal.hidden;
  if (modal) modal.hidden = true;
  if (backdrop) backdrop.hidden = true;
  syncBodyScrollLock();
  if (wasOpen) {
    restoreFocus(state.searchFocus) || document.getElementById("global-search-open").focus();
    state.searchFocus = null;
  }
}

function renderSearchResults(rawQuery) {
  const container = document.getElementById("search-results");
  if (!container || !state.data) return;
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) {
    container.innerHTML = `
      <p style="margin:0;font-size:0.86rem;color:var(--ink-muted)">
        Search across all <strong>329 Words of Jesus passages</strong> (English, KJV, Greek &amp; notes),
        <strong>ClearView v4.0 (&sect;1&ndash;&sect;19)</strong>, <strong>Heard vs. Page</strong> cards,
        <strong>Appendix B Glossary</strong>, and <strong>&sect;21 Retractions</strong>.
      </p>
    `;
    return;
  }

  const sections = [];

  // 1. Heard vs. Page
  const heardHits = [
    ...state.data.front_door.sayings.map((s) => ({
      title: `Saying · ${s.reference}`,
      body: `${s.heard} — ${s.page}`,
      attr: `data-search-heard="${esc(s.id)}"`,
    })),
    ...state.data.front_door.teachings.map((t) => ({
      title: `Popular Teaching · ClearView §${t.section}`,
      body: `${t.heard} — ${t.page}`,
      attr: `data-search-cv="${t.section}"`,
    })),
  ].filter((x) => `${x.title} ${x.body}`.toLowerCase().includes(q));

  if (heardHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">Heard vs. Page (${heardHits.length})</div>
        <div class="search-hit-list">
          ${heardHits
            .slice(0, 5)
            .map(
              (h) => `
              <button class="search-hit" ${h.attr}>
                <div class="search-hit-head"><span>${esc(h.title)}</span></div>
                <div class="search-hit-snippet">${esc(snippet(h.body, q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  // 2. ClearView v4.0 sections
  const cvHits = state.data.clearview.sections
    .map((sec) => {
      const text = sec.blocks.map((b) => b.markdown || "").join(" ");
      return { sec, hay: `${sec.number} ${sec.title} ${sec.part} ${text}`.toLowerCase(), text };
    })
    .filter((x) => x.hay.includes(q));

  if (cvHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">ClearView v4.0 (${cvHits.length})</div>
        <div class="search-hit-list">
          ${cvHits
            .slice(0, 6)
            .map(
              ({ sec, text }) => `
              <button class="search-hit" data-search-cv="${sec.number}">
                <div class="search-hit-head">
                  <span>&sect;${sec.number}. ${esc(sec.title)}</span>
                  <span style="font-size:0.74rem;color:var(--ink-faint)">${esc(sec.labels.join("/"))}</span>
                </div>
                <div class="search-hit-snippet">${esc(snippet(text, q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  // 3. WordsOfJesus passages
  const passageHits = state.data.passages.filter((p) => {
    const hay = `${p.reference} ${p.context} ${p.modern_english} ${p.kjv_text} ${p.tr_greek} ${p.greek_notes || ""} ${p.ot_echo?.reference || ""} ${p.ot_echo?.note || ""}`.toLowerCase();
    return hay.includes(q);
  });

  if (passageHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">Words of Jesus (${passageHits.length})</div>
        <div class="search-hit-list">
          ${passageHits
            .slice(0, 8)
            .map(
              (p) => `
              <button class="search-hit" data-search-passage="${esc(p.id)}">
                <div class="search-hit-head">
                  <span>${esc(p.reference)}</span>
                  <span style="font-size:0.74rem;color:var(--ink-faint)">${esc(ARC_LABELS[p.arc_phase] || p.arc_phase || "")}</span>
                </div>
                <div class="search-hit-snippet">${esc(snippet(p.modern_english, q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  // 4. Appendix B Glossary
  const glossHits = (state.data.clearview.glossary || []).filter((g) =>
    `${g.term} ${g.definition}`.toLowerCase().includes(q)
  );
  if (glossHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">Appendix B Glossary (${glossHits.length})</div>
        <div class="search-hit-list">
          ${glossHits
            .slice(0, 5)
            .map(
              (g) => `
              <button class="search-hit" data-search-gloss="${esc(g.term)}">
                <div class="search-hit-head"><span>${esc(g.term)}</span></div>
                <div class="search-hit-snippet">${esc(snippet(g.definition, q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  // 5. Companion Essays (Craft, Relationship, Justice, Attention, Galactic)
  const compEntries = Object.entries(state.data.companions || {});
  const compHits = [];
  for (const [key, doc] of compEntries) {
    for (const sec of doc.sections || []) {
      const text = (sec.blocks || []).map((b) => b.markdown || "").join(" ");
      if (`${doc.title} ${sec.title} ${text}`.toLowerCase().includes(q)) {
        compHits.push({ key, docTitle: doc.title, secTitle: sec.title, text });
      }
    }
  }
  if (compHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">Applied Essays &amp; Horizon (${compHits.length})</div>
        <div class="search-hit-list">
          ${compHits
            .slice(0, 5)
            .map(
              (c) => `
              <button class="search-hit" data-search-comp="${esc(c.key)}">
                <div class="search-hit-head">
                  <span>${esc(c.docTitle)}</span>
                  <span style="font-size:0.74rem;color:var(--ink-faint)">${esc(c.secTitle)}</span>
                </div>
                <div class="search-hit-snippet">${esc(snippet(c.text, q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  // 6. §21 Retractions
  const retHits = (state.data.clearview.retractions || []).filter((r) =>
    `${r.claim || ""} ${r.reason || ""} ${r.markdown || ""}`.toLowerCase().includes(q)
  );
  if (retHits.length) {
    sections.push(`
      <div>
        <div class="search-group-label">&sect;21 Public Retractions (${retHits.length})</div>
        <div class="search-hit-list">
          ${retHits
            .slice(0, 4)
            .map(
              (r) => `
              <button class="search-hit" data-search-retraction="1">
                <div class="search-hit-head"><span>Retracted Claim</span></div>
                <div class="search-hit-snippet">${esc(snippet(r.claim || r.markdown || "", q))}</div>
              </button>
            `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  container.innerHTML = sections.length
    ? sections.join("")
    : `<p style="margin:0;font-size:0.88rem;color:var(--ink-muted)">No matches for &ldquo;${esc(rawQuery)}&rdquo; across either repository.</p>`;
}

// ---- Surface 1: What You Heard vs. What's on the Page ----
function renderFrontDoor() {
  const { teachings, sayings } = state.data.front_door;
  const items = [];
  if (state.frontFilter === "all" || state.frontFilter === "sayings") {
    sayings.forEach((s) => items.push({ ...s, _type: "saying" }));
  }
  if (state.frontFilter === "all" || state.frontFilter === "teachings") {
    teachings.forEach((t) => items.push({ ...t, _type: "teaching" }));
  }

  const cardsHtml = items
    .map((item) => {
      const isOpen = state.openedCards.has(item.id);
      if (item._type === "saying") {
        const aud = item.audiences.map((a) => AUDIENCE_LABELS[a] || a).join(" · ");
        const terms = (item.key_terms || [])
          .map((t) => `<div class="term-chip"><strong>${esc(t.greek)}</strong> (${esc(t.transliteration)}) &mdash; ${esc(t.gloss)}</div>`)
          .join("");
        return `
          <article class="heard-card ${isOpen ? "open" : ""}">
            <div>
              <div class="heard-meta">
                <span>Saying &middot; ${esc(item.reference)}</span>
              </div>
              <p class="heard-quote">&ldquo;${esc(item.heard)}&rdquo;</p>
            </div>
            ${
              isOpen
                ? `<div class="heard-reveal">
                    <p><strong>Who was in the room:</strong> ${esc(aud)}</p>
                    <div class="reading-note-label">Reading notes &middot; interpretation</div>
                    <p>${esc(item.body)}</p>
                    ${terms ? `<div class="term-strip">${terms}</div>` : ""}
                    <div class="heard-actions">
                      <button class="btn-primary" data-verify="${esc(item.passage_id)}">Verify 3 Layers (Greek / KJV)</button>
                      <button class="btn-secondary" data-toggle-card="${esc(item.id)}" aria-expanded="true">Fold back</button>
                    </div>
                  </div>`
                : `<div class="heard-actions">
                    <button class="heard-explore" data-toggle-card="${esc(item.id)}" aria-expanded="false">Explore the passage <span aria-hidden="true">&rarr;</span></button>
                  </div>`
            }
          </article>
        `;
      } else {
        return `
          <article class="heard-card ${isOpen ? "open" : ""}">
            <div>
              <div class="heard-meta">
                <span>Popular Teaching &middot; ClearView &sect;${item.section}</span>
              </div>
              <p class="heard-quote">${esc(item.heard)}</p>
            </div>
            ${
              isOpen
                ? `<div class="heard-reveal">
                    <div class="reading-note-label">ClearView &middot; reading notes</div>
                    <p>${renderInline(item.page)}</p>
                    <div class="heard-actions">
                      <button class="btn-primary" data-jump-cv="${item.section}">Read &sect;${item.section} + Steelman</button>
                      <button class="btn-secondary" data-toggle-card="${esc(item.id)}" aria-expanded="true">Fold back</button>
                    </div>
                  </div>`
                : `<div class="heard-actions">
                    <button class="heard-explore" data-toggle-card="${esc(item.id)}" aria-expanded="false">Explore the teaching <span aria-hidden="true">&rarr;</span></button>
                  </div>`
            }
          </article>
        `;
      }
    })
    .join("");

  return `
    <section class="hero front-hero">
      <h1>What you heard.<span>What&rsquo;s actually on the page.</span></h1>
      <p>Explore familiar sayings and popular teachings in their original context. Compare the translations, source text and reading notes for yourself.</p>
    </section>

    ${renderResumeBanner()}
    <section class="kingdom-entry" aria-labelledby="kingdom-entry-heading">
      <h2 id="kingdom-entry-heading">Start with Jesus</h2>
      <p>Who is the King, what is his Kingdom, and what does he invite us into? Read eight passages that connect his proclamation, service, cross and resurrection.</p>
      <button class="btn-primary" data-open-path="king-and-kingdom">Read The King and His Kingdom</button>
    </section>

    <div class="filter-bar" role="group" aria-label="Filter cards">
      <button class="pill ${state.frontFilter === "all" ? "active" : ""}" data-front-filter="all">All (${teachings.length + sayings.length})</button>
      <button class="pill ${state.frontFilter === "sayings" ? "active" : ""}" data-front-filter="sayings">Misquoted sayings (${sayings.length})</button>
      <button class="pill ${state.frontFilter === "teachings" ? "active" : ""}" data-front-filter="teachings">Popular teachings (${teachings.length})</button>
      <button class="btn-secondary" id="expand-all-cards" style="margin-left:auto">${state.openedCards.size > 0 ? "Fold all" : "Explore all"}</button>
    </div>

    <section class="card-grid">${cardsHtml}</section>
  `;
}

// ---- Surface 2: The Voice, Uninterrupted ----
function getFilteredPassages() {
  if (!state.data) return [];
  const v = state.voice;
  const q = v.query.trim().toLowerCase();
  return state.data.passages.filter((p) => {
    if (v.arc !== "all" && p.arc_phase !== v.arc) return false;
    if (v.audience !== "all" && !p.audiences.includes(v.audience)) return false;
    if (v.book !== "all" && p.book !== v.book) return false;
    if (v.onlyEcho && !p.ot_echo) return false;
    if (v.otBook !== "all") {
      const needle = v.otBook === "Psalms" ? "Psalm" : v.otBook;
      if (!p.ot_echo || !p.ot_echo.reference.includes(needle)) return false;
    }
    if (v.onlyVerified && p.enrichment_status !== "verified") return false;
    if (v.onlyBookmarked && !state.bookmarks.has(p.id)) return false;
    if (q) {
      const hay = `${p.reference} ${p.context} ${p.modern_english} ${p.kjv_text} ${p.greek_notes} ${p.ot_echo?.reference || ""} ${p.ot_echo?.note || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderContinuousSheet(filtered) {
  if (!filtered.length) {
    return `<p style="color:var(--ink-muted)">No passages match those filters.</p>`;
  }

  const cur = player.current();
  const activeId = (player.playing || player.paused) && cur ? cur.id : null;
  const arcById = Object.fromEntries(ARC_META.map((a) => [a.id, a]));
  const showCtx = state.voice.showContext;
  const rates = [0.85, 1.0, 1.15, 1.25];

  let lastArc = "";
  const bodyHtml = filtered
    .map((p, idx) => {
      let header = "";
      if (p.arc_phase && p.arc_phase !== lastArc) {
        lastArc = p.arc_phase;
        const meta = arcById[p.arc_phase];
        if (meta) {
          header = `
            <div class="act-divider">
              <div class="act-divider-kicker">${esc(meta.sub)}</div>
              <h2>${esc(meta.title)}</h2>
            </div>
          `;
        }
      }
      const isSpeaking = p.id === activeId;
      const hasHuman = Boolean(player.humanEntryFor(p));
      const isSaved = state.bookmarks.has(p.id);
      return `
        ${header}
        <div class="cont-entry ${isSpeaking ? "speaking" : ""}" data-passage-id="${esc(p.id)}">
          <div class="cont-meta">
            <button class="cont-ref-btn" data-verify="${esc(p.id)}" title="Open 3-Layer Verify Drawer (Greek / KJV / Notes)">
              ${esc(p.reference)}${hasHuman ? " &middot; human audio" : ""}
            </button>
            <div class="cont-actions">
              <button class="bookmark-btn ${isSaved ? "saved" : ""}" data-bookmark="${esc(p.id)}" title="${isSaved ? "Remove bookmark" : "Bookmark passage"}" aria-label="${isSaved ? "Remove bookmark" : "Bookmark passage"}" aria-pressed="${isSaved}">
                ${isSaved ? "&#9733;" : "&#9734;"}
              </button>
              <button class="cont-play-btn" data-play-from="${idx}" title="Listen starting from ${esc(p.reference)}">
                ${isSpeaking ? "Playing" : "Listen here"}
              </button>
            </div>
          </div>
          ${showCtx ? `<p class="cont-context">${esc(p.context)}</p>` : ""}
          <p class="cont-spoken">${esc(p.spoken_text)}</p>
          ${
            (state.voice.onlyEcho || state.voice.otBook !== "all") && p.ot_echo
              ? `<div class="ot-echo" style="margin-top:0.55rem;margin-bottom:0"><strong>Jewish Context (${esc(p.ot_echo.reference)}):</strong> ${esc(p.ot_echo.note)}</div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  return `
    <div class="listen-bar" role="region" aria-label="Continuous listening controls">
      <div class="listen-controls">
        <button id="listen-play-pause" class="btn-primary">${player.playing ? "Pause" : player.paused ? "Resume" : "Listen"}</button>
        <button id="listen-prev" class="btn-secondary" title="Previous passage">&lsaquo; Prev</button>
        <button id="listen-next" class="btn-secondary" title="Next passage">Next &rsaquo;</button>
        <button id="listen-stop" class="btn-secondary" title="Stop listening">Stop</button>
        <select id="listen-rate" class="select-input" aria-label="Playback speed" style="padding:0.34rem 0.5rem;font-size:0.8rem">
          ${rates.map((r) => `<option value="${r}" ${player.rate === r ? "selected" : ""}>${r}&times;</option>`).join("")}
        </select>
      </div>
      <div class="listen-status">
        <span id="listen-now" class="listen-now" role="status"></span>
        <span id="listen-sub" class="listen-sub"></span>
      </div>
      <button id="toggle-cont-context" class="pill ${showCtx ? "active" : ""}">
        ${showCtx ? "Context cues: On" : "Context cues: Off"}
      </button>
    </div>

    <section class="continuous-sheet">${bodyHtml}</section>
  `;
}

function renderVoice() {
  const all = state.data.passages;
  const v = state.voice;

  const arcCounts = {};
  ARC_META.forEach((a) => (arcCounts[a.id] = 0));
  arcCounts.all = all.length;
  all.forEach((p) => {
    if (p.arc_phase && arcCounts[p.arc_phase] !== undefined) arcCounts[p.arc_phase]++;
  });

  const filtered = getFilteredPassages();
  const shown = filtered.slice(0, v.limit);
  const books = ["all", "Matthew", "Mark", "Luke", "John", "Acts", "Revelation"];

  const arcHtml = ARC_META.map(
    (a) => `
      <button class="arc-btn ${v.arc === a.id ? "active" : ""}" data-arc="${a.id}">
        <span class="arc-btn-title">${esc(a.title)} (${arcCounts[a.id]})</span>
        <span class="arc-btn-sub">${esc(a.sub)}</span>
      </button>
    `
  ).join("");

  const audPills = [
    `<button class="pill ${v.audience === "all" ? "active" : ""}" data-aud="all">All Audiences</button>`,
    ...Object.entries(AUDIENCE_LABELS).map(
      ([k, label]) => `<button class="pill ${v.audience === k ? "active" : ""}" data-aud="${k}">${esc(label)}</button>`
    ),
  ].join("");

  const cardsHtml = shown.length
    ? shown
        .map((p) => {
          const audHtml = p.audiences.map((a) => `<span class="badge">${esc(AUDIENCE_LABELS[a] || a)}</span>`).join("");
          const termsHtml = (p.key_terms || [])
            .map((t) => `<div class="term-chip"><strong>${esc(t.greek)}</strong> (${esc(t.transliteration)}) &mdash; ${esc(t.gloss)}</div>`)
            .join("");
          const cvHtml = (p.clearview_sections || [])
            .map((n) => `<button class="btn-secondary" data-jump-cv="${n}">ClearView &sect;${n}</button>`)
            .join("");

          const isSaved = state.bookmarks.has(p.id);
          return `
            <article class="passage-card" data-passage-id="${esc(p.id)}">
              <div class="passage-top">
                <span class="passage-ref">${esc(p.reference)}</span>
                <div class="passage-badges">
                  ${p.arc_phase ? `<span class="badge">${esc(ARC_LABELS[p.arc_phase] || p.arc_phase)}</span>` : ""}
                  ${audHtml}
                  ${p.enrichment_status === "verified" ? '<span class="badge badge-E">Verified</span>' : ""}
                  <button class="bookmark-btn ${isSaved ? "saved" : ""}" data-bookmark="${esc(p.id)}" title="${isSaved ? "Remove bookmark" : "Bookmark passage"}" aria-label="${isSaved ? "Remove bookmark" : "Bookmark passage"}" aria-pressed="${isSaved}">
                    ${isSaved ? "&#9733;" : "&#9734;"}
                  </button>
                </div>
              </div>
              <p class="passage-context">${esc(p.context)}</p>
              <p class="passage-text">${esc(p.spoken_text)}</p>
              ${termsHtml ? `<div class="term-strip">${termsHtml}</div>` : ""}
              ${
                p.ot_echo
                  ? `<div class="ot-echo"><strong>OT Echo (${esc(p.ot_echo.reference)}):</strong> ${esc(p.ot_echo.note)}</div>`
                  : ""
              }
              <div class="passage-footer">
                <div class="heard-actions">
                  <button class="btn-primary" data-verify="${esc(p.id)}">Verify (Greek / KJV / Notes)</button>
                  ${cvHtml}
                </div>
                <span style="font-size:0.78rem;color:var(--ink-faint)">
                  ${p.has_elision ? "Primary text ellipsis (&hellip;) &middot; " : ""}${/[.]{3}|…/.test(p.spoken_text) ? "Spoken selection ellipsis (&hellip;) &middot; " : ""}#${p.sequence}
                </span>
              </div>
            </article>
          `;
        })
        .join("")
    : `<p style="color:var(--ink-muted)">No passages match those filters.</p>`;

  const contentHtml =
    v.mode === "continuous"
      ? renderContinuousSheet(filtered)
      : `
        <p style="font-size:0.85rem;color:var(--ink-muted);margin:0 0 1rem">
          Showing <strong>${shown.length}</strong> of <strong>${filtered.length}</strong> matching passages.
        </p>
        <section class="passage-list">${cardsHtml}</section>
        ${
          filtered.length > shown.length
            ? `<div style="margin-top:1.25rem"><button class="btn-secondary" id="load-more-passages">Show ${Math.min(40, filtered.length - shown.length)} more passages</button></div>`
            : ""
        }
      `;

  const activeFilterCount =
    (v.arc !== "all" ? 1 : 0) +
    (v.audience !== "all" ? 1 : 0) +
    (v.book !== "all" ? 1 : 0) +
    (v.otBook !== "all" ? 1 : 0) +
    (v.onlyEcho ? 1 : 0) +
    (v.onlyVerified ? 1 : 0) +
    (v.onlyBookmarked ? 1 : 0);

  const toolsOpen = state.voiceToolsOpen ?? (v.mode === "cards");

  return `
    <section class="hero voice-hero">
      <div class="hero-kicker">Words of Jesus &middot; 329 Curated Passages</div>
      <h1>The Voice, Uninterrupted</h1>
      <p>
        Read or listen to 329 curated passages in canonical order, with some parallel passages consolidated. The emotional arcs are editorial groupings, not a historical chronology. The continuous edition may retain some narration. Ellipses mark omissions in the source or spoken selection; compare the source layers and the full biblical passage. Enrichment status describes the source dataset’s review stage, not independent textual verification. Choose Study Cards for context and cross-links, or select a reference for the three-layer source audit.
      </p>
    </section>

    ${renderResumeBanner()}

    <div class="voice-toolbar">
      <input id="voice-search" aria-label="Search passages" class="search-input" type="search" placeholder="Search English, KJV, Greek, or notes&hellip;" value="${esc(v.query)}" />
      <div class="mode-switch" role="group" aria-label="Reading mode">
        <button class="mode-btn ${v.mode === "continuous" ? "active" : ""}" data-voice-mode="continuous">Continuous</button>
        <button class="mode-btn ${v.mode === "cards" ? "active" : ""}" data-voice-mode="cards">Study Cards</button>
      </div>
      <button id="voice-tools-toggle" class="btn-secondary" aria-controls="voice-tools-panel" aria-expanded="${toolsOpen ? "true" : "false"}">
        Filters &amp; Tools${activeFilterCount ? ` (${activeFilterCount})` : ""} ${toolsOpen ? "&#9650;" : "&#9660;"}
      </button>
      ${activeFilterCount || v.query ? `<button id="voice-reset-filters" class="btn-secondary">Reset</button>` : ""}
    </div>

    <div id="voice-tools-panel" class="voice-tools-panel" ${toolsOpen ? "" : "hidden"}>
      <div class="arc-bar" role="group" aria-label="Emotional arc phases">${arcHtml}</div>

      <div class="filter-bar" role="group" aria-label="Audience filters">
        ${audPills}
      </div>

      <div class="filter-bar">
        <select id="voice-book" class="select-input" aria-label="Filter by book">
          ${books.map((b) => `<option value="${b}" ${v.book === b ? "selected" : ""}>${b === "all" ? "All 6 Books" : b}</option>`).join("")}
        </select>
        <button class="pill ${v.onlyEcho ? "active" : ""}" id="toggle-echo">Jewish Context / OT Echoes (${state.data.stats.ot_echoes})</button>
        <button class="pill ${v.onlyVerified ? "active" : ""}" id="toggle-verified">Hand-Verified (${state.data.stats.verified_enrichments})</button>
        <button class="pill ${v.onlyBookmarked ? "active" : ""}" id="toggle-bookmarked">&#9733; Bookmarked (${state.bookmarks.size})</button>
        ${state.bookmarks.size ? `<button class="btn-secondary" id="export-bookmarks" title="Export bookmarks as JSON">Export &#9733;</button>` : ""}
        <button class="btn-secondary" id="import-bookmarks" title="Import bookmarks from JSON">Import &#9733;</button>
        <span id="bookmark-import-status" role="status"></span>
        <a href="chapbook.html" class="btn-secondary" style="text-decoration:none">Read / print chapbook</a>
        <a href="recording-kit/cue-sheet.html" class="btn-secondary" style="text-decoration:none">Recording Cue Sheet</a>
        <button class="btn-secondary" data-print>Print View</button>
      </div>
    </div>

    ${
      v.onlyEcho || v.otBook !== "all"
        ? `<div class="echo-map" role="region" aria-label="Hebrew Bible Echo Map">
            <div class="echo-map-head">
              <strong>Jewish Context &middot; Hebrew Scriptures Jesus Echoes Most</strong>
              <span>Tap any book to filter passages that quote or echo it</span>
            </div>
            <div class="filter-bar" style="margin:0">
              <button class="pill ${v.otBook === "all" ? "active" : ""}" data-ot-book="all">All Hebrew Books (${state.data.stats.ot_echoes})</button>
              ${(state.data.ot_echo_books || [])
                .slice(0, 14)
                .map(
                  (b) =>
                    `<button class="pill ${v.otBook === b.book ? "active" : ""}" data-ot-book="${esc(b.book)}">${esc(b.book)} (${b.count})</button>`
                )
                .join("")}
            </div>
          </div>`
        : ""
    }

    ${contentHtml}
  `;
}

// ---- Surface 1b: One Thing (Guided Reading Entry) ----
// Editorial connections, not additional words attributed to Jesus.
function kingdomPassageLink(reference) {
  const p = state.data.passages.find(p => p.reference === reference);
  return p ? `<button class="btn-secondary" data-jump-passage="${esc(p.id)}">${esc(reference)}</button>` : esc(reference);
}

function kingdomRouteLink(route, param, label) {
  return `<button class="btn-secondary" data-route="${esc(route)}" data-route-param="${esc(param)}">${esc(label)}</button>`;
}

function renderKingdomMap() {
  const rows = [
    ["Our Father · hallowed be thy name", "The starting point is the Father, not ourselves.", kingdomRouteLink("clearview", "11", "Prayer and the Spirit")],
    ["Thy kingdom come · thy will be done", "The King calls us to receive God's reign and do his will.", kingdomPassageLink("Mark 10:42–45") + kingdomRouteLink("clearview", "7", "The King and His Kingdom")],
    ["Give us this day our daily bread", "Dependence and provision touch our work and attention.", kingdomRouteLink("craft", "craft", "Craft") + kingdomRouteLink("craft", "attention", "Attention")],
    ["Forgive us · as we forgive", "Mercy received shapes mercy extended; it does not make wrongdoing harmless.", kingdomPassageLink("Matthew 18:23–35") + kingdomRouteLink("craft", "relationship", "Relationships")],
    ["Lead us not into temptation", "Obedience and formation are responses to grace, not self-sufficiency.", kingdomRouteLink("clearview", "9", "Grace and obedience")],
    ["Deliver us from evil", "We ask God for rescue; in our own actions we can resist injustice without claiming his final judgment.", kingdomRouteLink("craft", "justice", "Justice") + kingdomRouteLink("front-door", "", "Heard vs Page")],
  ];
  return `<section class="kingdom-map" aria-labelledby="kingdom-map-heading">
    <h2 id="kingdom-map-heading">The Lord’s Prayer as a map</h2>
    <p><strong>[I] Editorial connections.</strong> Read the prayer itself before following these applications. ${kingdomPassageLink("Matthew 6:9–13")}</p>
    <dl>${rows.map(([petition, reading, links]) => `<div><dt>${esc(petition)}</dt><dd><p>${esc(reading)}</p><div class="guide-jumps">${links}</div></dd></div>`).join("")}</dl>
    <p>As a project, honoring truth also requires openness to correction. ${kingdomRouteLink("retractions", "", "Retractions & Corrections")}</p>
  </section>`;
}

function renderOneThing() {
  const ot = state.data.one_thing;
  const introHtml = ot.intro
    .map((b) => `<div class="cv-block kind-${b.kind}">${renderBlockMarkdown(b)}</div>`)
    .join("");

  const jumpsFor = (num) => {
    if (num === 5) {
      return `
        <div class="guide-jumps">
          <button class="btn-secondary" data-jump-voice-aud="crowds">Read Jesus to Crowds</button>
          <button class="btn-secondary" data-jump-voice-aud="disciples">Read Jesus to Disciples</button>
          <button class="btn-secondary" data-jump-voice-aud="religious_leaders">Read Jesus to Religious Leaders</button>
        </div>
      `;
    }
    if (num === 6) {
      return `
        <div class="guide-jumps">
          <button class="btn-secondary" data-jump-voice-arc="invitation">I. Invitation</button>
          <button class="btn-secondary" data-jump-voice-arc="urgency">II. Urgency</button>
          <button class="btn-secondary" data-jump-voice-arc="grief">III. Grief (Gethsemane)</button>
          <button class="btn-secondary" data-jump-voice-arc="tenderness">IV. Tenderness</button>
        </div>
      `;
    }
    if (num === 9) {
      return `
        <div class="guide-jumps">
          <button class="btn-primary" data-jump-voice-arc="all">Start Continuous Reading (All 329)</button>
          <button class="btn-secondary" data-route="front-door">Check 12 Misquoted Sayings</button>
          <a href="chapbook.html" class="btn-secondary" style="text-decoration:none">Read / print chapbook</a>
        </div>
      `;
    }
    return "";
  };

  const sectionsHtml = ot.sections
    .map(
      (sec) => `
        <section style="margin-bottom:2rem">
          <h2 style="font-family:Georgia,serif;margin:0 0 0.7rem">${sec.number}. ${esc(sec.title)}</h2>
          ${sec.blocks.map((b) => `<div class="cv-block kind-${b.kind}">${renderBlockMarkdown(b)}</div>`).join("")}
          ${jumpsFor(sec.number)}
        </section>
      `
    )
    .join("");

  const subSwitcher = `
    <div class="filter-bar" role="group" aria-label="One Thing subsections">
      <button class="pill ${state.oneThingTab === "guide" ? "active" : ""}" data-onething-tab="guide">5-Minute Reading Guide</button>
      <button class="pill ${state.oneThingTab === "paths" ? "active" : ""}" data-onething-tab="paths">Curated Reading Paths (${(state.data.reading_paths || []).length})</button>
    </div>
  `;

  if (state.oneThingTab === "paths") {
    return `
      <section class="hero">
        <div class="hero-kicker">One Thing &middot; Intentional Entry Points</div>
        <h1>Curated Reading Paths</h1>
        <p>
          Handing someone all 329 passages at once can feel overwhelming. Pick a focused path below to share with a friend
          or read in one sitting. Each excerpt uses the curated spoken selection and links to its three source layers for comparison.
        </p>
      </section>
      ${subSwitcher}
      ${renderPathsBody()}
    `;
  }

  return `
    <section class="hero">
      <div class="hero-kicker">5-Minute Guided Entry &middot; Words of Jesus</div>
      <h1>${esc(ot.title)}: ${esc(ot.subtitle)}</h1>
      <p>
        An editorial reading of the 329 curated passages, not a transcript or a claim about word frequency.
        Use the live buttons inside sections 5, 6, and 9 to jump directly into the primary text.
      </p>
    </section>

    ${subSwitcher}

    <article class="cv-article" style="max-width:860px">
      <div class="kingdom-entry">
        <h2>Read the thread for yourself</h2>
        <p>Eight passages, from the Kingdom's announcement to the risen King's commission.</p>
        <button class="btn-primary" data-open-path="king-and-kingdom">Read The King and His Kingdom</button>
      </div>
      ${renderKingdomMap()}
      <div style="margin-bottom:1.75rem;padding-bottom:1.1rem;border-bottom:1px solid var(--border)">
        ${introHtml}
      </div>
      ${sectionsHtml}
    </article>
  `;
}

// ---- Surface 3: ClearView v4.0 ----
function renderClearViewSection(sec, hf) {
  const blocksHtml = sec.blocks
    .map((b) => {
      let visible = false;
      if (b.kind === "steelman") {
        visible = hf.steelman;
      } else {
        visible = b.tags.some((t) => hf[t]);
      }
      const cls = `cv-block kind-${b.kind} ${visible ? "" : "dimmed"}`;
      return `<div class="${cls}">${annotateGlossary(renderBlockMarkdown(b))}</div>`;
    })
    .join("");

  const linkedPassages = state.data.passages.filter((p) => p.clearview_sections.includes(sec.number));
  const linkedHtml = linkedPassages.length
    ? `<div style="margin-top:1.5rem;padding-top:0.95rem;border-top:1px solid var(--border)">
        <div class="layer-label">Primary Words of Jesus Passages Linked to &sect;${sec.number}</div>
        <div class="heard-actions" style="margin-top:0.5rem">
          ${linkedPassages.map((p) => `<button class="btn-secondary" data-verify="${esc(p.id)}">${esc(p.reference)}</button>`).join("")}
        </div>
      </div>`
    : "";

  return `
    <section id="cv-sec-${sec.number}" class="cv-section-block">
      <div class="heard-meta" style="margin-bottom:0.5rem">
        <span>${esc(sec.part)}</span>
        <div>${badgeList(sec.labels)} ${sec.contested ? '<span class="badge">Contested</span>' : ""}</div>
      </div>
      <h2>${sec.number}. ${esc(sec.title)}</h2>
      ${blocksHtml}
      ${linkedHtml}
    </section>
  `;
}

function renderClearView() {
  const cv = state.data.clearview;
  const active = cv.sections.find((s) => s.number === state.clearviewSection) || cv.sections[0];
  const hf = state.honestyFilter;
  const isFull = state.clearviewMode === "full";

  let lastPart = "";
  const tocHtml = cv.sections
    .map((s) => {
      const partHeader = s.part !== lastPart ? `<div class="cv-part-label">${esc(s.part)}</div>` : "";
      lastPart = s.part;
      const matchesFilter = s.labels.some((l) => hf[l]);
      return `
        ${partHeader}
        <button class="cv-toc-btn ${s.number === active.number ? "active" : ""} ${matchesFilter ? "" : "dimmed"}" data-cv-sec="${s.number}">
          <span>${s.number}. ${esc(s.title)}</span>
          <span style="font-size:0.72rem;color:var(--ink-faint)">${esc(s.labels.join("/"))}</span>
        </button>
      `;
    })
    .join("");

  const sectionsToRender = isFull ? cv.sections : [active];
  const sectionsHtml = sectionsToRender.map((sec) => renderClearViewSection(sec, hf)).join("");

  const activeNames = [
    hf.E ? "[E] Text" : null,
    hf.I ? "[I] Inference" : null,
    hf.S ? "[S] Speculation" : null,
    hf.steelman ? "Steelman" : null,
  ].filter(Boolean);
  const dimmedNames = [
    !hf.E ? "[E]" : null,
    !hf.I ? "[I]" : null,
    !hf.S ? "[S]" : null,
    !hf.steelman ? "Steelman" : null,
  ].filter(Boolean);
  const statusText = dimmedNames.length
    ? `Highlighting: ${activeNames.length ? activeNames.join(" · ") : "None"} — dimmed: ${dimmedNames.join(", ")}`
    : `All epistemic layers active · ${isFull ? "reading all 19 sections" : `viewing §${active.number} of 19`}`;

  const glossaryList = state.data.clearview.glossary || [];
  const glossaryHtml = glossaryList.length
    ? `<details style="margin-top:1.75rem;padding-top:1rem;border-top:1px solid var(--border)">
        <summary style="cursor:pointer;font-size:0.84rem;font-weight:600;color:var(--ink-muted)">
          Appendix B Glossary (${glossaryList.length} defined terms &mdash; also clickable inline above)
        </summary>
        <div class="term-strip" style="margin-top:0.75rem">
          ${glossaryList.map((g) => `<div class="term-chip"><strong>${esc(g.term)}</strong> &mdash; ${esc(g.definition)}</div>`).join("")}
        </div>
      </details>`
    : "";

  return `
    <section class="hero">
      <div class="hero-kicker">ClearView v4.0 &middot; Marked by Certainty</div>
      <h1>Every Claim Labelled. Every Counter-Argument Included.</h1>
      <p>
        Toggle any pill below to dim or isolate <strong>[E]</strong> what the text says, <strong>[I]</strong> what reasonably follows,
        <strong>[S]</strong> where we are wondering, and the <strong>Steelman</strong> (strongest opposing case).
      </p>
    </section>

    <details class="cv-reading-note">
      <summary>§0 How to read this document</summary>
      ${cv.methodology.map(renderBlockMarkdown).join("")}
    </details>
    <div class="filter-bar" role="group" aria-label="Epistemic honesty filter">
      <button class="pill badge-E ${hf.E ? "active" : ""}" data-hf="E">[E] Text Says</button>
      <button class="pill badge-I ${hf.I ? "active" : ""}" data-hf="I">[I] Inference</button>
      <button class="pill badge-S ${hf.S ? "active" : ""}" data-hf="S">[S] Speculation</button>
      <button class="pill badge-steel ${hf.steelman ? "active" : ""}" data-hf="steelman">Steelman</button>
      <div class="mode-switch" role="group" aria-label="Document view mode" style="margin-left:auto">
        <button class="mode-btn ${isFull ? "active" : ""}" data-cv-mode="full">Full Doc (19)</button>
        <button class="mode-btn ${!isFull ? "active" : ""}" data-cv-mode="section">Single Section</button>
      </div>
      <a href="clearview-booklet.html" class="btn-secondary" style="text-decoration:none">Full Booklet PDF</a>
      <button class="btn-secondary" data-print>Print</button>
    </div>

    <p class="cv-filter-status">${esc(statusText)}</p>

    <div class="cv-layout">
      <aside class="cv-sidebar" aria-label="ClearView sections">
        <button type="button" id="cv-toc-toggle" class="cv-toc-mobile-btn" aria-expanded="${state.cvTocOpen ? "true" : "false"}">
          <span>Jump to Section (&sect;${active.number}: ${esc(active.title)})</span>
          <span>${state.cvTocOpen ? "▲" : "▼"}</span>
        </button>
        <div class="cv-toc-list ${state.cvTocOpen ? "open" : ""}">${tocHtml}</div>
      </aside>
      <article class="cv-article">
        ${sectionsHtml}
        <details class="cv-reading-note">
          <summary>Appendix A — Reading list, by section</summary>
          ${cv.reading_list.map(renderBlockMarkdown).join("")}
        </details>
        ${glossaryHtml}
      </article>
    </div>
  `;
}

// ---- Subsection 1c: Transparent Curated Reading Paths (nested under One Thing) ----
function renderPathsBody() {
  const paths = state.data.reading_paths || [];
  const active = paths.find((p) => p.id === state.activePathId) || null;
  const byId = Object.fromEntries(state.data.passages.map((p) => [p.id, p]));

  const cardsHtml = paths
    .map(
      (path) => `
        <article class="path-card ${active && active.id === path.id ? "active" : ""}">
          <div>
            <div class="heard-meta">
              <span>${path.passage_ids.length} passages${path.duration === `${path.passage_ids.length} passages` ? "" : ` &middot; ${esc(path.duration)}`}</span>
              <span class="badge">Curated reading</span>
            </div>
            <h3>${esc(path.title)}</h3>
            <p>${esc(path.subtitle)}</p>
          </div>
          <div class="heard-actions">
            <button class="btn-primary" data-open-path="${esc(path.id)}">
              ${active && active.id === path.id ? "Reading Below" : "Open Path"}
            </button>
            <button class="btn-secondary" data-copy-path-link="${esc(path.id)}">Copy Link</button>
          </div>
        </article>
      `
    )
    .join("");

  let readerHtml = "";
  if (active) {
    const pathPassages = active.passage_ids.map((id) => byId[id]).filter(Boolean);
    const stepsHtml = pathPassages
      .map(
        (p, idx) => `
          <div class="path-step" data-passage-id="${esc(p.id)}">
            <div class="cont-meta">
              <button class="cont-ref-btn" data-verify="${esc(p.id)}" title="Open 3-Layer Verify Drawer">
                ${idx + 1}. ${esc(p.reference)} &middot; ${esc(ARC_LABELS[p.arc_phase] || p.arc_phase || "")}
              </button>
              <div class="cont-actions">
                <button class="btn-secondary" style="padding:0.2rem 0.55rem;font-size:0.76rem" data-verify="${esc(p.id)}">Verify (Greek / KJV)</button>
              </div>
            </div>
            <p class="cont-context">${esc(p.context)}</p>
            <p class="cont-spoken">${esc(p.spoken_text)}</p>
            ${
              p.ot_echo
                ? `<div class="ot-echo" style="margin-top:0.65rem;margin-bottom:0"><strong>Jewish Context (${esc(p.ot_echo.reference)}):</strong> ${esc(p.ot_echo.note)}</div>`
                : ""
            }
          </div>
        `
      )
      .join("");

    readerHtml = `
      <section class="path-reader" id="active-path-reader">
        <div class="heard-meta" style="margin-bottom:0.35rem">
          <span>Curated Path &middot; ${pathPassages.length} passages${active.duration === `${pathPassages.length} passages` ? "" : ` &middot; ${esc(active.duration)}`}</span>
          <button class="btn-secondary" data-close-path="1" style="padding:0.2rem 0.6rem;font-size:0.78rem">All Paths</button>
        </div>
        <h2 style="font-family:Georgia,serif;margin:0 0 0.4rem">${esc(active.title)}</h2>
        <div class="path-why"><strong>Why these passages were grouped:</strong> ${esc(active.why)}</div>
        <div class="heard-actions" style="margin-bottom:1rem">
          <button class="btn-primary" data-listen-path="${esc(active.id)}">Listen Straight Through</button>
          <button class="btn-secondary" data-copy-path-link="${esc(active.id)}">Copy Share Link</button>
          <button class="btn-secondary" data-jump-voice-arc="all">Read All 329 in Sequence</button>
        </div>
        ${stepsHtml}
      </section>
    `;
  }

  return `
    <div class="path-transparency">
      <strong>Upfront note on curation:</strong> Grouping passages is an editorial choice, and we don&rsquo;t hide it.
      Each path below states plainly <em>why</em> those passages were placed side by side. You can tap any reference
      to inspect the Greek, KJV 1769, and full surrounding context, or jump out to the complete 329-passage sequence at any time.
    </div>

    <section class="path-grid">${cardsHtml}</section>
    ${readerHtml}
  `;
}

// ---- Surface 4: Craft & Galactic Horizon ----
function renderCraft() {
  const doc = state.data.companions[state.companionTab] || state.data.companions.craft;
  const sectionsHtml = doc.sections
    .map(
      (sec) => `
        <section style="margin-bottom:2rem">
          <div class="heard-meta" style="margin-bottom:0.35rem">
            <span></span>
            <div>${badgeList(sec.labels)}</div>
          </div>
          <h2 style="font-family:Georgia,serif;margin:0 0 0.75rem">${esc(sec.title)}</h2>
          ${sec.blocks.map((b) => `<div class="cv-block kind-${b.kind}">${annotateGlossary(renderBlockMarkdown(b))}</div>`).join("")}
        </section>
      `
    )
    .join("");

  return `
    <section class="hero">
      <div class="hero-kicker">Applied Theology &amp; [S] Horizon</div>
      <h1>What Corruption Costs</h1>
      <p>
        Concrete inventories of what changes when fear, scarcity, ego, and death are subtracted from real life &mdash;
        craft, relationships, justice, and attention &mdash; followed by the clearly labelled <code>[S]</code> horizon.
      </p>
    </section>

    <div class="filter-bar" role="group" aria-label="Applied essays">
      <button class="pill ${state.companionTab === "craft" ? "active" : ""}" data-comp="craft">Craft</button>
      <button class="pill ${state.companionTab === "relationship" ? "active" : ""}" data-comp="relationship">Relationships</button>
      <button class="pill ${state.companionTab === "justice" ? "active" : ""}" data-comp="justice">Justice</button>
      <button class="pill ${state.companionTab === "attention" ? "active" : ""}" data-comp="attention">Attention</button>
      <button class="pill badge-S ${state.companionTab === "galactic" ? "active" : ""}" data-comp="galactic">Galactic Horizon [S]</button>
    </div>

    <article class="cv-article" style="max-width:860px">
      <aside class="kingdom-entry" aria-label="Connection to the words of Jesus">
        <h2>${state.companionTab === "galactic" ? "Speculative horizon [S]" : "Return to the words of Jesus [I]"}</h2>
        <p>${state.companionTab === "galactic" ? "The cosmic horizon is a possibility, not a promise made by Jesus. Keep it grounded in the Kingdom reading." : "This essay is an application of the Kingdom reading, not a new claim made by Jesus."}</p>
        <div class="guide-jumps">
          ${kingdomPassageLink(({craft:"Matthew 7:24–27", relationship:"John 13:34–35", justice:"Mark 10:42–45", attention:"Matthew 6:25–34", galactic:"Matthew 6:9–13"})[state.companionTab] || "Mark 10:42–45")}
          ${kingdomRouteLink("one-thing", "guide", "Return to One Thing")}
          ${state.companionTab === "galactic" ? kingdomRouteLink("clearview", "12", "Culture and new creation") : ""}
        </div>
      </aside>
      ${sectionsHtml}
    </article>
  `;
}

// ---- Surface 5: Retractions & Build Provenance ----
function renderRetractions() {
  const retractions = state.data.clearview.retractions;
  const manifest = state.manifest;

  const listHtml = retractions
    .map(
      (r) => `
        <div class="retraction-item">
          <strong>Retraction #${r.number}:</strong> ${renderInline(r.markdown)}
        </div>
      `
    )
    .join("");

  const inputRows = manifest
    ? Object.entries(manifest.inputs)
        .map(([k, v]) => `<tr><td class="mono">${esc(k)}</td><td class="mono">${esc(v)}</td></tr>`)
        .join("")
    : "";

  return `
    <section class="hero">
      <div class="hero-kicker">ClearView &sect;21 &middot; Public Accountability</div>
      <h1>Retractions &amp; Corrections</h1>
      <p>
        A framework that claims truth is structural cannot exempt itself. When ClearView v3.3 was audited critically,
        nine claims failed scrutiny &mdash; including fake confidence percentages, &ldquo;frequency as the compiler,&rdquo;
        and factual errors on physics and archaeology. Rather than quietly deleting them, they stay published here.
      </p>
    </section>

    <section style="max-width:860px;margin-bottom:2.5rem">
      <h2 class="serif">Historical retractions from v3.3</h2>
      ${listHtml}
    </section>
    <section style="max-width:860px;margin-bottom:2.5rem" aria-labelledby="corrections-heading">
      <h2 id="corrections-heading" class="serif">Corrections and editorial history</h2>
      <p>Changes to the public edition, with the reason for each change. These are separate from the nine historical theological and factual retractions above.</p>
      ${state.data.clearview.corrections.map(row => `<article class="retraction-item">
        <div class="mono" style="color:var(--ink-muted);font-size:.85rem">${esc(row.date)}</div>
        <h3>${esc(row.title)}</h3><p>${esc(row.change)}</p><p><strong>Why:</strong> ${esc(row.why)}</p>
      </article>`).join("")}
      <button class="btn-secondary" data-jump-cv="0">Read ClearView with its original methodology and reading list</button>
    </section>

    <section style="max-width:860px">
      <h2 class="serif">Deterministic Build Provenance (SHA-256)</h2>
      <p style="color:var(--ink-muted);font-size:0.9rem">
        This static site is compiled directly from the audited primary repositories with zero manual edits.
        Every input hash below corresponds to the audited source artifact listed in the build manifest.
      </p>
      <table class="manifest-table">
        <thead><tr><th>Source Artifact</th><th>SHA-256</th></tr></thead>
        <tbody>${inputRows}</tbody>
      </table>
    </section>
  `;
}

let cvSectionObserver = null;

function observeClearViewSections() {
  if (cvSectionObserver) {
    cvSectionObserver.disconnect();
    cvSectionObserver = null;
  }
  if (state.route !== "clearview" || state.clearviewMode !== "full" || typeof IntersectionObserver === "undefined") {
    return;
  }
  const sections = document.querySelectorAll(".cv-section-block");
  if (!sections.length) return;

  cvSectionObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      const num = Number(visible[0].target.id.replace("cv-sec-", ""));
      if (!num || num === state.clearviewSection) return;
      state.clearviewSection = num;
      const secObj = state.data?.clearview?.sections?.find((s) => s.number === num);
      const toggleLabel = document.querySelector("#cv-toc-toggle span:first-child");
      if (toggleLabel && secObj) {
        toggleLabel.textContent = `Jump to Section (§${secObj.number}: ${secObj.title})`;
      }
      document.querySelectorAll(".cv-toc-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.cvSec) === num);
      });
    },
    { rootMargin: "-15% 0px -65% 0px", threshold: 0 }
  );

  sections.forEach((sec) => cvSectionObserver.observe(sec));
}

function updateReadProgressAndTop() {
  const bar = document.getElementById("read-progress");
  const topBtn = document.getElementById("back-to-top");
  const docEl = document.documentElement;
  const scrollTop = window.scrollY || docEl.scrollTop || 0;
  const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
  if (bar) {
    const pct = maxScroll > 200 ? Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100)) : 0;
    bar.style.width = `${pct.toFixed(1)}%`;
  }
  if (topBtn) {
    topBtn.hidden = scrollTop < 520;
  }
}

function updateNavFade() {
  const nav = document.getElementById("main-nav");
  if (!nav) return;
  const hasMoreRight = nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 8;
  nav.classList.toggle("has-more-right", hasMoreRight);
}

function trapFocusIn(container, e) {
  if (!container || container.hidden || e.key !== "Tab") return false;
  const focusables = [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.offsetParent !== null
  );
  if (!focusables.length) return false;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
    return true;
  }
  if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

function captureFocus(el) {
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  const attrs = [...el.attributes].filter(a => a.name === "id" || a.name.startsWith("data-")).map(a => [a.name, a.value]);
  const selection = typeof el.selectionStart === "number"
    ? [el.selectionStart, el.selectionEnd, el.selectionDirection] : null;
  return { el, attrs, tag: el.tagName, route: state.renderedRoute, selection };
}

function restoreFocus(saved, root = document) {
  if (!saved || saved.route !== state.route) return false;
  let replacement = saved.el.isConnected && root.contains(saved.el) ? saved.el : null;
  if (!replacement && saved.attrs.length) {
    const candidates = [...root.querySelectorAll("button, input, select, a, textarea, summary")]
      .filter(el => el.tagName === saved.tag && saved.attrs.every(([k,v]) => el.getAttribute(k) === v));
    if (candidates.length === 1) replacement = candidates[0];
  }
  if (!replacement || replacement.closest("[hidden]")) return false;
  replacement.focus({ preventScroll: true });
  if (saved.selection && typeof replacement.setSelectionRange === "function") {
    replacement.setSelectionRange(...saved.selection);
  }
  return document.activeElement === replacement;
}

function render() {
  const app = document.getElementById("app");
  const focused = document.activeElement;
  const savedFocus = app.contains(focused) ? captureFocus(focused) : null;
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const active = btn.dataset.route === state.route;
    btn.classList.toggle("active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  if (state.route === "front-door") app.innerHTML = renderFrontDoor();
  else if (state.route === "one-thing") app.innerHTML = renderOneThing();
  else if (state.route === "voice") app.innerHTML = renderVoice();
  else if (state.route === "clearview") app.innerHTML = renderClearView();
  else if (state.route === "craft") app.innerHTML = renderCraft();
  else if (state.route === "retractions") app.innerHTML = renderRetractions();

  closeGlossaryPopover();
  bindDynamicEvents();
  state.renderedRoute = state.route;
  restoreFocus(savedFocus, app);
  observeClearViewSections();
  updateReadProgressAndTop();
  updateNavFade();
}

function setRoute(route, param) {
  if (route === "paths") {
    state.route = "one-thing";
    state.oneThingTab = "paths";
    state.activePathId = param || null;
    const hash = param ? `#paths/${param}` : "#paths";
    if (location.hash !== hash) history.pushState(null, "", hash);
  } else {
    state.route = route;
    if (route === "clearview" && param) {
      state.clearviewSection = Number(param) || 1;
    } else if (route === "one-thing" && param === "paths") {
      state.oneThingTab = "paths";
    } else if (route === "one-thing" && param === "guide") {
      state.oneThingTab = "guide";
    } else if (route === "craft" && param && ["craft", "relationship", "justice", "attention", "galactic"].includes(param)) {
      state.companionTab = param;
    }
    const hash = param ? `#${route}/${param}` : `#${route}`;
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  render();
  if (route === "clearview" && param) {
    const target = document.getElementById(`cv-sec-${Number(param)}`);
    if (target) {
      target.scrollIntoView({ behavior: "instant", block: "start" });
      return;
    }
  }
  if (route === "paths" && param) {
    const target = document.getElementById("active-path-reader");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
  }
  window.scrollTo({ top: 0, behavior: "instant" });
}

function bindDynamicEvents() {
  const app = document.getElementById("app");

  app.querySelectorAll("[data-front-filter]").forEach((el) =>
    el.addEventListener("click", () => {
      state.frontFilter = el.dataset.frontFilter;
      render();
    })
  );

  const expandBtn = document.getElementById("expand-all-cards");
  if (expandBtn) {
    expandBtn.addEventListener("click", () => {
      if (state.openedCards.size > 0) {
        state.openedCards.clear();
      } else {
        state.data.front_door.sayings.forEach((s) => state.openedCards.add(s.id));
        state.data.front_door.teachings.forEach((t) => state.openedCards.add(t.id));
      }
      render();
    });
  }

  app.querySelectorAll("[data-toggle-card]").forEach((el) =>
    el.addEventListener("click", () => {
      const id = el.dataset.toggleCard;
      if (state.openedCards.has(id)) state.openedCards.delete(id);
      else state.openedCards.add(id);
      render();
      // The control is replaced by render(); keep keyboard focus on its counterpart.
      [...app.querySelectorAll("[data-toggle-card]")].find((btn) => btn.dataset.toggleCard === id)?.focus({ preventScroll: true });
    })
  );

  app.querySelectorAll("[data-verify]").forEach((el) =>
    el.addEventListener("click", () => openVerifyDrawer(el.dataset.verify))
  );

  app.querySelectorAll("[data-jump-cv]").forEach((el) =>
    el.addEventListener("click", () => {
      closeVerifyDrawer();
      setRoute("clearview", el.dataset.jumpCv);
    })
  );

  app.querySelectorAll("[data-arc]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.arc = el.dataset.arc;
      state.voice.limit = 40;
      render();
    })
  );

  app.querySelectorAll("[data-aud]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.audience = el.dataset.aud;
      state.voice.limit = 40;
      render();
    })
  );

  app.querySelectorAll("[data-voice-mode]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.mode = el.dataset.voiceMode;
      if (state.voice.mode !== "continuous") player.stop(true);
      render();
    })
  );

  app.querySelectorAll("[data-play-from]").forEach((el) =>
    el.addEventListener("click", () => {
      const idx = Number(el.dataset.playFrom);
      player.startQueue(getFilteredPassages(), Number.isNaN(idx) ? 0 : idx);
    })
  );

  const playPauseBtn = document.getElementById("listen-play-pause");
  if (playPauseBtn) {
    playPauseBtn.addEventListener("click", () => player.togglePause());
  }
  const prevBtn = document.getElementById("listen-prev");
  if (prevBtn) {
    prevBtn.addEventListener("click", () => player.prev());
  }
  const nextBtn = document.getElementById("listen-next");
  if (nextBtn) {
    nextBtn.addEventListener("click", () => player.next());
  }
  const stopBtn = document.getElementById("listen-stop");
  if (stopBtn) {
    stopBtn.addEventListener("click", () => player.stop());
  }
  const rateSel = document.getElementById("listen-rate");
  if (rateSel) {
    rateSel.addEventListener("change", () => player.setRate(Number(rateSel.value) || 1.0));
  }
  const contCtxBtn = document.getElementById("toggle-cont-context");
  if (contCtxBtn) {
    contCtxBtn.addEventListener("click", () => {
      state.voice.showContext = !state.voice.showContext;
      render();
    });
  }

  if (state.route === "voice" && state.voice.mode === "continuous") {
    updateListenUI();
  }

  const toolsToggle = document.getElementById("voice-tools-toggle");
  if (toolsToggle) {
    toolsToggle.addEventListener("click", () => {
      const cur = state.voiceToolsOpen ?? (state.voice.mode === "cards");
      state.voiceToolsOpen = !cur;
      render();
      document.getElementById("voice-tools-toggle")?.focus({ preventScroll: true });
    });
  }

  const resetFiltersBtn = document.getElementById("voice-reset-filters");
  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener("click", () => {
      state.voice.arc = "all";
      state.voice.audience = "all";
      state.voice.book = "all";
      state.voice.otBook = "all";
      state.voice.query = "";
      state.voice.onlyEcho = false;
      state.voice.onlyVerified = false;
      state.voice.onlyBookmarked = false;
      state.voice.limit = 40;
      render();
    });
  }

  app.querySelectorAll("[data-onething-tab]").forEach((el) =>
    el.addEventListener("click", () => {
      state.oneThingTab = el.dataset.onethingTab;
      window.location.hash = state.oneThingTab === "paths" ? "paths" : "one-thing";
      render();
    })
  );

  const search = document.getElementById("voice-search");
  if (search) {
    search.addEventListener("input", () => {
      state.voice.query = search.value;
      state.voice.limit = 40;
      render();

    });
  }

  const bookSel = document.getElementById("voice-book");
  if (bookSel) {
    bookSel.addEventListener("change", () => {
      state.voice.book = bookSel.value;
      state.voice.limit = 40;
      render();
    });
  }

  const echoBtn = document.getElementById("toggle-echo");
  if (echoBtn) {
    echoBtn.addEventListener("click", () => {
      state.voice.onlyEcho = !state.voice.onlyEcho;
      if (!state.voice.onlyEcho) state.voice.otBook = "all";
      render();
    });
  }

  app.querySelectorAll("[data-ot-book]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.otBook = el.dataset.otBook;
      state.voice.onlyEcho = true;
      state.voice.limit = 40;
      render();
    })
  );

  const verBtn = document.getElementById("toggle-verified");
  if (verBtn) {
    verBtn.addEventListener("click", () => {
      state.voice.onlyVerified = !state.voice.onlyVerified;
      render();
    });
  }

  const moreBtn = document.getElementById("load-more-passages");
  if (moreBtn) {
    moreBtn.addEventListener("click", () => {
      state.voice.limit += 40;
      render();
    });
  }

  app.querySelectorAll("[data-cv-sec]").forEach((el) =>
    el.addEventListener("click", () => {
      const num = Number(el.dataset.cvSec);
      state.clearviewSection = num;
      state.cvTocOpen = false;
      window.location.hash = `clearview/${num}`;
      render();
      const target = document.getElementById(`cv-sec-${num}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    })
  );

  app.querySelectorAll("[data-cv-mode]").forEach((el) =>
    el.addEventListener("click", () => {
      state.clearviewMode = el.dataset.cvMode;
      render();
    })
  );

  const tocToggle = document.getElementById("cv-toc-toggle");
  if (tocToggle) {
    tocToggle.addEventListener("click", () => {
      state.cvTocOpen = !state.cvTocOpen;
      render();
    });
  }

  app.querySelectorAll("[data-hf]").forEach((el) =>
    el.addEventListener("click", () => {
      const key = el.dataset.hf;
      state.honestyFilter[key] = !state.honestyFilter[key];
      render();
    })
  );

  app.querySelectorAll("[data-comp]").forEach((el) =>
    el.addEventListener("click", () => {
      state.companionTab = el.dataset.comp;
      window.location.hash = `craft/${state.companionTab}`;
      render();
    })
  );

  app.querySelectorAll("[data-open-path]").forEach((el) =>
    el.addEventListener("click", () => {
      setRoute("paths", el.dataset.openPath);
    })
  );

  app.querySelectorAll("[data-close-path]").forEach((el) =>
    el.addEventListener("click", () => {
      setRoute("paths");
    })
  );

  app.querySelectorAll("[data-listen-path]").forEach((el) =>
    el.addEventListener("click", () => {
      const path = (state.data.reading_paths || []).find((x) => x.id === el.dataset.listenPath);
      if (!path) return;
      const byId = Object.fromEntries(state.data.passages.map((p) => [p.id, p]));
      const queue = path.passage_ids.map((id) => byId[id]).filter(Boolean);
      if (queue.length) player.startQueue(queue, 0);
    })
  );

  app.querySelectorAll("[data-copy-path-link]").forEach((el) =>
    el.addEventListener("click", async () => {
      const url = `${window.location.origin}${window.location.pathname}#paths/${el.dataset.copyPathLink}`;
      const orig = el.textContent;
      try {
        await copyText(url);
        el.textContent = "Link Copied!";
        setTimeout(() => (el.textContent = orig), 1600);
      } catch (_) {
        el.textContent = "Copy failed";
      }
    })
  );

  app.querySelectorAll("[data-route]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.preventDefault();
      setRoute(el.dataset.route, el.dataset.routeParam);
    })
  );

  app.querySelectorAll("[data-jump-voice-arc]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.arc = el.dataset.jumpVoiceArc;
      state.voice.audience = "all";
      state.voice.book = "all";
      state.voice.query = "";
      state.voice.onlyEcho = false;
      state.voice.onlyVerified = false;
      state.voice.mode = "continuous";
      setRoute("voice");
    })
  );

  app.querySelectorAll("[data-jump-voice-aud]").forEach((el) =>
    el.addEventListener("click", () => {
      state.voice.arc = "all";
      state.voice.audience = el.dataset.jumpVoiceAud;
      state.voice.book = "all";
      state.voice.query = "";
      state.voice.onlyEcho = false;
      state.voice.onlyVerified = false;
      state.voice.mode = "continuous";
      setRoute("voice");
    })
  );

  app.querySelectorAll("[data-gloss-term]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openGlossaryPopover(el.dataset.glossTerm);
    })
  );

  const bmBtn = document.getElementById("toggle-bookmarked");
  if (bmBtn) {
    bmBtn.addEventListener("click", () => {
      state.voice.onlyBookmarked = !state.voice.onlyBookmarked;
      render();
    });
  }

  const expBmBtn = document.getElementById("export-bookmarks");
  if (expBmBtn) {
    expBmBtn.addEventListener("click", () => {
      const payload = {
        schema_version: 1,
        bookmarks: [...state.bookmarks],
        last_read: state.lastReadId,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "clearview-bookmarks.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  const impBmBtn = document.getElementById("import-bookmarks");
  if (impBmBtn) {
    impBmBtn.addEventListener("click", () => {
      document.getElementById("bookmark-import-input")?.click();
    });
  }

  app.querySelectorAll("[data-bookmark]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBookmark(el.dataset.bookmark);
      render();
      if (state.openDrawerPassageId) {
        openVerifyDrawer(state.openDrawerPassageId);
      }
    })
  );

  app.querySelectorAll("[data-jump-passage]").forEach((el) =>
    el.addEventListener("click", () => {
      jumpToPassage(el.dataset.jumpPassage, false);
    })
  );
}

function syncFromHash() {
  const raw = window.location.hash.replace(/^#/, "");
  if (!raw) { state.route = "front-door"; return; }
  const [route, param] = raw.split("/");
  if (route === "search") {
    state.pendingOpenSearch = true;
    return;
  }
  if (route === "paths") {
    state.route = "one-thing";
    state.oneThingTab = "paths";
    state.activePathId = param || null;
    return;
  }
  if (["front-door", "one-thing", "voice", "clearview", "craft", "retractions"].includes(route)) {
    state.route = route;
    if (route === "clearview" && param && !Number.isNaN(Number(param))) {
      state.clearviewSection = Number(param) || 1;
    } else if (route === "one-thing" && (param === "paths" || param === "guide")) {
      state.oneThingTab = param;
    } else if (route === "craft" && param && ["craft", "relationship", "justice", "attention", "galactic"].includes(param)) {
      state.companionTab = param;
    } else if (route === "voice" && param) {
      state.voice.arc = "all";
      state.voice.audience = "all";
      state.voice.book = "all";
      state.voice.query = "";
      state.voice.onlyEcho = false;
      state.voice.onlyVerified = false;
      state.voice.onlyBookmarked = false;
      state.voice.mode = "continuous";
      try { state.pendingPassageSlug = decodeURIComponent(param); }
      catch (_) { state.pendingPassageSlug = null; }
    }
  }
}

async function init() {
  loadLocalPrefs();

  document.querySelectorAll("[data-route]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.preventDefault();
      setRoute(el.dataset.route, el.dataset.routeParam);
    })
  );

  document.getElementById("drawer-close").addEventListener("click", closeVerifyDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeVerifyDrawer);
  document.getElementById("verify-drawer").addEventListener("click", async (e) => {
    const cvBtn = e.target.closest("[data-jump-cv]");
    if (cvBtn) {
      closeVerifyDrawer();
      setRoute("clearview", cvBtn.dataset.jumpCv);
      return;
    }

    const copyQuoteBtn = e.target.closest("[data-copy-quote]");
    if (copyQuoteBtn) {
      const p = state.data?.passages.find((x) => x.id === copyQuoteBtn.dataset.copyQuote);
      if (p) {
        const text = `“${p.modern_english}” — ${p.reference}\nContext: ${p.context}\nVerify (Greek / KJV / Notes): ${passageDeepLink(p)}`;
        try {
          await copyText(text);
          copyQuoteBtn.textContent = "Copied!";
          setTimeout(() => (copyQuoteBtn.textContent = "Copy Quote"), 1600);
        } catch (_) {
          copyQuoteBtn.textContent = "Copy failed";
        }
      }
      return;
    }

    const copyLinkBtn = e.target.closest("[data-copy-link]");
    if (copyLinkBtn) {
      const p = state.data?.passages.find((x) => x.id === copyLinkBtn.dataset.copyLink);
      if (p) {
        try {
          await copyText(passageDeepLink(p));
          copyLinkBtn.textContent = "Link Copied!";
          setTimeout(() => (copyLinkBtn.textContent = "Copy Link"), 1600);
        } catch (_) {
          copyLinkBtn.textContent = "Copy failed";
        }
      }
      return;
    }

    const shareBtn = e.target.closest("[data-share-passage]");
    if (shareBtn && navigator.share) {
      const p = state.data?.passages.find((x) => x.id === shareBtn.dataset.sharePassage);
      if (p) {
        navigator
          .share({
            title: `${p.reference} — Words of Jesus`,
            text: `“${p.modern_english}” — ${p.reference}`,
            url: passageDeepLink(p),
          })
          .catch(() => {});
      }
      return;
    }

    const bmBtn = e.target.closest("[data-bookmark]");
    if (bmBtn) {
      const pid = bmBtn.dataset.bookmark;
      toggleBookmark(pid);
      render();
      openVerifyDrawer(pid);
    }
  });

  // Global Search Modal
  document.getElementById("global-search-open")?.addEventListener("click", openSearchModal);
  document.getElementById("search-close")?.addEventListener("click", closeSearchModal);
  document.getElementById("search-backdrop")?.addEventListener("click", closeSearchModal);
  document.getElementById("global-search-input")?.addEventListener("input", (e) => {
    renderSearchResults(e.target.value);
  });
  document.getElementById("search-results")?.addEventListener("click", (e) => {
    const hit = e.target.closest(".search-hit");
    if (!hit) return;
    closeSearchModal();
    if (hit.dataset.searchCv) {
      setRoute("clearview", hit.dataset.searchCv);
    } else if (hit.dataset.searchPassage) {
      jumpToPassage(hit.dataset.searchPassage, true);
    } else if (hit.dataset.searchHeard) {
      state.frontFilter = "all";
      state.openedCards.add(hit.dataset.searchHeard);
      setRoute("front-door");
    } else if (hit.dataset.searchGloss) {
      e.stopPropagation();
      openGlossaryPopover(hit.dataset.searchGloss);
    } else if (hit.dataset.searchComp) {
      setRoute("craft", hit.dataset.searchComp);
    } else if (hit.dataset.searchRetraction) {
      setRoute("retractions");
    }
  });

  const selectionToggle = document.getElementById("text-selection-toggle");
  const setSelection = enabled => {
    document.documentElement.classList.toggle("allow-touch-selection", enabled);
    selectionToggle.setAttribute("aria-pressed", String(enabled));
    selectionToggle.textContent = enabled ? "Selection on" : "Select text";
  };
  try { setSelection(localStorage.getItem("cv-touch-selection") === "true"); }
  catch (_) { setSelection(false); }
  selectionToggle.addEventListener("click", () => {
    const enabled = selectionToggle.getAttribute("aria-pressed") !== "true";
    setSelection(enabled);
    try { localStorage.setItem("cv-touch-selection", String(enabled)); } catch (_) {}
  });
  document.addEventListener("click", e => {
    if (e.target.closest("[data-print]")) window.print();
  });

  document.getElementById("gloss-pop-close").addEventListener("click", closeGlossaryPopover);
  document.addEventListener("click", (e) => {
    const pop = document.getElementById("glossary-popover");
    if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest("[data-gloss-term]")) {
      closeGlossaryPopover();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeSearchModal();
      closeVerifyDrawer();
      closeGlossaryPopover();
      return;
    }
    if (e.key === "Tab") {
      const searchModal = document.getElementById("search-modal");
      const verifyDrawer = document.getElementById("verify-drawer");
      if (searchModal && !searchModal.hidden) {
        trapFocusIn(searchModal, e);
        return;
      }
      if (verifyDrawer && !verifyDrawer.hidden) {
        trapFocusIn(verifyDrawer, e);
        return;
      }
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (e.target && e.target.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        openSearchModal();
      }
    }
  });

  // Swipe-right to close Verify Drawer on touch screens
  const drawerEl = document.getElementById("verify-drawer");
  if (drawerEl) {
    let sx = 0;
    let sy = 0;
    let tracking = false;
    drawerEl.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        tracking = true;
      },
      { passive: true }
    );
    drawerEl.addEventListener(
      "touchend",
      (e) => {
        if (!tracking || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (dx > 75 && dx > Math.abs(dy) * 1.4) {
          closeVerifyDrawer();
        }
      },
      { passive: true }
    );
  }

  // Reading text-size stepper (persisted in localStorage)
  const FONT_STEPS = [0.9, 1.0, 1.12, 1.24];
  const applyFontScale = (scale) => {
    const clamped = FONT_STEPS.reduce((best, s) => (Math.abs(s - scale) < Math.abs(best - scale) ? s : best), 1.0);
    state.fontScale = clamped;
    document.documentElement.style.setProperty("--font-scale", String(clamped));
    const resetBtn = document.getElementById("font-reset");
    if (resetBtn) resetBtn.textContent = `${Math.round(clamped * 100)}%`;
    try {
      window.localStorage.setItem("cv-font-scale", String(clamped));
    } catch (_) {
      // ignore
    }
  };
  let savedScale = 1.0;
  try {
    const rawScale = Number(window.localStorage.getItem("cv-font-scale"));
    if (!Number.isNaN(rawScale) && rawScale >= 0.85 && rawScale <= 1.35) savedScale = rawScale;
  } catch (_) {
    // default 1.0
  }
  applyFontScale(savedScale);

  document.getElementById("font-dec")?.addEventListener("click", () => {
    const idx = FONT_STEPS.indexOf(state.fontScale);
    applyFontScale(FONT_STEPS[Math.max(0, idx - 1)]);
  });
  document.getElementById("font-inc")?.addEventListener("click", () => {
    const idx = FONT_STEPS.indexOf(state.fontScale);
    applyFontScale(FONT_STEPS[Math.min(FONT_STEPS.length - 1, idx + 1)]);
  });
  document.getElementById("font-reset")?.addEventListener("click", () => applyFontScale(1.0));

  // Reading progress bar, back-to-top button, and mobile nav fade
  window.addEventListener("scroll", updateReadProgressAndTop, { passive: true });
  window.addEventListener("resize", () => {
    updateReadProgressAndTop();
    updateNavFade();
  });
  document.getElementById("main-nav")?.addEventListener("scroll", updateNavFade, { passive: true });
  const header = document.querySelector(".topbar");
  if (header && "ResizeObserver" in window) {
    const updateHeader = () => document.documentElement.style.setProperty("--header-height", `${header.getBoundingClientRect().height}px`);
    new ResizeObserver(updateHeader).observe(header);
    updateHeader();
  }
  document.querySelector(".skip-link")?.addEventListener("click", e => { e.preventDefault(); document.getElementById("app").focus(); });
  document.getElementById("back-to-top")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Quiet offline indicator
  const syncOfflinePill = () => {
    const pill = document.getElementById("offline-pill");
    if (pill) pill.hidden = navigator.onLine !== false;
  };
  syncOfflinePill();
  window.addEventListener("online", syncOfflinePill);
  window.addEventListener("offline", syncOfflinePill);

  const applyTheme = (theme) => {
    const resolved = theme === "paper" ? "paper" : "slate";
    document.documentElement.dataset.theme = resolved;
    const lbl = document.getElementById("theme-label");
    if (lbl) lbl.textContent = resolved === "slate" ? "☀" : "☾";
    const themeText = document.getElementById("theme-text");
    if (themeText) themeText.textContent = resolved === "slate" ? " Light" : " Dark";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", resolved === "slate" ? "#141311" : "#faf8f4");
    try {
      window.localStorage.setItem("cv-theme", resolved);
    } catch (_) {
      // ignore storage errors in private mode
    }
  };

  let initialTheme = "slate";
  try {
    const saved = window.localStorage.getItem("cv-theme");
    if (saved === "paper" || saved === "slate") initialTheme = saved;
  } catch (_) {
    // default slate
  }
  applyTheme(initialTheme);

  document.getElementById("theme-toggle").addEventListener("click", () => {
    const cur = document.documentElement.dataset.theme;
    applyTheme(cur === "slate" ? "paper" : "slate");
  });

  // Local bookmark JSON import
  document.getElementById("bookmark-import-input")?.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !state.data) return;
    const importRoute = state.route;
    try {
      if (file.size > 1000000) throw new Error("File too large");
      const parsed = JSON.parse(await file.text());
      const validIds = new Set(state.data.passages.map((p) => p.id));
      if (!parsed || parsed.schema_version !== 1 || !Array.isArray(parsed.bookmarks)) throw new Error("Invalid bookmark file");
      const incoming = parsed.bookmarks;
      const before = state.bookmarks.size;
      incoming.forEach((id) => {
        if (validIds.has(id)) state.bookmarks.add(id);
      });
      if (parsed.last_read && validIds.has(parsed.last_read)) {
        recordLastRead(parsed.last_read);
      }
      window.localStorage.setItem("cv-bookmarks", JSON.stringify([...state.bookmarks]));
      render();
      const count = state.bookmarks.size - before;
      const status = document.getElementById("bookmark-import-status");
      if (state.route === importRoute && status) {
        status.textContent = `Imported ${count} new bookmark${count === 1 ? "" : "s"}.`;
        document.getElementById("import-bookmarks")?.focus();
      }
    } catch (_) {
      const status = document.getElementById("bookmark-import-status");
      if (state.route === importRoute && status) status.textContent = "Could not import. Choose a valid ClearView bookmark JSON file." ;
    }
  });

  // Re-acquire Wake Lock when returning to foreground during active audio playback
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && player.playing) {
      player.acquireWakeLock();
    }
  });

  // Quiet, optional PWA install button in footer (hidden once installed/standalone)
  let deferredInstallPrompt = null;
  const installBtn = document.getElementById("install-app-btn");
  const isStandalone = () =>
    window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn && !isStandalone()) {
      installBtn.hidden = false;
    }
  });

  installBtn?.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } catch (_) {
      // ignore
    }
    deferredInstallPrompt = null;
    installBtn.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });

  // Non-intrusive update toast buttons
  document.getElementById("update-refresh-btn")?.addEventListener("click", () => {
    window.location.reload();
  });
  document.getElementById("update-dismiss-btn")?.addEventListener("click", () => {
    const toast = document.getElementById("update-toast");
    if (toast) toast.hidden = true;
  });

  window.addEventListener("hashchange", () => {
    syncFromHash();
    render();
    applyPendingPassageDeepLink();
    if (state.pendingOpenSearch) {
      state.pendingOpenSearch = false;
      openSearchModal();
    }
  });

  window.addEventListener("beforeunload", () => player.stop(true));

  try {
    const [dataRes, manRes, audioRes] = await Promise.all([
      fetch("data/site-data.json"),
      fetch("manifest.json"),
      fetch("data/audio-manifest.json"),
    ]);
    if (!dataRes.ok) throw new Error(`HTTP ${dataRes.status} loading site-data.json`);
    state.data = await dataRes.json();
    state.manifest = manRes.ok ? await manRes.json() : null;
    if (audioRes.ok) {
      state.audioManifest = await audioRes.json();
    }
    if (state.manifest) {
      const h = state.manifest.outputs["data/site-data.json"].slice(0, 12);
      document.getElementById("footer-hash").textContent = `build sha256:${h} · ${state.data.stats.total_passages} passages · ${state.data.stats.retractions} retractions`;
    }
    syncFromHash();
    render();
    applyPendingPassageDeepLink();
    if (state.pendingOpenSearch) {
      state.pendingOpenSearch = false;
      openSearchModal();
    }
  } catch (err) {
    document.getElementById("app").innerHTML = `<p style="color:var(--steel-ink)">Failed to load site data: ${esc(err.message)}. Serve <code>dist/</code> over HTTP (e.g. <code>python3 -m http.server -d dist</code>).</p>`;
  }

  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;
      const toast = document.getElementById("update-toast");
      if (toast) toast.hidden = false;
    });
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
      // Service worker registration is optional (e.g. non-secure origins or private tabs)
    });
  }
}

init();
