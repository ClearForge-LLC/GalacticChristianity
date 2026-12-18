# GalacticChristianity — roadmap

**Status:** current, 2026-12-11. Dependency-ordered phases from corpus reconciliation through public launch.
**Author:** Gemini (Neon) · **Gate:** the owner (Scotty) · **Supersedes:** none.
**Read first:** `docs/northstar.md` (invariants 1–6), then `docs/architecture.md` (shape and rulings R1–R6).

---

## 1. How this document works

Phases are **dependency-ordered, not calendar-ordered.** A phase is complete only when every line of its exit gate passes with measured output. Work orders follow the organization's `repo-genesis` §6 numbering scheme with project prefix **`GC`**: `GC-WO-PSNN[a]`. No phase number or work-order ID is ever renumbered or reused.

## 2. Critical path at a glance

```
P0 Corpus Hygiene & Companion Craft  (complete in clone)
  └──► P1 Core Static Site, Chapbook & Recording Kit  (complete in clone; awaiting visual QA)
         └──► P2 Polish, Booklet Export & Full Verification  (next)
                └──► P3 Human Audio & Public Deployment  (gated on owner decisions #1–#3)
```

## 3. Phases and exit gates

### P0 — Corpus Hygiene & Applied Craft

**Goal:** Ensure `ClearView_v4_0.md` and `WordsOfJesus` are free of retracted v3.3 echoes, add Thread #6 (*What Corruption Costs a Craft*), and establish the non-destructive enrichment contract.
**Depends on:** nothing.

**Exit gate**
- `WordsOfJesus/docs/notes/clearview-convergence.md` archived under `WordsOfJesus/docs/history/` with superseded banner.
- `docs/WhatCorruptionCostsACraft_v1_0.md` drafted under `[E]`/`[I]`/`[S]` labels with a steelman section.
- `WordsOfJesus/tools/enrich.py validate` exits `0` with 329/329 1:1 parity and 100% curated `spoken_text`.

### P1 — Interactive Reading Experience, Chapbook & Recording Kit

**Goal:** Build the zero-dependency, fail-closed static web app (`site/`), continuous read/listen mode, print chapbook, and human-narration studio kit.
**Depends on:** P0.

**Exit gate**
- `python3 site/build.py` exits `0` and emits deterministic `dist/site-data.json`, `dist/chapbook.html`, `dist/recording-kit/*`, and `dist/manifest.json` (invariants 1, 2, 5, 6).
- `node --check site/src/app.js` exits `0`.
- `pytest -q site/tests/test_build.py` passes all fail-closed and determinism checks (10/10 green).
- Live visual & mobile inspection completed by the owner on the S25 Ultra (Paper + Dark Slate themes, Verify Drawer, Honesty Filter, Continuous Listen, Print preview).

### P2 — Polish, ClearView Print Booklet & Remaining Verification

**Goal:** Close UX findings from P1 mobile QA, add a standalone print-ready `ClearView v4.0` booklet (`dist/clearview-booklet.html`), and promote remaining high-priority Luke/John passages in `WordsOfJesus` from `draft` to `verified` with expanded Old Testament echoes.
**Depends on:** P1.

**Exit gate**
- `dist/clearview-booklet.html` generated deterministically by `build.py` and covered by `tests/test_build.py`.
- All mobile QA findings from P1 resolved and re-verified on S25 Ultra.
- `docs/northstar.md`, `docs/architecture.md`, and `docs/roadmap.md` pass `check_docs.py` with 0 errors and are ratified by the owner.
- Pull request merged cleanly into `main` on both `WordsOfJesus` and `GalacticChristianity`.

### P3 — Human Audio Narration & Public Deployment

**Goal:** Record and wire real human narration (starting with Act I or Act III) via `site/src/audio-manifest.json` and deploy `site/dist/` to public static hosting.
**Depends on:** P2 + Owner decisions #1, #2, #3 (`docs/architecture.md` §6).

**Exit gate**
- At least one full emotional act (or flagship set of passages) recorded in human voice, validated by `load_and_verify_audio_manifest()`, and verified playing natively in mobile and desktop browsers.
- Site deployed to public static hosting with zero third-party trackers or cookies (invariant 4).
- Public `manifest.json` SHA-256 matches the tagged release commit build.

## 4. Reconciliation — plan versus built

| Phase | Built (in clone on Precision) | Still owed for exit gate |
|---|---|---|
| **P0** | v3.3 convergence note archived; `WhatCorruptionCostsACraft_v1_0.md` written; 329/329 `spoken_text` curated & validated | PR merge into upstream `main` |
| **P1** | `site/build.py`, `export_book.py`, `export_recording_kit.py`, 6 interactive surfaces, inline glossary popovers, `10/10` pytest green, `node --check` green, live S25 Ultra mobile QA round 1 complete | Final confirmation of P2 mobile fixes on S25 Ultra |
| **P2** | `export_clearview_booklet.py` (`dist/clearview-booklet.html`), `84` OT echoes / `122` verified enrichments / `91` ClearView links, Dark Slate default + mobile header + ClearView Full Doc/TOC fixes + `user-select: none` guard, network-first `sw.js`, PWA (`manifest.webmanifest` + `icon.svg`), Global Search modal, `#voice/<slug>` deep-links + Copy Quote/Share, local Continue Reading + Bookmarks, steering docs synced | Final S25 Ultra visual sign-off, owner ratification, PR merge |
| **P3** | `src/audio-manifest.json` hook and `recording-kit/` built | Owner decisions #1–#3, human audio recording, public static deploy |

## 5. Amendments

| Date | Section | Change | Rationale |
|---|---|---|---|
| 2026-12-11 | — | Initial roadmap authored | Sequenced P0–P3 with checkable exit gates and reconciliation table from the December 2026 autonomous build. |
| 2026-12-11 | §4 | Updated P1/P2 reconciliation with completed ClearView print booklet, 84 OT echoes, network-first PWA/SW, Global Search, deep-links/bookmarks, and S25 Ultra mobile fixes. | Kept roadmap reconciliation synchronized with measured clone state. |

## 6. Provenance

Authored on 2026-12-11 by Gemini (Neon) on Precision. Aligned with `docs/northstar.md` and `docs/architecture.md`.
