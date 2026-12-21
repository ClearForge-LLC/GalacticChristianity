#!/usr/bin/env python3
"""Generate a studio recording cue sheet and audio-manifest template for human narration.

Zero external dependencies (Python 3 stdlib only). Reads the audited primary dataset
(`WordsOfJesus/data/passages.jsonl`) joined 1:1 with `data/enrichments.jsonl`, enforces
100% curated `spoken_text` coverage, and emits:

  1. cue-sheet.html               — Large-print, mic-stand-ready studio script by emotional act
  2. audio-manifest.template.json — Valid schema-v1 manifest pre-filled with deterministic slugs
  3. README.txt                   — Plain recording & integration instructions

Usage:
    python3 export_recording_kit.py [--woj-dir ../../WordsOfJesus] [--out dist/recording-kit]
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import math
import pathlib
import re
import sys
from typing import Any

SITE_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SITE_DIR))
import build  # noqa: E402

WORDS_PER_MINUTE = 145

ACTS: list[tuple[str, str, str]] = [
    ("invitation", "Act I — Invitation", "Calm, warm, open. Early Galilee — inviting people in, never rushed."),
    ("urgency", "Act II — Urgency", "Direct, pressing, clear-eyed. Middle ministry — stakes rising."),
    ("grief", "Act III — Grief", "Measured, heavy, unhurried. Jerusalem, the Last Supper, Gethsemane, and the Cross."),
    ("tenderness", "Act IV — Tenderness", "Quiet, steady, gentle authority. Post-resurrection restoration."),
    ("ascended", "Act V — Ascended", "Clear, grounded, authoritative. Acts and Revelation."),
]

AUDIENCE_LABELS = {
    "crowds": "Crowds",
    "disciples": "Disciples",
    "religious_leaders": "Religious Leaders",
    "individuals": "Individuals",
    "churches": "Churches",
    "father": "To the Father",
    "demons_or_nature": "Demons & Nature",
}


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def slugify_ref(seq: int, reference: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", reference.lower()).strip("-")
    return f"{seq:03d}-{slug}"


def estimate_seconds(text: str) -> int:
    words = len(re.findall(r"\S+", text))
    return max(2, math.ceil((words / WORDS_PER_MINUTE) * 60))


def fmt_duration(total_s: int) -> str:
    mins, secs = divmod(total_s, 60)
    hrs, mins = divmod(mins, 60)
    if hrs:
        return f"{hrs}h {mins:02d}m {secs:02d}s"
    return f"{mins}m {secs:02d}s"


def build_recording_kit_payloads(
    passages: list[dict[str, Any]], hashes: dict[str, str]
) -> tuple[str, dict[str, Any], str]:
    unclean = [p["reference"] for p in passages if not p.get("spoken_is_clean")]
    if unclean:
        raise build.BuildError(
            f"Recording kit refused: {len(unclean)} passage(s) lack curated spoken_text (e.g. {unclean[:5]})"
        )

    by_act: dict[str, list[dict[str, Any]]] = {key: [] for key, _, _ in ACTS}
    for p in passages:
        phase = p.get("arc_phase")
        if phase not in by_act:
            raise build.BuildError(f"Passage {p['reference']} has invalid arc_phase {phase!r}")
        by_act[phase].append(p)

    template_acts: dict[str, dict[str, Any]] = {}
    template_passages: dict[str, dict[str, Any]] = {}
    act_sections: list[str] = []
    toc_rows: list[str] = []
    grand_total_s = 0
    grand_total_words = 0

    for key, title, tone in ACTS:
        rows = by_act[key]
        act_s = 0
        act_words = 0
        cards_html: list[str] = []

        for p in rows:
            spoken = p["spoken_text"]
            words = len(re.findall(r"\S+", spoken))
            est_s = estimate_seconds(spoken)
            act_s += est_s
            act_words += words
            fname = f"audio/{slugify_ref(p['sequence'], p['reference'])}.mp3"

            template_passages[p["id"]] = {
                "url": fname,
                "reference": p["reference"],
                "act": key,
                "sequence": p["sequence"],
                "words": words,
                "est_duration_s": est_s,
                "narrator": "",
            }

            auds = " · ".join(AUDIENCE_LABELS.get(a, a) for a in p.get("audiences", []))
            cards_html.append(
                f"""
                <article class="cue">
                  <div class="cue-head">
                    <span class="cue-ref">#{p['sequence']:03d} &middot; {esc(p['reference'])}</span>
                    <span class="cue-file"><code>{esc(fname)}</code> &middot; ~{est_s}s ({words}w)</span>
                  </div>
                  <div class="cue-dir">
                    <strong>Room:</strong> {esc(auds)} &mdash; <em>{esc(p['context'])}</em>
                  </div>
                  <p class="cue-text">{esc(spoken)}</p>
                </article>
                """
            )

        grand_total_s += act_s
        grand_total_words += act_words
        template_acts[key] = {
            "url": f"audio/act-{key}.mp3",
            "passages": len(rows),
            "words": act_words,
            "est_duration_s": act_s,
            "narrator": "",
        }
        toc_rows.append(
            f'<tr><td><a href="#act-{key}"><strong>{esc(title)}</strong></a></td>'
            f'<td>{len(rows)}</td><td>{act_words:,}</td><td>~{fmt_duration(act_s)}</td></tr>'
        )
        act_sections.append(
            f"""
            <section id="act-{key}" class="act-block">
              <header class="act-head">
                <div class="act-kicker">{len(rows)} passages &middot; {act_words:,} words &middot; ~{fmt_duration(act_s)}</div>
                <h2>{esc(title)}</h2>
                <p class="act-tone"><strong>Delivery note:</strong> {esc(tone)}</p>
              </header>
              {"".join(cards_html)}
            </section>
            """
        )

    template = {
        "schema_version": 1,
        "notes": (
            "Generated studio template for human narration. Copy completed entries into "
            "site/src/audio-manifest.json and place the matching MP3/OGG files under site/dist/audio/ "
            "(or a CDN URL). Only include passages/acts that have actually been recorded."
        ),
        "acts": template_acts,
        "passages": template_passages,
    }

    cue_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Words of Jesus — Human Narration Studio Cue Sheet</title>
  <style>
    @page {{ size: letter; margin: 0.65in; }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: #faf8f4;
      color: #191816;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.55;
    }}
    .wrap {{ max-width: 880px; margin: 0 auto; padding: 2rem 1.5rem 4rem; }}
    .bar {{
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;
      padding: 0.75rem 1rem; background: #f0ebe1; border: 1px solid #d9d1c3; border-radius: 8px;
      margin-bottom: 1.75rem; font-size: 0.85rem;
    }}
    .btn {{
      background: #8c4a27; color: #fff; border: none; padding: 0.45rem 0.9rem;
      border-radius: 6px; cursor: pointer; font-size: 0.85rem; text-decoration: none;
    }}
    h1 {{ font-family: Georgia, serif; font-size: 2.1rem; margin: 0 0 0.5rem; }}
    .lead {{ color: #524d45; max-width: 66ch; margin: 0 0 1.25rem; }}
    table {{ width: 100%; border-collapse: collapse; margin: 1rem 0 2rem; font-size: 0.88rem; }}
    th, td {{ border: 1px solid #d9d1c3; padding: 0.5rem 0.7rem; text-align: left; }}
    th {{ background: #f0ebe1; }}
    .act-block {{ margin-top: 2.5rem; page-break-before: always; }}
    .act-head {{ border-bottom: 2px solid #191816; padding-bottom: 0.65rem; margin-bottom: 1.25rem; }}
    .act-kicker {{ text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; color: #8c4a27; font-weight: 700; }}
    .act-head h2 {{ font-family: Georgia, serif; margin: 0.2rem 0 0.35rem; font-size: 1.55rem; }}
    .act-tone {{ margin: 0; font-size: 0.9rem; color: #4a453d; }}
    .cue {{
      background: #fff; border: 1px solid #e2dacb; border-radius: 8px;
      padding: 1rem 1.2rem; margin-bottom: 0.9rem; break-inside: avoid;
    }}
    .cue-head {{
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem;
      font-size: 0.8rem; color: #6b6459; margin-bottom: 0.35rem;
    }}
    .cue-ref {{ font-weight: 700; color: #8c4a27; font-size: 0.88rem; }}
    .cue-dir {{ font-size: 0.82rem; color: #59544b; margin-bottom: 0.65rem; }}
    .cue-text {{
      font-family: Georgia, "Iowan Old Style", serif;
      font-size: 1.22rem; line-height: 1.8; margin: 0; color: #111;
    }}
    @media print {{
      body {{ background: #fff; }}
      .bar {{ display: none !important; }}
      .wrap {{ max-width: 100%; padding: 0; }}
      .cue {{ border-color: #ccc; }}
    }}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="bar">
      <span><strong>Studio Cue Sheet</strong> &middot; {len(passages)} passages &middot; {grand_total_words:,} words &middot; ~{fmt_duration(grand_total_s)} total at {WORDS_PER_MINUTE} wpm</span>
      <div>
        <a href="../index.html#voice" style="margin-right:0.85rem;color:#8c4a27">Back to The Voice</a>
        <a href="audio-manifest.template.json" style="margin-right:0.85rem;color:#8c4a27">Manifest Template (JSON)</a>
        <button class="btn" data-print>Print Script</button>
      </div>
    </div>

    <h1>Words of Jesus &mdash; Narration Cue Sheet</h1>
    <p class="lead">
      Read plainly, calmly, and conversationally &mdash; no stained-glass cadence, no artificial drama.
      Let the words and the shift from Galilee to Gethsemane carry their own weight.
      Pause briefly (1&ndash;1.5s) at <code>...</code> dialogue elisions.
    </p>

    <table>
      <thead><tr><th>Movement</th><th>Passages</th><th>Words</th><th>Est. Runtime</th></tr></thead>
      <tbody>
        {"".join(toc_rows)}
        <tr><th>Total</th><th>{len(passages)}</th><th>{grand_total_words:,}</th><th>~{fmt_duration(grand_total_s)}</th></tr>
      </tbody>
    </table>

    {"".join(act_sections)}
  </div>
<script src="../print.js" defer></script>
</body>
</html>
"""

    readme = (
        "Words of Jesus — Human Narration Recording Kit\n"
        "==============================================\n\n"
        f"Passages: {len(passages)} | Total words: {grand_total_words:,} | "
        f"Estimated runtime (@ {WORDS_PER_MINUTE} wpm): ~{fmt_duration(grand_total_s)}\n\n"
        "Recommended studio specs:\n"
        "  - Format: 48 kHz mono WAV for archival masters; 128 kbps MP3 or 96 kbps Opus/OGG for web.\n"
        "  - Loudness: -16 LUFS integrated, -1 dBTP true peak.\n"
        "  - Delivery: calm, unhurried, conversational human voice — no churchy cadence.\n\n"
        "How to wire recordings into the web app:\n"
        "  1. Open audio-manifest.template.json to find the exact UUID and filename for each passage.\n"
        "  2. Copy completed entries into site/src/audio-manifest.json.\n"
        "  3. Run `python3 build.py` — the build validates every UUID and act key fail-closed.\n"
        "  4. The Continuous Listening player automatically uses human recordings wherever present\n"
        "     and falls back to browser speech preview for unrecorded passages.\n\n"
        "Source SHA-256 hashes:\n"
        + "\n".join(f"  - {k}: {v}" for k, v in sorted(hashes.items()))
        + "\n"
    )
    return cue_html, template, readme


def export_recording_kit(woj_dir: pathlib.Path, out_dir: pathlib.Path) -> dict[str, Any]:
    passages, _, hashes = build.load_and_verify_woj(woj_dir)
    cue_html, template, readme = build_recording_kit_payloads(passages, hashes)
    out_dir.mkdir(parents=True, exist_ok=True)

    cue_bytes = cue_html.encode("utf-8")
    tpl_bytes = (json.dumps(template, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")
    readme_bytes = readme.encode("utf-8")

    (out_dir / "cue-sheet.html").write_bytes(cue_bytes)
    (out_dir / "audio-manifest.template.json").write_bytes(tpl_bytes)
    (out_dir / "README.txt").write_bytes(readme_bytes)

    return {
        "ok": True,
        "out": str(out_dir),
        "passages": len(passages),
        "cue_sheet_sha256": hashlib.sha256(cue_bytes).hexdigest(),
        "template_sha256": hashlib.sha256(tpl_bytes).hexdigest(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export human narration recording cue sheet and manifest template")
    parser.add_argument("--woj-dir", type=pathlib.Path, default=SITE_DIR.parent.parent / "WordsOfJesus")
    parser.add_argument("--out", type=pathlib.Path, default=SITE_DIR / "dist" / "recording-kit")
    args = parser.parse_args()
    try:
        res = export_recording_kit(args.woj_dir.resolve(), args.out.resolve())
    except build.BuildError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
