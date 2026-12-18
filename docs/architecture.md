# GalacticChristianity — architecture

**Status:** current, 2026-12-11. Describes the corpus layout and the verified zero-dependency static site, chapbook, and studio recording-kit pipeline under `site/`.
**Author:** Gemini (Neon) · **Gate:** the owner (Scotty) · **Supersedes:** none.
**Read first:** `docs/northstar.md` (which defines invariants 1–6). Sequencing and exit gates live in `docs/roadmap.md`.

---

## 1. How to use this document

This document owns the shape of the repository, measured ground truth, stack rulings with their reasons, cross-repo seams, and open questions. Invariants are defined in `docs/northstar.md` §4 and cited here by number only.

**Divergence rule:** any architectural deviation is recorded as a dated row in §7 (Amendments). Undocumented drift is a defect.

## 2. Ground truth — measured, not assumed

All measurements below were run on Precision (`review/GalacticChristianity/site` and `review/WordsOfJesus`) on 2026-12-11 using Python 3.12.3 and Node v18.19.1:

| Fact | Measured result |
|---|---|
| `WordsOfJesus` primary & enrichment parity | `python tools/enrich.py validate` → `OK: 329/329` bound 1:1 to `passages.jsonl` |
| Clean `spoken_text` coverage | `329/329` (100% — `122` hand-verified, `207` draft; `0` remaining narrator-framing gaps) |
| Linked analytical enrichments | `12/12` misunderstandings, `105` OT echoes, `91` ClearView v4.0 passage links |
| Static site + chapbook + ClearView booklet + recording-kit build | `python build.py` → `ok: true` in `0.12s` (`data_sha256: e7531f500693...`) |
| ClearView parsed structure | `19` labelled sections (§1–§19), `10` §20 summary rows, `9` §21 retractions, `11` Appendix B glossary terms |
| Guided entry (`one-thing.md`) | `9` sections parsed into `site-data.json` |
| Frontend JS syntax | `node --check src/app.js` and `node --check src/sw.js` → exit `0` |
| Fail-closed & determinism test suite | `pytest -q tests/test_build.py` → `10 passed in 0.35s` (verifies `site-data.json`, `chapbook.html`, `clearview-booklet.html`, `sw.js`, `manifest.webmanifest`, `icon.svg`, `cue-sheet.html`, `manifest.json`) |
| Human audio recordings | `0` recorded acts, `0` recorded passages (`src/audio-manifest.json` validated empty; browser speech preview active) |
| Mobile QA & public hosting | **Mobile QA in progress on S25 Ultra** (Dark Slate default, mobile header, ClearView Full Doc + jump toggle, `user-select: none` guard, network-first `sw.js`, PWA manifest, global search, passage deep-links + bookmarks); not yet deployed to public hosting |

### 2.1 Corrections to earlier assumptions

| Earlier assumption | What was found |
|---|---|
| Frontend should use Vite + React + TypeScript (`docs/Gemini/review.md` §2) | Zero-dependency Python 3 stdlib + vanilla HTML5/CSS3/ES Modules achieves instant 0.11s deterministic builds, zero `node_modules` supply-chain surface, and effortless offline archival — matching ClearForge's stdlib discipline in `sinapi` |
| `WordsOfJesus` already had narrative stripped everywhere | Programmatic scan found 119 KJV / 109 Modern English rows with narrator tags; resolved non-destructively via `data/enrichments.jsonl` + `data/curated_overrides.json` |
| `ClearView_v4_0.md` was completely free of v3.3 echoes across both repos | `WordsOfJesus/docs/notes/clearview-convergence.md` still held retracted v3.3 frequency/compiler claims; archived to `WordsOfJesus/docs/history/clearview-convergence-v3_3.md` |

## 3. Shape — corpus inputs and static build pipeline

```
  review/WordsOfJesus/ (read-only input)         review/GalacticChristianity/ (read-only input)
  ├── data/passages.jsonl (329, immutable)       ├── clearview/ClearView_v4_0.md (§1-21, App B)
  ├── data/enrichments.jsonl (329, 1:1 UUID)     ├── docs/WhatCorruptionCostsACraft_v1_0.md
  ├── docs/one-thing.md (9 sections)             ├── docs/GalacticChristianity_v1_0.md ([S])
  └── docs/notes/misunderstandings-*.md (12)     └── site/src/audio-manifest.json (human audio hook)
                        │                                           │
                        └───────────────────┬───────────────────────┘
                                            ▼
                     site/build.py  (Python 3 stdlib, fail-closed)
                     ├── validates 1:1 UUID/ref parity & 329/329 spoken_text
                     ├── enforces [E]/[I]/[S] labels, §20 links, 9 retractions
                     ├── validates audio-manifest.json UUIDs & act keys
                     ├── stamps deterministic ?v= hashes & network-first sw.js
                     ├── calls export_book.py -> dist/chapbook.html
                     ├── calls export_clearview_booklet.py -> dist/clearview-booklet.html
                     └── calls export_recording_kit.py -> dist/recording-kit/*
                                            │
                                            ▼
                     site/dist/ (deterministic, zero-tracking static PWA bundle)
                     ├── index.html, styles.css, app.js, sw.js, manifest.webmanifest, icon.svg
                     ├── data/site-data.json, data/audio-manifest.json
                     ├── chapbook.html (2-column print-ready WordsOfJesus book)
                     ├── clearview-booklet.html (print-ready ClearView v4.0 booklet)
                     ├── recording-kit/{cue-sheet.html, audio-manifest.template.json, README.txt}
                     └── manifest.json (SHA-256 of every input and output)
```

### Surfaces in `site/src/app.js`
1. **Heard vs. Page (`#front-door`):** 12 misquoted sayings + 10 ClearView §20 teachings with zoom-out cards.
2. **One Thing (`#one-thing`):** 5-minute guided entry essay with live jumps into Audience and Arc filters.
3. **The Voice (`#voice`):** Dual mode — **Continuous Read / Listen** (68ch serif sheet, sticky dual-backend audio bar using human recordings first and browser `speechSynthesis` fallback) and **Study Cards** (filters, OT echoes, ClearView links, slide-out **3-Layer Verify Drawer**).
4. **ClearView v4.0 (`#clearview`):** Interactive `[E]` / `[I]` / `[S]` / `Steelman` honesty filters, inline Appendix B glossary popovers, and linked primary passages.
5. **Craft & Horizon (`#craft`):** *What Corruption Costs a Craft* alongside *Galactic Christianity* (badged `[S]`, honoring invariant 3).
6. **Retractions (`#retractions`):** All 9 §21 retractions plus live SHA-256 input provenance from `manifest.json` (honoring invariants 2 and 6).

## 4. Architectural rulings in force

| ID | Ruling | Rationale | Invariants |
|---|---|---|---|
| R1 | Zero-dependency Python 3 stdlib for `site/build.py`, `export_book.py`, `export_recording_kit.py` | Eliminates third-party build supply-chain drift and keeps builds deterministic and fast (`0.11s`). | 5, 6 |
| R2 | Vanilla HTML5 + CSS3 + ES Modules for `site/src/` (no React/bundler/analytics) | Sub-second load, zero tracking, zero dependency rot, native print/audio APIs. | 4, 6 |
| R3 | Cross-repo read-only contract: `site/build.py` reads `../WordsOfJesus` without ever writing to it | Keeps `WordsOfJesus` sovereign and immutable; enrichment curation happens strictly via `WordsOfJesus/tools/enrich.py`. | 5 |
| R4 | Dual-backend audio controller driven by `site/src/audio-manifest.json` | Lets everyday readers listen immediately via browser speech preview while giving human narration a zero-code drop-in path. | 4, 5 |
| R5 | `ClearLens` stays out of `site/build.py` and `site/src/` | Preserves the boundary between biblical exegesis and speculative ML representation geometry. | 3 |
| R6 | `site/dist/` is generated build output (not hand-edited) | Prevents divergence between source Markdown/JSONL and deployed HTML. | 5, 6 |

## 5. Seams and boundaries

| Seam | Kind | Enforcement | Invariant |
|---|---|---|---|
| `WordsOfJesus/data/` → `site/build.py` | Read-only data contract | 1:1 UUID + reference check; refuses missing `spoken_text` on chapbook/kit export | 5 |
| `ClearView_v4_0.md` → `site/build.py` | Epistemic contract | Fails closed if any §1–§19 heading lacks `[E]`/`[I]`/`[S]`, any §20 link breaks, or §21 has fewer than 9 retractions | 1, 2 |
| `src/audio-manifest.json` → `site/build.py` | Asset contract | Fails closed on unknown act keys or passage UUIDs not in `passages.jsonl` | 5 |
| `site/dist/` → public reader | Trust boundary | Zero external scripts/fonts/trackers; SHA-256 `manifest.json` exposed in UI | 4, 6 |

## 6. Open questions

| # | Question | Decider | Blocks |
|---|---|---|---|
| 1 | Public domain name and static hosting target (Cloudflare Pages, GitHub Pages, or self-hosted) | Owner (Scotty) | Phase P3 (Public Release) |
| 2 | Who records the human narration audio (Scotty, volunteer narrator, or per-act release schedule) | Owner (Scotty) | Phase P3 audio milestone |
| 3 | Whether `site/dist/` should later be `.gitignore`d and built in CI (default for initial `main` merge: kept committed as-is for zero-build hosting) | Owner (Scotty) | P3 |
| 4 | Whether the interactive site remains inside `GalacticChristianity/site/` or moves to its own `ClearView-site` repo later | Owner (Scotty) | Post-P3 |

## 7. Amendments

| Date | Section | Change | Rationale |
|---|---|---|---|
| 2026-12-11 | — | Initial architecture authored | Recorded measured ground truth, zero-dependency stack rulings (R1–R6), seams, and open questions after `site/` passed 10/10 tests. |
| 2026-12-11 | §2, §3, §6 | Added `clearview-booklet.html`, network-first `sw.js`, installable PWA (`manifest.webmanifest` + `icon.svg`), Global Search modal, `#voice/<slug>` deep-links + Copy Quote/Share, `localStorage` Continue Reading + Bookmarks, and S25 Ultra mobile QA fixes; synced OT echoes (`84`), verified rows (`122`), and ClearView links (`91`). Closed open question #5. | Completed P2 deliverables and mobile UX polish from live S25 Ultra testing. |

## 8. Provenance

Authored on 2026-12-11 by Gemini (Neon) on Precision from measured outputs of `site/build.py`, `site/tests/test_build.py`, `node --check src/app.js`, and `WordsOfJesus/tools/enrich.py`. Citations to `northstar.md` invariants use their §4 numbers.

## 9. Security posture

The public site is a zero-backend static bundle with no user accounts, no database, no server-side execution, and no third-party scripts, fonts, or analytics (invariant 4). Supply-chain exposure is minimized by building strictly with Python 3 standard library (`site/build.py`) and vanilla HTML/CSS/ES Modules (`site/src/`). All HTML interpolated from source data in `app.js`, `export_book.py`, and `export_recording_kit.py` is escaped via `esc()` / `html.escape`, and every input and output artifact is pinned by SHA-256 in `dist/manifest.json` (invariant 6).

