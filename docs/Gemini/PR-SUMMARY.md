# PR-Ready Summary — WordsOfJesus & GalacticChristianity Build-Out

**Date:** 2026-12-11
**Builder:** Gemini (Neon)
**Workspace Clones:** `review/WordsOfJesus` and `review/GalacticChristianity`
**Verification Status:** All checks green (`enrich.py validate`: 329/329 OK · `node --check src/app.js`: OK · `build.py`: deterministic OK · `pytest -q tests/test_build.py`: 10/10 passed)

---

## PR 1: `ClearForge-LLC/WordsOfJesus` — Pre-Build Audit Cleanup & Non-Destructive Enrichment Layer

### Summary of Changes
- **P0/P1 Audit Cleanups:**
  - Moved `docs/notes/clearview-convergence.md` → `docs/history/clearview-convergence-v3_3.md` with an explicit superseded banner so retracted ClearView v3.3 claims (frequency/source-code mechanism, retired Roman-numeral theses) no longer sit live beside v4.0.
  - Scrubbed the exposed internal PupPad/Supabase project reference ID from `docs/project-spec.md` and updated its status block to reflect the 329 audited passages.
  - Updated `README.md` with a transparent 1-paragraph **Why Textus Receptus + KJV 1769?** rationale, dialogue-framing/elision documentation, and the new enrichment pipeline.
- **Immutable Primary Source + Enrichment Layer (`data/passages.jsonl` untouched):**
  - Added `data/enrichments.schema.json` (JSON Schema Draft 2020-12).
  - Added `tools/enrich.py` (zero-dependency Python 3 stdlib CLI: `init`, `validate`, `stats`) enforcing fail-closed 1:1 `passage_id` + `reference` parity against `data/passages.jsonl`.
  - Added `data/curated_overrides.json` + generated `data/enrichments.jsonl`:
    - **329/329 passages** with clean, uninterrupted `spoken_text` (`0` remaining manual narrator-stripping items).
    - **122 hand-verified** enrichments (`207` draft), **12/12 core misunderstandings** linked, **84 Old Testament echoes** linked across Matthew, Mark, Luke, John, and Revelation, and **91 ClearView v4.0 section cross-links**.
- **Review Record:**
  - Added `docs/Gemini/review.md` documenting the pre-build audit and enrichment plan.

### Verification Commands
```bash
python3 tools/enrich.py validate
python3 tools/enrich.py stats
```

---

## PR 2: `ClearForge-LLC/GalacticChristianity` — *What Corruption Costs a Craft* + Zero-Dependency Interactive Reading Experience & Print Exporters

### Summary of Changes
- **Thread #6 & Companion Essays Drafted:**
  - Added `docs/WhatCorruptionCostsACraft_v1_0.md` (linked from `README.md`) following ClearView v4.0's `[E]` / `[I]` / `[S]` discipline across four crafts (cooking/hospitality, engineering, medicine, teaching/formation), with a steelman distinguishing created finitude from corruption/futility.
  - Added three companion essays following the same `[E]` / `[I]` / `[S]` + steelman discipline (all wired into `site/build.py`): `docs/WhatCorruptionCostsARelationship_v1_0.md`, `docs/WhatCorruptionCostsAttention_v1_0.md`, and `docs/WhatCorruptionCostsJustice_v1_0.md`.
- **Zero-Dependency, Fail-Closed Static Site (`site/`):**
  - **`site/build.py`:** Compiles `WordsOfJesus` + `ClearView_v4_0.md` + companion docs into a deterministic, byte-identical static bundle under `site/dist/` with a SHA-256 provenance manifest (`dist/manifest.json`). Refuses unlabeled ClearView sections, broken §20 links, dropped §21 retractions, reference drift, unlinked misunderstandings, or invalid `audio-manifest.json` UUIDs/acts.
  - **`site/src/` (`index.html`, `styles.css`, `app.js`, `audio-manifest.json`):** Six cohesive surfaces with Warm Paper / Dark Slate themes, zero tracking, and zero external dependencies:
    1. **Heard vs. Page:** 12 misquoted sayings of Jesus + 10 popular teachings (§20) with one-click zoom-out to audience, Greek terms, and 3-layer audit.
    2. **One Thing:** Guided 5-minute entry from `WordsOfJesus/docs/one-thing.md` with live jump buttons into Emotional Arc and Audience filters.
    3. **The Voice (329):** Continuous Read / Listen mode (68ch serif sheet, dual-backend audio player with human-recording hook + browser speech preview) and Study Cards mode, backed by a slide-out **3-Layer Verify Drawer** (Modern English · KJV 1769 · Textus Receptus Greek · Context · Variant Notes).
    4. **ClearView v4.0:** Interactive `[E]` / `[I]` / `[S]` / `Steelman` honesty filter pills + inline clickable **Appendix B glossary popovers**.
    5. **Craft & Horizon:** *What Corruption Costs a Craft* alongside *Galactic Christianity* (badged `[S]`).
    6. **Retractions (§21):** All 9 v3.3 retractions + live SHA-256 input provenance table.
  - **Print & Studio Exporters (all wired into `build.py`):**
    - `site/export_book.py` → `dist/chapbook.html` (two-column editorial print chapbook of all 329 passages).
    - `site/export_clearview_booklet.py` → `dist/clearview-booklet.html` (standalone print-ready ClearView v4.0 booklet with `[E]`/`[I]`/`[S]` badges, steelmen, §20 table, §21 retractions, and Appendix B glossary).
    - `site/export_recording_kit.py` → `dist/recording-kit/` (`cue-sheet.html`, validated `audio-manifest.template.json` for all 329 UUIDs & 5 acts, and `README.txt`).
- **Tests & Docs:**
  - `site/tests/test_build.py` (10 fail-closed & byte-determinism tests).
  - `site/README.md` and `docs/Gemini/review.md`.

### Verification Commands
```bash
cd site
node --check src/app.js
python3 build.py
pytest -q tests/test_build.py
python3 -m http.server 8080 -d dist
```

### Suggested Merge Order
1. Merge **`WordsOfJesus`** first (so `data/enrichments.jsonl` is on `main`).
2. Merge **`GalacticChristianity`** second (note: decide whether to commit `site/dist/` or add `site/dist/` to `.gitignore` and generate it in CI/deploy — `build.py` regenerates it deterministically in ~0.1s).
