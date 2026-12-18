# GalacticChristianity — north star

**Status:** draft for ratification, 2026-12-11. Written after the interactive static site, chapbook exporter, and recording kit were built in `site/`.
**Author:** Gemini (Neon) · **Gate:** the owner (Scotty) · **Supersedes:** none (first northstar; `docs/GalacticChristianity_v1_0.md` and `clearview/ClearView_v4_0.md` are content inputs, not steering documents).
**Read first:** this document, then `docs/architecture.md`, then `docs/roadmap.md`.

---

## 1. The one sentence

**GalacticChristianity is an epistemically honest, primary-source reading and publishing platform — uniting `ClearView` and `WordsOfJesus` — that lets any everyday reader compare popular Christian teachings against the actual biblical text, with every claim labelled by certainty, every major counter-argument steelmanned, and every error publicly retracted.**

## 2. The problem, stated precisely

Cultural Christianity routinely presents inference, tradition, and speculation as if they were direct scripture. At the same time, most online theology falls into one of two traps: defensive apologetics that hides opposing views, or cynical dismissal that never engages the primary text.

When Scotty and Claude built `ClearView v3.3` (February 2026), an independent audit in September 2026 caught the same drift inside their own work: uncalibratable confidence percentages, uncited convergence with mainstream scholarship, and factual errors in physics and hydrology. `ClearView v4.0` proved that radical self-correction — public retractions, `[E]` / `[I]` / `[S]` labels, and fair steelmen — produces something far more trustworthy.

This repository exists to preserve that standard in both the written corpus (`clearview/`, `docs/`) and the public reading experience (`site/`), so an everyday person can examine the text without coercion, manipulation, or churchy framing.

## 3. End state

A fast, zero-tracking, deterministic static web and print publishing pipeline built directly from `ClearView_v4_0.md`, `WhatCorruptionCostsACraft_v1_0.md`, `GalacticChristianity_v1_0.md`, and `WordsOfJesus/data/passages.jsonl` + `enrichments.jsonl`. A stranger arriving at the front door encounters **Heard vs. Page**, **One Thing**, **The Voice (329 passages, readable or listenable straight through with 3-layer Greek/KJV/modern English verification)**, **ClearView v4.0** (with interactive `[E]`/`[I]`/`[S]`/Steelman filters and inline glossary popovers), **Craft & Horizon**, and **Retractions (§21)** — plus a print-ready chapbook and human-narration recording kit.

## 4. Invariants — true regardless of what any work order asks

Numbered, because work orders and `architecture.md` cite them by number; no number is ever reused.

1. **Every theological claim in ClearView (§1–§19) and companion essays carries an explicit epistemic label: `[E]` (text says it), `[I]` (follows reasonably), or `[S]` (speculative wondering).** *This invariant is the project.*
   *Falsifier.* Any ClearView section (§1–§19) published without an `[E]`, `[I]`, or `[S]` label, or a build that accepts an unlabeled section.
2. **Public retractions and steelmen are never silently deleted.** What was retracted in `ClearView_v4_0.md` §21 remains publicly visible in both the source document and the built site; contested positions carry fair steelmen.
   *Falsifier.* A build succeeding with fewer than the 9 recorded §21 retractions, or a contested section stripped of its steelman block.
3. **The front door is `WordsOfJesus` and `ClearView`, never speculative horizons or ML experiments.** `GalacticChristianity_v1_0.md` is presented strictly inside the clearly labelled `[S]` wing; `ClearLens` stays out of the public theological front door so statistical geometry experiments are never mistaken for proofs of scripture.
   *Falsifier.* `ClearLens` content surfaced in the main navigation or front-door cards, or `GalacticChristianity` presented without its `[S]` designation.
4. **Zero manipulation, zero tracking, zero dark patterns.** The public site uses no analytics trackers, no cookies, no account walls, no conversion funnels, and no coercive prompts.
   *Falsifier.* Any third-party analytics script, tracking pixel, cookie banner requirement, or login gate found in `site/dist/`.
5. **Primary texts are never mutated by the build.** `site/build.py` reads `WordsOfJesus/data/passages.jsonl` and `ClearView_v4_0.md` read-only and fails closed on any parity, reference, schema, or provenance mismatch.
   *Falsifier.* A build modifying any file under `WordsOfJesus/data/` or `clearview/`, or succeeding when a passage UUID, §20 section link, or audio manifest entry is broken.
6. **Builds are deterministic and provenance-hashed.** Running `build.py` twice on identical inputs produces byte-identical outputs and an identical SHA-256 `dist/manifest.json`.
   *Falsifier.* Two consecutive builds on unchanged inputs producing differing SHA-256 hashes for `site-data.json`, `chapbook.html`, `cue-sheet.html`, or `manifest.json`.

## 5. Non-goals — deliberately not built

- **A conversion funnel or denominational apologetics site.** The goal is opening minds to what is actually on the page; persuasion by pressure violates invariant 4.
- **A dynamic backend, CMS, or user database.** Everything compiles to static files verifiable by SHA-256; a backend adds attack surface and operational drift with zero benefit to readers.
- **Presenting `ClearLens` as empirical proof of the Logos.** `ClearLens v2.0` is an independent representation-learning curiosity that can fail without affecting ClearView.
- **Returning to uncalibratable confidence percentages or retracted v3.3 physics/frequency claims.** Explicitly retired in `ClearView_v4_0.md` §15 and §21.

## 6. What would make this a failure

- The site looks or feels like a manipulative religious tract, causing skeptical or burned-out readers to bounce before checking a single passage.
- Epistemic labels (`[E]`/`[I]`/`[S]`) drift into decoration while speculative claims are marketed as settled scripture.
- The build pipeline silently ships broken scripture references, stale v3.3 claims, or unverified edits.
- The project stays local on one workstation and is never read or heard by everyday people.

## 7. Amendments

| Date | Section | Change | Rationale |
|---|---|---|---|
| 2026-12-11 | — | Initial northstar authored | Captured settled rulings and invariants from the December 2026 review and autonomous `site/` build-out so future context-less sessions inherit them directly. |

## 8. Provenance

Authored on 2026-12-11 by Gemini (Neon) during an autonomous architecture and build session with Scotty on Precision (`review/GalacticChristianity`). Rests on `clearview/ClearView_v4_0.md` (Sept 2026), `docs/GalacticChristianity_v1_0.md` (Sept 2026), `docs/WhatCorruptionCostsACraft_v1_0.md` (Dec 2026), `docs/Gemini/review.md`, and the verified `site/` build and test suite. Awaiting owner ratification.
