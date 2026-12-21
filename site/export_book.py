#!/usr/bin/env python3
"""Generate a print-ready minimalist chapbook edition of WordsOfJesus.

Zero external dependencies (Python 3 stdlib only). Reads the audited primary dataset
(`WordsOfJesus/data/passages.jsonl`) joined 1:1 with `data/enrichments.jsonl`, enforces
100% clean `spoken_text` coverage, and emits a self-contained, deterministic HTML book
ready for browser Print-to-PDF or booklet binding (`dist/chapbook.html`).

Layout:
  - Opening preface (derived from WordsOfJesus/docs/one-thing.md thesis)
  - Organized into the five emotional/canonical movements:
      I. Invitation · II. Urgency · III. Grief · IV. Tenderness · V. Ascended
  - Two-column editorial spread:
      Left margin: passage reference, 1-sentence context, key Greek terms, OT echo
      Right column: clean uninterrupted spoken_text in calm book serif typography
  - Closing colophon with deterministic SHA-256 provenance of source files.

Usage:
    python3 export_book.py [--woj-dir ../../WordsOfJesus] [--out dist/chapbook.html]
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import pathlib
import sys
from typing import Any

SITE_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SITE_DIR))
import build  # noqa: E402

ACTS: list[tuple[str, str, str]] = [
    ("invitation", "Act I — Invitation", "The open door, the Sermon, and the call to follow."),
    ("urgency", "Act II — Urgency", "Parables, confrontation, and the cost of the Kingdom."),
    ("grief", "Act III — Grief", "Jerusalem, the Last Supper, Gethsemane, and the cross."),
    ("tenderness", "Act IV — Tenderness", "After the resurrection: quiet authority, peace, and restoration."),
    ("ascended", "Act V — Ascended", "Acts and Revelation: the risen King addressing witnesses and outposts."),
]


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def render_chapbook_html(passages: list[dict[str, Any]], hashes: dict[str, str]) -> str:
    # Fail closed if any passage lacks clean spoken_text
    unclean = [p["reference"] for p in passages if not p.get("spoken_is_clean")]
    if unclean:
        raise build.BuildError(
            f"Chapbook export refused: {len(unclean)} passage(s) lack curated spoken_text (e.g. {unclean[:5]})"
        )

    by_act: dict[str, list[dict[str, Any]]] = {key: [] for key, _, _ in ACTS}
    for p in passages:
        phase = p.get("arc_phase")
        if phase not in by_act:
            raise build.BuildError(f"Passage {p['reference']} has invalid arc_phase {phase!r}")
        by_act[phase].append(p)

    toc_items = []
    act_sections = []

    for key, title, subtitle in ACTS:
        rows = by_act[key]
        toc_items.append(
            f'<li><a href="#act-{key}"><strong>{esc(title)}</strong></a> '
            f'<span class="toc-meta">({len(rows)} passages) &mdash; {esc(subtitle)}</span></li>'
        )

        entries_html = []
        for p in rows:
            terms_html = ""
            if p.get("key_terms"):
                chips = [
                    f'<div class="margin-note"><strong>{esc(t["greek"])}</strong> '
                    f'<em>({esc(t["transliteration"])})</em>: {esc(t["gloss"])}</div>'
                    for t in p["key_terms"]
                ]
                terms_html = "".join(chips)

            echo_html = ""
            if p.get("ot_echo"):
                echo_html = (
                    f'<div class="margin-echo"><strong>OT Echo ({esc(p["ot_echo"]["reference"])}):</strong> '
                    f'{esc(p["ot_echo"]["note"])}</div>'
                )

            entries_html.append(
                f"""
                <article class="spread">
                  <aside class="margin">
                    <div class="ref" id="passage-{esc(p["id"])}">{esc(p["reference"])}</div>
                    <a class="verify-link" href="https://clearview.clearforge.dev/#voice/{esc(p["id"])}">Read in context &amp; compare sources</a>
                    <p class="ctx"><strong>Reading note:</strong> {esc(p["context"])}</p>
                    {terms_html}
                    {echo_html}
                  </aside>
                  <div class="speech">
                    <p>{esc(p["spoken_text"])}</p>
                  </div>
                </article>
                """
            )

        act_sections.append(
            f"""
            <section id="act-{key}" class="act">
              <header class="act-header">
                <div class="act-kicker">{len(rows)} passages</div>
                <h2>{esc(title)}</h2>
                <p class="act-sub">{esc(subtitle)}</p>
              </header>
              {"".join(entries_html)}
            </section>
            """
        )

    provenance_rows = "".join(
        f'<tr><td><code>{esc(k)}</code></td><td><code>{esc(v)}</code></td></tr>'
        for k, v in sorted(hashes.items())
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Words of Jesus — Uninterrupted Chapbook Edition</title>
  <style>
    @page {{
      size: letter;
      margin: 0.75in 0.7in;
    }}
    * {{ box-sizing: border-box; }}
    html, body {{
      margin: 0;
      padding: 0;
      background: #faf8f4;
      color: #191816;
      font-family: Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif;
      line-height: 1.65;
    }}
    .page-wrap {{
      max-width: 960px;
      margin: 0 auto;
      padding: 2.5rem 2rem 4rem;
    }}
    .print-toolbar {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: .75rem;
      padding: 0.75rem 1rem;
      margin-bottom: 2rem;
      background: #f0ebe1;
      border: 1px solid #d9d1c3;
      border-radius: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.85rem;
    }}
    .toolbar-links {{ display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }}
    a {{ color: #8c4a27; text-underline-offset: .18em; }}
    a:focus-visible, button:focus-visible {{ outline: 3px solid #8c4a27; outline-offset: 3px; }}
    .toolbar-links a, .print-btn {{ display: inline-flex; align-items: center; min-height: 44px; }}
    .verify-link {{ display: inline-block; margin-bottom: .4rem; }}
    .colophon td {{ overflow-wrap: anywhere; }}
    .edition-note {{ max-width: 65ch; font-size: .92rem; color: #59554d; }}
    .print-btn {{
      background: #8c4a27;
      color: #fff;
      border: none;
      padding: 0.45rem 0.9rem;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.85rem;
    }}
    .cover {{
      padding: 4rem 0 3rem;
      border-bottom: 2px solid #191816;
      margin-bottom: 2.5rem;
      page-break-after: always;
    }}
    .cover-kicker {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      font-size: 0.75rem;
      color: #8c4a27;
      font-weight: 700;
      margin-bottom: 1rem;
    }}
    .cover h1 {{
      font-size: 2.8rem;
      line-height: 1.12;
      margin: 0 0 1rem;
      letter-spacing: -0.02em;
    }}
    .cover-lead {{
      font-size: 1.15rem;
      color: #4f4b43;
      max-width: 58ch;
      margin: 0 0 2rem;
    }}
    .toc {{
      list-style: none;
      padding: 0;
      margin: 1.5rem 0 0;
    }}
    .toc li {{
      margin: 0.55rem 0;
      font-size: 0.96rem;
    }}
    .toc a {{
      color: #191816;
      text-decoration: none;
      border-bottom: 1px solid #c9bfb0;
    }}
    .toc-meta {{
      color: #635e54;
      font-size: 0.88rem;
    }}
    .act {{
      margin-top: 3rem;
      page-break-before: always;
    }}
    .act-header {{
      border-bottom: 1px solid #cfc7b8;
      padding-bottom: 0.9rem;
      margin-bottom: 1.75rem;
    }}
    .act-kicker {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-size: 0.72rem;
      color: #8c4a27;
      font-weight: 700;
    }}
    .act-header h2 {{
      font-size: 1.85rem;
      margin: 0.25rem 0 0.3rem;
    }}
    .act-sub {{
      margin: 0;
      color: #59554d;
      font-style: italic;
    }}
    .spread {{
      display: grid;
      grid-template-columns: 230px minmax(0, 1fr);
      gap: 2rem;
      padding: 1rem 0 1.25rem;
      border-bottom: 1px solid #ece6da;
      break-inside: avoid;
    }}
    .margin {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.78rem;
      line-height: 1.5;
      color: #59554d;
    }}
    .ref {{
      font-weight: 700;
      color: #8c4a27;
      font-size: 0.82rem;
      margin-bottom: 0.25rem;
    }}
    .ctx {{
      margin: 0 0 0.5rem;
      font-style: italic;
    }}
    .margin-note, .margin-echo {{
      margin-top: 0.45rem;
      padding-left: 0.55rem;
      border-left: 2px solid #d4c9b8;
      font-size: 0.75rem;
    }}
    .speech p {{
      margin: 0;
      font-size: 1.08rem;
      line-height: 1.78;
    }}
    .colophon {{
      margin-top: 3.5rem;
      padding-top: 1.5rem;
      border-top: 1px solid #cfc7b8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.8rem;
      color: #59554d;
      page-break-before: always;
    }}
    .colophon table {{
      width: 100%;
      border-collapse: collapse;
      margin-top: 0.75rem;
    }}
    .colophon th, .colophon td {{
      border: 1px solid #d9d1c3;
      padding: 0.35rem 0.55rem;
      text-align: left;
    }}
    @media (max-width: 720px) {{
      .page-wrap {{ padding: 1rem 1rem 2rem; }}
      .cover {{ padding: 2rem 0 1.75rem; }}
      .cover h1 {{ font-size: clamp(2rem, 8vw, 2.8rem); }}
      .spread {{ grid-template-columns: 1fr; gap: 0.65rem; }}
      .print-toolbar {{ align-items: stretch; }}
      .verify-link {{ display: inline-flex; align-items: center; min-height: 44px; }}
      .colophon table {{ table-layout: fixed; }}
    }}
    @media print {{
      html, body {{ background: #fff; color: #000; }}
      .page-wrap {{ max-width: 100%; padding: 0; }}
      .print-toolbar, .verify-link, .screen-only {{ display: none !important; }}
      .spread {{ grid-template-columns: 1.85in minmax(0, 1fr); gap: 0.35in; }}
    }}
  </style>
</head>
<body>
  <div class="page-wrap">
    <div class="print-toolbar">
      <span><strong>Words of Jesus &mdash; Chapbook Edition</strong> (329 passages &middot; 5 movements)</span>
      <div class="toolbar-links">
        <a href="https://clearview.clearforge.dev/">Open ClearView study edition</a>
        <button class="print-btn" data-print>Print / Save as PDF</button>
      </div>
    </div>

    <section class="cover">
      <div class="cover-kicker">Words of Jesus &middot; Primary-Source Chapbook</div>
      <h1>The Words of Jesus</h1>
      <p class="cover-lead">
        329 curated passages of Jesus' words in a modern English rendering based on the Textus Receptus Greek.
        Read slowly, attend to the words, and return to their full scriptural context.
      </p>
      <p class="edition-note">
        <strong>How to read:</strong> The main text presents selected speech; the margin (above the passage on narrow screens)
        contains editorial context, Greek notes and proposed Old Testament echoes. The five movements are a reading aid,
        not a historical chronology. Parallel accounts overlap, some passages are condensed, and this edition is not an exhaustive
        transcript or a replacement for reading the Gospels. Ellipses mark omissions; bracketed glosses are editorial,
        not words attributed to Jesus.
      </p>
      <p class="edition-note">
        Some renderings and manuscript readings are disputed. For example, the Lord's Prayer doxology (Matthew 6:13)
        and the longer ending of Mark occur in the Textus Receptus but are absent from some early manuscripts.
        Use the study edition to compare the Greek, KJV and modern rendering and review the notes.
      </p>
      <p class="screen-only"><a href="https://clearview.clearforge.dev/#paths/king-and-kingdom">Explore The King and His Kingdom reading path</a></p>
      <ul class="toc">
        {"".join(toc_items)}
      </ul>
    </section>

    {"".join(act_sections)}

    <footer class="colophon">
      <h3>Colophon &amp; Provenance</h3>
      <p>
        Generated deterministically from <code>WordsOfJesus/data/passages.jsonl</code> and
        <code>WordsOfJesus/data/enrichments.jsonl</code>. The selection, translation and explanatory notes are human editorial
        work, subject to correction. They are not themselves scripture.
        <a href="https://clearview.clearforge.dev/#retractions">See the public Retractions &amp; Corrections register.</a>
      </p>
      <table>
        <thead><tr><th>Source File</th><th>SHA-256</th></tr></thead>
        <tbody>{provenance_rows}</tbody>
      </table>
    </footer>
  </div>
<script src="print.js" defer></script>
</body>
</html>
"""


def export_chapbook(woj_dir: pathlib.Path, out_path: pathlib.Path) -> dict[str, Any]:
    passages, _, hashes = build.load_and_verify_woj(woj_dir)
    doc = render_chapbook_html(passages, hashes)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    raw = doc.encode("utf-8")
    out_path.write_bytes(raw)
    return {
        "ok": True,
        "out": str(out_path),
        "passages": len(passages),
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export print-ready WordsOfJesus chapbook HTML")
    parser.add_argument("--woj-dir", type=pathlib.Path, default=SITE_DIR.parent.parent / "WordsOfJesus")
    parser.add_argument("--out", type=pathlib.Path, default=SITE_DIR / "dist" / "chapbook.html")
    args = parser.parse_args()
    try:
        res = export_chapbook(args.woj_dir.resolve(), args.out.resolve())
    except build.BuildError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
