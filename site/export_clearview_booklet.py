#!/usr/bin/env python3
"""Generate a print-ready minimalist booklet edition of ClearView v4.0.

Zero external dependencies (Python 3 stdlib only). Compiles ClearView v4.0 (§1–§21,
Appendix B Glossary) plus cross-referenced WordsOfJesus passage citations into a
self-contained, deterministic HTML booklet (`dist/clearview-booklet.html`) ready for
browser Print-to-PDF.

Usage:
    python3 export_clearview_booklet.py [--gc-dir ..] [--woj-dir ../../WordsOfJesus] [--out dist/clearview-booklet.html]
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import pathlib
import re
import sys
from typing import Any

SITE_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(SITE_DIR))
import build  # noqa: E402


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def render_inline_md(md: str) -> str:
    s = esc(md)
    s = re.sub(r"\*\*\[(E|I|S)\]\*\*", r'<span class="badge badge-\1">\1</span>', s)
    s = re.sub(r"\[(E|I|S)\]", r'<span class="badge badge-\1">\1</span>', s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"\*(.+?)\*", r"<em>\1</em>", s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    return s


def render_block(block: dict[str, Any]) -> str:
    md = block["markdown"]
    kind = block["kind"]
    if kind == "quote":
        clean = re.sub(r"^>\s?", "", md, flags=re.M)
        return f'<blockquote class="blk blk-quote"><p>{render_inline_md(clean)}</p></blockquote>'
    if kind == "list":
        items = [re.sub(r"^[-*]\s+", "", l).strip() for l in md.splitlines() if l.strip()]
        li_html = "".join(f"<li>{render_inline_md(it)}</li>" for it in items)
        return f'<div class="blk blk-list"><ul>{li_html}</ul></div>'
    if kind == "table":
        lines = [l.strip() for l in md.splitlines() if l.strip().startswith("|")]
        if len(lines) >= 2:
            parse_row = lambda l: [c.strip() for c in l.strip("|").split("|")]
            head = parse_row(lines[0])
            rows = [parse_row(l) for l in lines[2:]]
            th = "".join(f"<th>{render_inline_md(c)}</th>" for c in head)
            tb = "".join(
                "<tr>" + "".join(f"<td>{render_inline_md(c)}</td>" for c in r) + "</tr>"
                for r in rows
            )
            return f'<div class="blk blk-table"><table><thead><tr>{th}</tr></thead><tbody>{tb}</tbody></table></div>'
    return f'<div class="blk blk-{esc(kind)}"><p>{render_inline_md(md)}</p></div>'


def render_clearview_booklet_html(
    clearview: dict[str, Any],
    source_provenance: str | dict[str, str],
    passages: list[dict[str, Any]] | None = None,
) -> str:
    sections = clearview["sections"]
    if len(sections) != 19:
        raise build.BuildError(f"ClearView booklet requires 19 sections, got {len(sections)}")
    if len(clearview["retractions"]) < 9:
        raise build.BuildError("ClearView booklet refused: §21 retractions incomplete")

    hashes: dict[str, str] = (
        {"GalacticChristianity/clearview/ClearView_v4_0.md": source_provenance}
        if isinstance(source_provenance, str)
        else dict(source_provenance)
    )

    by_sec_refs: dict[int, list[str]] = {s["number"]: [] for s in sections}
    for p in passages or []:
        for num in p.get("clearview_sections") or []:
            if num in by_sec_refs:
                by_sec_refs[num].append(p["reference"])

    toc_items: list[str] = []
    body_parts: list[str] = []
    last_part = ""

    for sec in sections:
        num = sec["number"]
        part = sec["part"]
        badges = " ".join(f'<span class="badge badge-{l}">{l}</span>' for l in sec["labels"])
        if sec.get("contested"):
            badges += ' <span class="badge">contested</span>'

        if part != last_part:
            last_part = part
            toc_items.append(f'<li class="toc-part">{esc(part)}</li>')
            body_parts.append(f'<div class="part-banner">{esc(part)}</div>')

        toc_items.append(
            f'<li><a href="#sec-{num}"><strong>&sect;{num}. {esc(sec["title"])}</strong></a> '
            f'<span class="toc-badges">{badges}</span></li>'
        )

        blocks_html = "".join(render_block(b) for b in sec["blocks"])
        refs = by_sec_refs.get(num, [])
        refs_html = (
            f'<div class="linked-refs"><strong>Linked Words of Jesus passages:</strong> {esc(" · ".join(refs))}</div>'
            if refs
            else ""
        )

        body_parts.append(
            f"""
            <article id="sec-{num}" class="cv-sec">
              <header class="sec-head">
                <div class="sec-badges">{badges}</div>
                <h2>&sect;{num}. {esc(sec["title"])}</h2>
              </header>
              {blocks_html}
              {refs_html}
            </article>
            """
        )

    summary_rows = "".join(
        f'<tr><td>{esc(r["heard"])}</td><td>{render_inline_md(r["page"])}</td><td>&sect;{r["section"]}</td></tr>'
        for r in clearview["summary_table"]
    )

    retraction_items = "".join(
        f'<li><strong>Retraction #{r["number"]}:</strong> {render_inline_md(r["markdown"])}</li>'
        for r in clearview["retractions"]
    )

    glossary_rows = "".join(
        f'<tr><td><strong>{esc(g["term"])}</strong></td><td>{esc(g["definition"])}</td></tr>'
        for g in clearview.get("glossary", [])
    )

    provenance_rows = "".join(
        f'<tr><td><code>{esc(k)}</code></td><td><code>{esc(v[:16])}&hellip;</code></td></tr>'
        for k, v in sorted(hashes.items())
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ClearView v4.0 — Print Booklet Edition</title>
  <style>
    @page {{ size: letter; margin: 0.72in 0.7in; }}
    * {{ box-sizing: border-box; }}
    html, body {{
      margin: 0; padding: 0;
      background: #faf8f4; color: #191816;
      font-family: Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif;
      line-height: 1.65;
    }}
    .wrap {{ max-width: 840px; margin: 0 auto; padding: 2.25rem 1.75rem 4rem; }}
    .toolbar {{
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem;
      padding: 0.75rem 1rem; margin-bottom: 2rem;
      background: #f0ebe1; border: 1px solid #d9d1c3; border-radius: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 0.85rem;
    }}
    .btn {{
      background: #8c4a27; color: #fff; border: none; padding: 0.45rem 0.9rem;
      border-radius: 6px; cursor: pointer; font-size: 0.85rem;
    }}
    .cover {{
      padding: 3rem 0 2.25rem; border-bottom: 2px solid #191816;
      margin-bottom: 2rem; page-break-after: always;
    }}
    .kicker {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      text-transform: uppercase; letter-spacing: 0.12em; font-size: 0.74rem;
      color: #8c4a27; font-weight: 700; margin-bottom: 0.85rem;
    }}
    .cover h1 {{ font-size: 2.55rem; line-height: 1.12; margin: 0 0 0.75rem; letter-spacing: -0.02em; }}
    .cover-lead {{ font-size: 1.1rem; color: #4f4b43; max-width: 60ch; margin: 0 0 1.5rem; }}
    .legend {{
      display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 0.6rem;
      margin: 1.25rem 0 1.75rem;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 0.82rem;
    }}
    .legend-card {{ background: #fff; border: 1px solid #dfd8ca; border-radius: 6px; padding: 0.65rem 0.75rem; }}
    .badge {{
      display: inline-block; padding: 0.1rem 0.42rem; border-radius: 4px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.7rem; font-weight: 700; border: 1px solid #d0c8ba; background: #f2eee6; color: #59554d;
    }}
    .badge-E {{ background: #e7efe8; color: #244b2c; border-color: #bdd2c0; }}
    .badge-I {{ background: #f6eedb; color: #6e4e11; border-color: #e1cda0; }}
    .badge-S {{ background: #eae9f5; color: #383369; border-color: #c5c2e2; }}
    .toc {{ list-style: none; padding: 0; margin: 1.25rem 0 0; font-size: 0.92rem; }}
    .toc li {{ margin: 0.35rem 0; }}
    .toc a {{ color: #191816; text-decoration: none; border-bottom: 1px solid #cfc7b8; }}
    .toc-part {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;
      color: #8c4a27; margin-top: 0.9rem !important;
    }}
    .part-banner {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em;
      color: #8c4a27; border-bottom: 2px solid #191816; padding-bottom: 0.35rem;
      margin: 2.75rem 0 1.25rem; page-break-before: always;
    }}
    .cv-sec {{ margin-bottom: 2.25rem; padding-bottom: 1.5rem; border-bottom: 1px solid #e4ddd0; }}
    .sec-head h2 {{ font-size: 1.55rem; line-height: 1.25; margin: 0.3rem 0 0.85rem; }}
    .blk {{ margin: 0.8rem 0; }}
    .blk p {{ margin: 0; }}
    .blk-quote {{
      margin: 0.9rem 0; padding: 0.4rem 1rem; border-left: 3px solid #bdb4a4;
      color: #4f4b43; font-style: italic;
    }}
    .blk-steelman {{
      background: #f8ece8; border-left: 3px solid #6b2b1a; padding: 0.8rem 1rem;
      border-radius: 0 6px 6px 0; break-inside: avoid;
    }}
    .blk-verdict {{
      background: #f2eee6; border-left: 3px solid #191816; padding: 0.7rem 0.95rem;
      border-radius: 0 6px 6px 0; break-inside: avoid;
    }}
    .blk-correction {{
      background: #f2eee6; border: 1px solid #c8bfb0; padding: 0.75rem 0.95rem;
      border-radius: 6px; break-inside: avoid;
    }}
    .linked-refs {{
      margin-top: 1rem; padding-top: 0.6rem; border-top: 1px dashed #d8d0c2;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 0.78rem; color: #59554d;
    }}
    table {{ width: 100%; border-collapse: collapse; font-size: 0.86rem; margin: 0.85rem 0; }}
    th, td {{ border: 1px solid #d9d1c3; padding: 0.45rem 0.65rem; text-align: left; vertical-align: top; }}
    th {{ background: #f0ebe1; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 0.78rem; }}
    .appendix {{ page-break-before: always; margin-top: 2.5rem; }}
    .appendix h2 {{ font-size: 1.5rem; border-bottom: 1px solid #cfc7b8; padding-bottom: 0.4rem; }}
    .retractions li {{ margin: 0.55rem 0; }}
    @media print {{
      html, body {{ background: #fff; color: #000; }}
      .wrap {{ max-width: 100%; padding: 0; }}
      .toolbar {{ display: none !important; }}
    }}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="toolbar">
      <span><strong>ClearView v4.0 &mdash; Print Booklet</strong> (19 sections &middot; 9 retractions &middot; Appendix B glossary)</span>
      <div>
        <a href="index.html#clearview" style="margin-right:0.9rem;color:#8c4a27">Back to ClearView</a>
        <a href="chapbook.html" style="margin-right:0.9rem;color:#8c4a27">Words of Jesus Chapbook</a>
        <button class="btn" data-print>Print / Save as PDF</button>
      </div>
    </div>

    <section class="cover">
      <div class="kicker">ClearView v4.0 &middot; Marked by Certainty</div>
      <h1>ClearView</h1>
      <p class="cover-lead">
        An honest account of things Christians are often taught wrong, or never taught at all &mdash;
        sourced, steelmanned, labelled by epistemic weight, and paired with public retractions.
      </p>
      <div class="legend">
        <div class="legend-card"><span class="badge badge-E">E</span> <strong>Exegetical</strong><br/>The text says this, in context and in its original language.</div>
        <div class="legend-card"><span class="badge badge-I">I</span> <strong>Inferential</strong><br/>Follows reasonably from [E]; a serious reader can still dispute it.</div>
        <div class="legend-card"><span class="badge badge-S">S</span> <strong>Speculative</strong><br/>Permitted by the text, not stated in it. Offered as wondering.</div>
      </div>
      <ul class="toc">{"".join(toc_items)}</ul>
    </section>

    <section class="appendix" style="page-break-before:auto">
      <h2>20. What the popular picture gets wrong, in one place</h2>
      <table>
        <thead><tr><th>Popular Teaching</th><th>What the Text Says</th><th>Sec.</th></tr></thead>
        <tbody>{summary_rows}</tbody>
      </table>
    </section>

    {"".join(body_parts)}

    <section class="appendix">
      <h2>Appendix B &mdash; Glossary</h2>
      <table>
        <thead><tr><th>Term</th><th>Definition</th></tr></thead>
        <tbody>{glossary_rows}</tbody>
      </table>
    </section>

    <section class="appendix">
      <h2>21. Retracted from v3.3</h2>
      <p style="font-size:0.92rem;color:#59554d">
        A framework that claims truth is structural cannot exempt itself. Nine claims from v3.3 failed scrutiny and stay published here openly.
      </p>
      <ol class="retractions">{retraction_items}</ol>

      <h3 style="margin-top:2rem;font-family:-apple-system,sans-serif;font-size:0.9rem">Colophon &amp; Provenance</h3>
      <table>
        <thead><tr><th>Source File</th><th>SHA-256 (prefix)</th></tr></thead>
        <tbody>{provenance_rows}</tbody>
      </table>
    </section>
  </div>
<script src="print.js" defer></script>
</body>
</html>
"""


def export_clearview_booklet(gc_dir: pathlib.Path, woj_dir: pathlib.Path, out_path: pathlib.Path) -> dict[str, Any]:
    passages, _, woj_hashes = build.load_and_verify_woj(woj_dir)
    cv_path = gc_dir / "clearview" / "ClearView_v4_0.md"
    clearview = build.parse_clearview(cv_path)
    hashes = {**woj_hashes, "GalacticChristianity/clearview/ClearView_v4_0.md": build.sha256_file(cv_path)}
    doc = render_clearview_booklet_html(clearview, hashes, passages)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    raw = doc.encode("utf-8")
    out_path.write_bytes(raw)
    return {
        "ok": True,
        "out": str(out_path),
        "sections": len(clearview["sections"]),
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Export print-ready ClearView v4.0 booklet HTML")
    parser.add_argument("--gc-dir", type=pathlib.Path, default=SITE_DIR.parent)
    parser.add_argument("--woj-dir", type=pathlib.Path, default=SITE_DIR.parent.parent / "WordsOfJesus")
    parser.add_argument("--out", type=pathlib.Path, default=SITE_DIR / "dist" / "clearview-booklet.html")
    args = parser.parse_args()
    try:
        res = export_clearview_booklet(args.gc_dir.resolve(), args.woj_dir.resolve(), args.out.resolve())
    except build.BuildError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
