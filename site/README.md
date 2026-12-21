# ClearView & Words of Jesus — Static Reading Experience & Chapbook

Zero-dependency, fail-closed static web application and print-ready chapbook generator compiling directly from the audited primary repositories (`WordsOfJesus` and `GalacticChristianity`).

## Build & Verify

```bash
# Build deterministic static site + chapbook edition into dist/
python3 build.py

# Export standalone chapbook HTML, ClearView booklet, or studio recording kit directly (optional)
python3 export_book.py --out dist/chapbook.html
python3 export_clearview_booklet.py --out dist/clearview-booklet.html
python3 export_recording_kit.py --out dist/recording-kit

# Check frontend JavaScript syntax
node --check src/app.js

# Run fail-closed & determinism test suite
pytest -q tests/test_build.py

# Check UI rendering against the generated data (run build.py first)
node tests/test_ui.js

# Preview locally
python3 -m http.server 8080 -d dist
```

## Surfaces Built
- **One Thing:** The King and His Kingdom reading path, an explicitly interpretive guide and Lord’s Prayer map linking primary passages, ClearView and practical essays.
- **Heard vs. Page:** 12 misquoted sayings of Jesus + 10 popular teachings from ClearView §20 with one-click zoom-out to context, Greek terms, and 3-layer verification.
- **The Voice (329 curated passages):**
  - **Continuous Read / Listen Mode:** distraction-free 68ch serif sheet grouped by the five emotional/canonical acts, with a sticky dual-backend audio bar (uses human recordings from `src/audio-manifest.json` automatically when present; falls back to browser speech preview with `0.85×`–`1.25×` speed control).
  - **Study Cards Mode:** full audience filters, book selector, OT echoes, ClearView cross-links, and slide-out **3-Layer Verify Drawer** (Modern English · KJV 1769 · Textus Receptus Greek · Context · Variant Notes).
- **ClearView v4.0 — Marked by Certainty:** Interactive `[E]` / `[I]` / `[S]` / `Steelman` honesty filter pills across all 19 sections.
- **Craft & Horizon:** *What Corruption Costs a Craft* alongside *Galactic Christianity* (explicitly badged `[S]`).
- **Retractions & Provenance (§21):** All 9 public retractions plus live SHA-256 hashes of every input artifact.
- **Print Chapbook (`dist/chapbook.html`):** Two-column editorial spread (context/Greek/OT echo in the left margin, curated `spoken_text` in the right column) ready for browser Print-to-PDF.

## What `build.py` Enforces (Fail-Closed)
- 1:1 `passage_id` and `reference` parity between `WordsOfJesus/data/passages.jsonl` and `data/enrichments.jsonl`.
- 100% curated `spoken_text` coverage (329/329) before chapbook export succeeds.
- All 12 misunderstandings in `misunderstandings-and-hidden-themes.md` resolve to real passage UUIDs.
- Every ClearView v4.0 section (§1–§19) carries an explicit `[E]`, `[I]`, or `[S]` label.
- Every ClearView §20 summary table row points to a real section number.
- All 9 ClearView §21 retractions are present and emitted.
- `src/audio-manifest.json` references only valid act names and real passage UUIDs.
- Byte-identical deterministic builds recorded in `dist/manifest.json` with SHA-256 hashes of every input and output.

## Browser regression audit

Run from the repository root with Node 18+, the `ws` WebSocket package
and a locally installed Google Chrome (or set `CHROME_BIN`):

```bash
node site/tests/test_browser.cjs
```

The test serves only `site/dist` on an ephemeral loopback port and uses
an isolated Chrome profile. It checks all six routes at seven viewport
sizes (320, 390, 412, 768, 1024, 1440 and 1920 CSS pixels), keyboard skip/activation
and dialog dismissal, bookmark import and malformed-file rejection,
print output, the service-worker offline reload and cached booklets,
and the listening control's visible state. It does not prove physical
audio output, screen-reader behavior, native printer output or device-
specific browser behavior. On an already isolated test container that
does not support the Chrome sandbox, `CV_TEST_NO_SANDBOX=1` can be used
for local trusted fixture content only; do not use that setting for
browsing external sites.

Manual acceptance: on Android Chrome and iPad Safari, verify touch
navigation (portrait/landscape), system text scaling, browser speech
audibility and pause/resume/stop, and the native print/share dialogs.


## Publishing both reading editions

The interactive site and standalone chapbook are two presentations of the same
pinned WordsOfJesus data. The generated `site/dist/chapbook.html` is the sole
chapbook artifact; do not maintain a separate hand-edited copy.

The GitHub Actions workflow verifies the checked-in output and browser/pytest
suite before publishing. Production publishing is gated by the repository
Actions variable `CLEARVIEW_AUTO_DEPLOY=true` and the `clearview-production`
environment with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
The two existing dedicated projects are `clearview` and `wordsofjesus`; the
workflow verifies both are direct-upload projects with production branch
`main` and active expected custom domains before uploading to either. The
standalone site receives the same verified chapbook as `index.html`,
alongside its print script and security headers. There is no optional second
target or separate project-name variable. Never put secret values in
repository variables or logs.

The workflow publishes ClearView first and checks its manifest, then publishes
the standalone artifact and compares both public HTML files and the standalone
print script byte-for-byte. The two Cloudflare deployments are not atomic:
if either verification fails, the workflow fails; inspect the failed job and
rerun from the current main after correction. A skipped deploy is not a live
release. Both domains must pass verification before deployment succeeds.
