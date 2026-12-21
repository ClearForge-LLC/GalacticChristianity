#!/usr/bin/env python3
"""Fail-closed static site generator and validator for WordsOfJesus + ClearView + GalacticChristianity.

Zero external dependencies (Python 3 stdlib only). Produces a deterministic, byte-identical
static bundle under dist/ with a SHA-256 manifest of every input and output file.

Usage:
    python3 build.py [--out dist] [--gc-dir ..] [--woj-dir ../../WordsOfJesus]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import re
import shutil
import sys
from typing import Any

SITE_DIR = pathlib.Path(__file__).resolve().parent
SRC_DIR = SITE_DIR / "src"

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
SECTION_RE = re.compile(r"^## (\d+)\.\s+(.+)$")
LABEL_RE = re.compile(r"\[([EIS/,\sa-z]+)\]\s*$")
MISUND_RE = re.compile(r"^### (\d+)\.\s+(.+?)\s+[—-]\s+(.+)$")


class BuildError(Exception):
    """Fail-closed build refusal."""


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: pathlib.Path) -> str:
    return sha256_bytes(path.read_bytes())


def load_jsonl(path: pathlib.Path) -> list[dict[str, Any]]:
    if not path.exists():
        raise BuildError(f"Missing required input file: {path}")
    rows: list[dict[str, Any]] = []
    for lineno, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as exc:
            raise BuildError(f"{path}:{lineno}: malformed JSON: {exc}") from exc
        if not isinstance(obj, dict):
            raise BuildError(f"{path}:{lineno}: expected JSON object")
        rows.append(obj)
    if not rows:
        raise BuildError(f"{path}: file is empty")
    return rows


def load_and_verify_woj(woj_dir: pathlib.Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, str]]:
    passages_path = woj_dir / "data" / "passages.jsonl"
    enrichments_path = woj_dir / "data" / "enrichments.jsonl"
    misund_path = woj_dir / "docs" / "notes" / "misunderstandings-and-hidden-themes.md"
    one_thing_path = woj_dir / "docs" / "one-thing.md"

    for p in (passages_path, enrichments_path, misund_path, one_thing_path):
        if not p.exists():
            raise BuildError(f"Missing WordsOfJesus source file: {p}")

    passages = load_jsonl(passages_path)
    enrichments = load_jsonl(enrichments_path)

    if len(passages) != len(enrichments):
        raise BuildError(
            f"1:1 parity failed: passages.jsonl has {len(passages)} rows, "
            f"enrichments.jsonl has {len(enrichments)} rows"
        )

    by_id = {p["id"]: p for p in passages}
    seen: set[str] = set()
    merged: list[dict[str, Any]] = []
    misund_to_passage: dict[int, dict[str, Any]] = {}

    for idx, e in enumerate(enrichments, 1):
        pid = e.get("passage_id")
        if not isinstance(pid, str) or not UUID_RE.match(pid):
            raise BuildError(f"enrichments.jsonl:{idx}: invalid passage_id {pid!r}")
        if pid in seen:
            raise BuildError(f"enrichments.jsonl:{idx}: duplicate passage_id {pid}")
        seen.add(pid)
        p = by_id.get(pid)
        if p is None:
            raise BuildError(f"enrichments.jsonl:{idx}: passage_id {pid} not found in passages.jsonl")
        if e.get("reference") != p.get("reference"):
            raise BuildError(
                f"enrichments.jsonl:{idx}: reference mismatch {e.get('reference')!r} != {p.get('reference')!r}"
            )
        status = e.get("status")
        if status not in ("scaffold", "draft", "verified"):
            raise BuildError(f"enrichments.jsonl:{idx}: invalid status {status!r}")
        if status == "verified":
            if not e.get("arc_phase") or not e.get("audiences") or not (e.get("spoken_text") or "").strip():
                raise BuildError(f"enrichments.jsonl:{idx}: verified row missing arc_phase, audiences, or spoken_text")

        record = {
            "id": p["id"],
            "book": p["book"],
            "chapter": p["chapter"],
            "verse_start": p["verse_start"],
            "verse_end": p["verse_end"],
            "sequence": p["sequence"],
            "reference": p["reference"],
            "context": p["context"],
            "tr_greek": p["tr_greek"],
            "kjv_text": p["kjv_text"],
            "modern_english": p["modern_english"],
            "greek_notes": p.get("greek_notes") or "",
            "spoken_text": e["spoken_text"] or p["modern_english"],
            "spoken_is_clean": bool(e["spoken_text"]),
            "has_narrator_framing": bool(e["has_narrator_framing"]),
            "has_elision": bool(e["has_elision"]),
            "arc_phase": e["arc_phase"],
            "audiences": e["audiences"],
            "misunderstanding_id": e["misunderstanding_id"],
            "clearview_sections": e["clearview_sections"],
            "key_terms": e["key_terms"],
            "ot_echo": e["ot_echo"],
            "enrichment_status": status,
        }
        merged.append(record)
        if e["misunderstanding_id"] is not None:
            misund_to_passage[e["misunderstanding_id"]] = record

    # Parse 12 misunderstandings and bind every single one to a real passage
    misund_text = misund_path.read_text(encoding="utf-8")
    misunderstandings: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    for line in misund_text.splitlines():
        if line.startswith("## Part 2"):
            break
        m = MISUND_RE.match(line.strip())
        if m:
            if cur is not None:
                misunderstandings.append(cur)
            num = int(m.group(1))
            ref = m.group(2).strip()
            heard = m.group(3).strip().strip('"').strip("“”")
            linked = misund_to_passage.get(num)
            if linked is None:
                raise BuildError(f"Misunderstanding #{num} ({ref}) has no linked passage in enrichments.jsonl")
            cur = {
                "id": f"saying-{num}",
                "kind": "saying",
                "number": num,
                "reference": ref,
                "passage_id": linked["id"],
                "passage_reference": linked["reference"],
                "heard": heard,
                "body": "",
                "audiences": linked["audiences"],
                "key_terms": linked["key_terms"],
                "context": linked["context"],
                "clearview_sections": linked["clearview_sections"],
            }
        elif cur is not None and line.strip():
            cur["body"] = (cur["body"] + " " + line.strip()).strip()
    if cur is not None:
        misunderstandings.append(cur)

    if len(misunderstandings) != 12:
        raise BuildError(f"Expected 12 misunderstandings in {misund_path.name}, parsed {len(misunderstandings)}")

    hashes = {
        "WordsOfJesus/data/passages.jsonl": sha256_file(passages_path),
        "WordsOfJesus/data/enrichments.jsonl": sha256_file(enrichments_path),
        "WordsOfJesus/docs/notes/misunderstandings-and-hidden-themes.md": sha256_file(misund_path),
        "WordsOfJesus/docs/one-thing.md": sha256_file(one_thing_path),
    }
    return merged, misunderstandings, hashes


def extract_labels(tag_text: str) -> list[str]:
    labels: list[str] = []
    for code in ("E", "I", "S"):
        if re.search(rf"\b{code}\b", tag_text):
            labels.append(code)
    return labels


def parse_blocks(body_lines: list[str], default_labels: list[str]) -> list[dict[str, Any]]:
    """Split markdown section body into typed blocks with E/I/S/steelman classification."""
    blocks: list[dict[str, Any]] = []
    buf: list[str] = []

    def flush() -> None:
        nonlocal buf
        if not buf:
            return
        text = "\n".join(buf).strip()
        buf = []
        if not text or text == "---":
            return
        kind = "prose"
        tags: list[str] = []
        if text.startswith("> "):
            kind = "quote"
        elif text.startswith("| "):
            kind = "table"
        elif text.startswith("- ") or text.startswith("* "):
            kind = "list"

        low = text.lower()
        if low.startswith("**steelman"):
            kind = "steelman"
        elif low.startswith("**who else holds") or low.startswith("**who else uses"):
            kind = "scholarship"
        elif low.startswith("**verdict"):
            kind = "verdict"
        elif low.startswith("**what is withdrawn") or low.startswith("**a correction to") or low.startswith("**corrections to") or low.startswith("**what v3.3 got wrong"):
            kind = "correction"
        elif low.startswith("**the popular teaching"):
            kind = "popular"

        for code in ("E", "I", "S"):
            if f"**[{code}]**" in text or f"[{code}]" in text:
                tags.append(code)
        if not tags:
            tags = list(default_labels)

        blocks.append({"kind": kind, "tags": tags, "markdown": text})

    for line in body_lines:
        if not line.strip():
            flush()
        else:
            buf.append(line)
    flush()
    return blocks


def parse_clearview(cv_path: pathlib.Path) -> dict[str, Any]:
    if not cv_path.exists():
        raise BuildError(f"Missing ClearView source: {cv_path}")
    lines = cv_path.read_text(encoding="utf-8").splitlines()

    part = "Introduction"
    sections: list[dict[str, Any]] = []
    summary_table: list[dict[str, Any]] = []
    retractions: list[dict[str, Any]] = []
    glossary: list[dict[str, str]] = []
    methodology: list[dict[str, Any]] = []
    reading_lines: list[str] = []

    cur_num: int | None = None
    cur_heading = ""
    cur_part = part
    cur_lines: list[str] = []
    mode = "preamble"

    def finalize_section() -> None:
        nonlocal cur_num, cur_heading, cur_lines
        if cur_num is None:
            return
        if cur_num == 0:
            methodology.extend(parse_blocks(cur_lines, []))
        elif 1 <= cur_num <= 19:
            m = LABEL_RE.search(cur_heading)
            if not m:
                raise BuildError(
                    f"ClearView section {cur_num} ({cur_heading!r}) is missing a required [E]/[I]/[S] label"
                )
            raw_badge = m.group(1).strip()
            labels = extract_labels(raw_badge)
            if not labels:
                raise BuildError(f"ClearView section {cur_num} has unrecognized label [{raw_badge}]")
            clean_title = LABEL_RE.sub("", cur_heading).strip()
            blocks = parse_blocks(cur_lines, labels)
            sections.append({
                "number": cur_num,
                "part": cur_part,
                "title": clean_title,
                "badge": raw_badge,
                "labels": labels,
                "contested": "contested" in raw_badge.lower(),
                "has_steelman": any(b["kind"] == "steelman" for b in blocks),
                "blocks": blocks,
            })
        elif cur_num == 20:
            for l in cur_lines:
                if l.startswith("|") and not l.startswith("|---") and not l.startswith("| Popular"):
                    cols = [c.strip() for c in l.strip("|").split("|")]
                    if len(cols) == 3 and cols[2].isdigit():
                        summary_table.append({
                            "id": f"teaching-{cols[2]}",
                            "kind": "teaching",
                            "heard": cols[0],
                            "page": cols[1],
                            "section": int(cols[2]),
                        })
        elif cur_num == 21:
            in_retracted = False
            for l in cur_lines:
                if l.startswith("**Retracted from v3.3.**"):
                    in_retracted = True
                    continue
                if in_retracted and l.startswith("**"):
                    in_retracted = False
                    continue
                if in_retracted:
                    rm = re.match(r"^(\d+)\.\s+(.+)$", l.strip())
                    if rm:
                        retractions.append({"number": int(rm.group(1)), "markdown": rm.group(2).strip()})
        cur_num = None
        cur_heading = ""
        cur_lines = []

    for line in lines:
        if line.startswith("# PART "):
            finalize_section()
            part = line[2:].strip()
            continue
        if line.startswith("## Appendix B"):
            finalize_section()
            mode = "glossary"
            continue
        if line.startswith("## Appendix A"):
            finalize_section()
            mode = "reading"
            continue
        if line.startswith("## Provenance"):
            finalize_section()
            mode = "other"
            continue
        sm = SECTION_RE.match(line)
        if sm:
            finalize_section()
            mode = "section"
            cur_num = int(sm.group(1))
            cur_heading = sm.group(2).strip()
            cur_part = part
            cur_lines = []
            continue

        if mode == "section" and cur_num is not None:
            cur_lines.append(line)
        elif mode == "reading":
            reading_lines.append(line)
        elif mode == "glossary" and line.startswith("- **"):
            gm = re.match(r"^- \*\*(.+?)\*\*\s+[—-]\s+(.+)$", line.strip())
            if gm:
                glossary.append({"term": gm.group(1).strip(), "definition": gm.group(2).strip()})

    finalize_section()

    sec_nums = {s["number"] for s in sections}
    expected_nums = set(range(1, 20))
    if sec_nums != expected_nums:
        raise BuildError(f"ClearView sections mismatch: missing={sorted(expected_nums - sec_nums)}")
    if not summary_table:
        raise BuildError("ClearView §20 summary table parsed empty")
    for row in summary_table:
        if row["section"] not in sec_nums:
            raise BuildError(f"ClearView §20 row points to nonexistent section {row['section']}")
    if len(retractions) < 9:
        raise BuildError(f"ClearView §21 retractions incomplete: found {len(retractions)}, expected at least 9")

    if not methodology or not reading_lines:
        raise BuildError("Missing ClearView methodology or reading list")
    return {
        "methodology": methodology,
        "reading_list": parse_blocks(reading_lines, []),
        "version": "4.0",
        "sections": sections,
        "summary_table": summary_table,
        "retractions": retractions,
        "glossary": glossary,
    }


def parse_companion_doc(path: pathlib.Path, doc_id: str, title: str, default_labels: list[str]) -> dict[str, Any]:
    if not path.exists():
        raise BuildError(f"Missing companion doc: {path}")
    lines = path.read_text(encoding="utf-8").splitlines()
    sections: list[dict[str, Any]] = []
    cur_title: str | None = None
    cur_lines: list[str] = []

    def flush() -> None:
        nonlocal cur_title, cur_lines
        if cur_title is None:
            return
        m = LABEL_RE.search(cur_title)
        badge = m.group(1).strip() if m else "/".join(default_labels)
        labels = extract_labels(badge) or list(default_labels)
        clean_title = LABEL_RE.sub("", cur_title).strip()
        blocks = parse_blocks(cur_lines, labels)
        if blocks:
            sections.append({
                "title": clean_title,
                "badge": badge,
                "labels": labels,
                "blocks": blocks,
            })
        cur_title = None
        cur_lines = []

    for line in lines:
        if line.startswith("## "):
            heading = line[3:].strip()
            # Skip subtitle line directly under H1
            if not sections and cur_title is None and not re.match(r"^\d+\.", heading):
                continue
            flush()
            cur_title = heading
            cur_lines = []
        elif cur_title is not None:
            cur_lines.append(line)
    flush()

    if not sections:
        raise BuildError(f"Companion doc {path.name} parsed 0 sections")
    return {"id": doc_id, "title": title, "sections": sections}


VALID_ARCS = {"invitation", "urgency", "grief", "tenderness", "ascended"}


def load_and_verify_audio_manifest(
    manifest_path: pathlib.Path, valid_passage_ids: set[str]
) -> tuple[dict[str, Any], str]:
    if not manifest_path.exists():
        raise BuildError(f"Missing audio manifest: {manifest_path}")
    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise BuildError(f"{manifest_path}: malformed JSON: {exc}") from exc
    if not isinstance(raw, dict):
        raise BuildError(f"{manifest_path}: expected JSON object")
    if raw.get("schema_version") != 1:
        raise BuildError(f"{manifest_path}: unsupported schema_version {raw.get('schema_version')!r}")

    acts = raw.get("acts")
    passages = raw.get("passages")
    if not isinstance(acts, dict) or not isinstance(passages, dict):
        raise BuildError(f"{manifest_path}: 'acts' and 'passages' must be JSON objects")

    for act_key, entry in acts.items():
        if act_key not in VALID_ARCS:
            raise BuildError(f"{manifest_path}: unknown act key {act_key!r}")
        if not isinstance(entry, dict) or not isinstance(entry.get("url"), str) or not entry["url"].strip():
            raise BuildError(f"{manifest_path}: act {act_key!r} must have non-empty string 'url'")

    for pid, entry in passages.items():
        if pid not in valid_passage_ids:
            raise BuildError(f"{manifest_path}: unknown passage UUID {pid!r}")
        if not isinstance(entry, dict) or not isinstance(entry.get("url"), str) or not entry["url"].strip():
            raise BuildError(f"{manifest_path}: passage {pid!r} must have non-empty string 'url'")

    return raw, sha256_file(manifest_path)


def parse_one_thing(path: pathlib.Path) -> dict[str, Any]:
    if not path.exists():
        raise BuildError(f"Missing One Thing source: {path}")
    lines = path.read_text(encoding="utf-8").splitlines()
    intro_lines: list[str] = []
    sections: list[dict[str, Any]] = []
    cur_num: int | None = None
    cur_title = ""
    cur_lines: list[str] = []
    seen_hr = False

    def flush() -> None:
        nonlocal cur_num, cur_title, cur_lines
        if cur_num is None:
            return
        blocks = parse_blocks(cur_lines, ["I"])
        if blocks:
            sections.append({"number": cur_num, "title": cur_title, "blocks": blocks})
        cur_num = None
        cur_title = ""
        cur_lines = []

    for line in lines:
        if line.strip() == "---":
            if not seen_hr:
                seen_hr = True
                continue
            # Trailing provenance divider
            if cur_num is not None:
                break
        m = SECTION_RE.match(line)
        if m:
            flush()
            cur_num = int(m.group(1))
            cur_title = m.group(2).strip()
            cur_lines = []
            continue
        if cur_num is not None:
            cur_lines.append(line)
        elif seen_hr:
            intro_lines.append(line)

    flush()
    if len(sections) < 8:
        raise BuildError(f"One Thing parsed too few sections: {len(sections)}")
    return {
        "title": "One Thing",
        "subtitle": "A reading of the King and His Kingdom",
        "intro": parse_blocks(intro_lines, ["I"]),
        "sections": sections,
    }


OT_CANONICAL_BOOKS = [
    ("Genesis", "Genesis"),
    ("Exodus", "Exodus"),
    ("Leviticus", "Leviticus"),
    ("Numbers", "Numbers"),
    ("Deuteronomy", "Deuteronomy"),
    ("1 Samuel", "1 Samuel"),
    ("2 Samuel", "2 Samuel"),
    ("1 Kings", "1 Kings"),
    ("2 Kings", "2 Kings"),
    ("2 Chronicles", "2 Chronicles"),
    ("Job", "Job"),
    ("Psalm", "Psalms"),
    ("Proverbs", "Proverbs"),
    ("Ecclesiastes", "Ecclesiastes"),
    ("Isaiah", "Isaiah"),
    ("Jeremiah", "Jeremiah"),
    ("Ezekiel", "Ezekiel"),
    ("Daniel", "Daniel"),
    ("Hosea", "Hosea"),
    ("Joel", "Joel"),
    ("Amos", "Amos"),
    ("Jonah", "Jonah"),
    ("Micah", "Micah"),
    ("Zechariah", "Zechariah"),
    ("Malachi", "Malachi"),
]


def build_ot_echo_books(passages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    for p in passages:
        echo = p.get("ot_echo")
        if not echo:
            continue
        ref = echo.get("reference", "")
        matched_books: set[str] = set()
        for needle, canonical in OT_CANONICAL_BOOKS:
            if needle in ref:
                matched_books.add(canonical)
        for book in matched_books:
            counts[book] = counts.get(book, 0) + 1
    return [
        {"book": book, "count": count}
        for book, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]


CURATED_READING_PATHS: list[dict[str, Any]] = [
    {
        "id": "king-and-kingdom",
        "title": "The King and His Kingdom",
        "subtitle": "From proclamation to service, covenant, surrender and the risen King's commission.",
        "duration": "8 passages",
        "why": "An editorial path to test the central reading of this project against Jesus's own words. Read the Gospel contexts as well as the selections.",
        "references": [
            "Mark 1:15", "Luke 4:18–21", "Mark 10:42–45", "John 13:34–35",
            "Matthew 26:26–29", "Luke 22:42", "Matthew 28:18–20", "John 20:21–23",
        ],
    },
    {
        "id": "same-room-different-tone",
        "title": "Same Room, Different Tone",
        "subtitle": "Tenderness toward broken people beside scorching words for religious gatekeepers.",
        "duration": "~10 min",
        "why": "Chosen to show why audience matters: Jesus does not speak with one flat tone. Read these eight passages back to back and watch how his voice shifts depending on who is standing in the room.",
        "references": [
            "Mark 2:5–11",
            "John 4:10–26",
            "John 8:7–11",
            "Luke 15:11–32",
            "Matthew 23:2–12",
            "Matthew 23:23–24",
            "Matthew 23:27–28",
            "Mark 10:42–45",
        ],
    },
    {
        "id": "grief-and-exhaustion",
        "title": "When You Are Grieving or Exhausted",
        "subtitle": "Rest, honesty in sorrow, and presence under pressure — without clichés.",
        "duration": "~9 min",
        "why": "Chosen for someone carrying heavy weight or loss. No forced cheerfulness — just Jesus's own words on weariness, anxiety, grief, and resurrection.",
        "references": [
            "Matthew 5:3–12",
            "Matthew 6:25–34",
            "Matthew 11:28–30",
            "John 11:25–26",
            "John 14:1–6",
            "John 14:15–26",
            "John 16:33",
        ],
    },
    {
        "id": "beyond-bumper-stickers",
        "title": "Beyond the Bumper Stickers",
        "subtitle": "The most frequently misquoted lines of Jesus, read in their full surrounding context.",
        "duration": "~10 min",
        "why": "Chosen for readers who have only heard Christianity through slogans or out-of-context fragments. Every passage here links straight to its Greek and KJV 1769 audit.",
        "references": [
            "Matthew 7:1–5",
            "Matthew 18:18–20",
            "Matthew 5:17–20",
            "Matthew 5:38–42",
            "Matthew 5:43–48",
            "Matthew 7:21–23",
            "Matthew 18:23–35",
        ],
    },
    {
        "id": "builders-and-skeptics",
        "title": "For Builders, Makers & Honest Skeptics",
        "subtitle": "Foundations, stewardship, light, and truth tested by fruit rather than applause.",
        "duration": "~8 min",
        "why": "Chosen for people who build things, distrust sales pitches, and want to see how Jesus talks about structural integrity, craftsmanship, and lived evidence.",
        "references": [
            "Matthew 5:14–16",
            "Matthew 6:22–23",
            "Matthew 7:12",
            "Matthew 7:24–27",
            "Luke 4:18–21",
            "John 8:12",
            "John 13:12–17",
        ],
    },
]


def build_reading_paths(passages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_ref = {p["reference"]: p["id"] for p in passages}
    resolved: list[dict[str, Any]] = []
    for path in CURATED_READING_PATHS:
        ids: list[str] = []
        for ref in path["references"]:
            if ref not in by_ref:
                raise BuildError(f"Curated reading path '{path['id']}' references unknown passage: {ref}")
            ids.append(by_ref[ref])
        resolved.append({
            "id": path["id"],
            "title": path["title"],
            "subtitle": path["subtitle"],
            "duration": path["duration"],
            "why": path["why"],
            "passage_ids": ids,
            "references": path["references"],
        })
    return resolved


def load_and_verify_ot_sources(woj_dir: pathlib.Path) -> tuple[list[dict[str, Any]], str]:
    ot_path = woj_dir / "data" / "ot_sources.json"
    if not ot_path.exists():
        return [], ""
    try:
        rows = json.loads(ot_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise BuildError(f"Invalid JSON in {ot_path}: {exc}") from exc
    if not isinstance(rows, list):
        raise BuildError(f"{ot_path} must contain a JSON array")
    req_fields = ("reference", "book", "language", "original_text", "kjv_text", "modern_english", "context")
    seen: set[str] = set()
    for idx, row in enumerate(rows):
        if not isinstance(row, dict):
            raise BuildError(f"{ot_path}[{idx}] must be an object")
        for f in req_fields:
            if not isinstance(row.get(f), str) or not row[f].strip():
                raise BuildError(f"{ot_path}[{idx}] missing required non-empty field '{f}'")
        ref = row["reference"]
        if ref in seen:
            raise BuildError(f"Duplicate OT source reference in {ot_path}: {ref}")
        seen.add(ref)
    return rows, sha256_file(ot_path)


def attach_ot_sources(passages: list[dict[str, Any]], ot_sources: list[dict[str, Any]]) -> int:
    attached = 0
    for p in passages:
        echo = p.get("ot_echo")
        if not echo:
            continue
        echo_ref = echo.get("reference", "")
        matches = [
            src for src in ot_sources
            if src["reference"] == echo_ref.strip() or src["reference"] in {part.strip() for part in echo_ref.split(";")}
        ]
        if matches:
            echo["sources"] = matches
            attached += 1
    return attached


def build_site(
    gc_dir: pathlib.Path,
    woj_dir: pathlib.Path,
    out_dir: pathlib.Path,
    audio_manifest_path: pathlib.Path | None = None,
) -> dict[str, Any]:
    passages, misunderstandings, woj_hashes = load_and_verify_woj(woj_dir)
    ot_sources, ot_sources_hash = load_and_verify_ot_sources(woj_dir)
    ot_sources_attached = attach_ot_sources(passages, ot_sources)
    valid_ids = {p["id"] for p in passages}
    am_path = audio_manifest_path or (SRC_DIR / "audio-manifest.json")
    audio_manifest, audio_hash = load_and_verify_audio_manifest(am_path, valid_ids)

    cv_path = gc_dir / "clearview" / "ClearView_v4_0.md"
    craft_path = gc_dir / "docs" / "WhatCorruptionCostsACraft_v1_0.md"
    rel_path = gc_dir / "docs" / "WhatCorruptionCostsARelationship_v1_0.md"
    justice_path = gc_dir / "docs" / "WhatCorruptionCostsJustice_v1_0.md"
    attention_path = gc_dir / "docs" / "WhatCorruptionCostsAttention_v1_0.md"
    gc_path = gc_dir / "docs" / "GalacticChristianity_v1_0.md"
    one_thing_path = woj_dir / "docs" / "one-thing.md"

    clearview = parse_clearview(cv_path)
    corrections_path = SRC_DIR / "corrections.json"
    corrections = json.loads(corrections_path.read_text(encoding="utf-8"))
    if not isinstance(corrections, list) or not corrections or any(
        not isinstance(row, dict) or not all(isinstance(row.get(key), str) and row[key].strip()
            for key in ("date", "title", "change", "why")) for row in corrections
    ):
        raise BuildError("Invalid public corrections register")
    clearview["corrections"] = corrections
    craft_doc = parse_companion_doc(craft_path, "craft", "What Corruption Costs a Craft", ["I", "S"])
    rel_doc = parse_companion_doc(rel_path, "relationship", "What Corruption Costs a Relationship", ["I", "S"])
    justice_doc = parse_companion_doc(justice_path, "justice", "What Corruption Costs Justice", ["I", "S"])
    attention_doc = parse_companion_doc(attention_path, "attention", "What Corruption Costs Attention", ["I", "S"])
    gc_doc = parse_companion_doc(gc_path, "galactic", "Galactic Christianity (Work Without Corruption)", ["S"])
    one_thing_doc = parse_one_thing(one_thing_path)
    reading_paths = build_reading_paths(passages)
    ot_echo_books = build_ot_echo_books(passages)

    input_hashes = {
        **woj_hashes,
        "GalacticChristianity/clearview/ClearView_v4_0.md": sha256_file(cv_path),
        "GalacticChristianity/docs/WhatCorruptionCostsACraft_v1_0.md": sha256_file(craft_path),
        "GalacticChristianity/docs/WhatCorruptionCostsARelationship_v1_0.md": sha256_file(rel_path),
        "GalacticChristianity/docs/WhatCorruptionCostsJustice_v1_0.md": sha256_file(justice_path),
        "GalacticChristianity/docs/WhatCorruptionCostsAttention_v1_0.md": sha256_file(attention_path),
        "GalacticChristianity/docs/GalacticChristianity_v1_0.md": sha256_file(gc_path),
        "GalacticChristianity/site/src/audio-manifest.json": audio_hash,
        "GalacticChristianity/site/src/corrections.json": sha256_file(corrections_path),
    }
    if ot_sources_hash:
        input_hashes["WordsOfJesus/data/ot_sources.json"] = ot_sources_hash

    site_data = {
        "schema_version": 1,
        "stats": {
            "total_passages": len(passages),
            "spoken_clean": sum(1 for p in passages if p["spoken_is_clean"]),
            "verified_enrichments": sum(1 for p in passages if p["enrichment_status"] == "verified"),
            "draft_enrichments": sum(1 for p in passages if p["enrichment_status"] == "draft"),
            "ot_echoes": sum(1 for p in passages if p["ot_echo"] is not None),
            "ot_echo_books": len(ot_echo_books),
            "ot_primary_sources": len(ot_sources),
            "ot_sources_linked": ot_sources_attached,
            "misunderstandings": len(misunderstandings),
            "reading_paths": len(reading_paths),
            "clearview_sections": len(clearview["sections"]),
            "clearview_glossary_terms": len(clearview["glossary"]),
            "retractions": len(clearview["retractions"]),
            "one_thing_sections": len(one_thing_doc["sections"]),
            "human_audio_acts": len(audio_manifest["acts"]),
            "human_audio_passages": len(audio_manifest["passages"]),
        },
        "front_door": {
            "teachings": clearview["summary_table"],
            "sayings": misunderstandings,
        },
        "one_thing": one_thing_doc,
        "reading_paths": reading_paths,
        "ot_echo_books": ot_echo_books,
        "passages": passages,
        "clearview": clearview,
        "companions": {
            "craft": craft_doc,
            "relationship": rel_doc,
            "justice": justice_doc,
            "attention": attention_doc,
            "galactic": gc_doc,
        },
    }

    if out_dir.exists():
        shutil.rmtree(out_dir)
    (out_dir / "data").mkdir(parents=True, exist_ok=True)

    # Emit deterministic JSON (sorted keys, UTF-8, LF)
    data_bytes = (json.dumps(site_data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
    data_out = out_dir / "data" / "site-data.json"
    data_out.write_bytes(data_bytes)

    audio_bytes = (json.dumps(audio_manifest, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")
    (out_dir / "data" / "audio-manifest.json").write_bytes(audio_bytes)

    # Copy static frontend assets (with deterministic content-hash cache busting in index.html)
    output_hashes: dict[str, str] = {
        "data/site-data.json": sha256_bytes(data_bytes),
        "data/audio-manifest.json": sha256_bytes(audio_bytes),
    }
    for name in ("styles.css", "app.js", "manifest.webmanifest", "icon.svg", "og-card.svg", "_headers", "print.js"):
        src = SRC_DIR / name
        if not src.exists():
            raise BuildError(f"Missing frontend asset: {src}")
        raw = src.read_bytes()
        (out_dir / name).write_bytes(raw)
        output_hashes[name] = sha256_bytes(raw)

    idx_src = SRC_DIR / "index.html"
    if not idx_src.exists():
        raise BuildError(f"Missing frontend asset: {idx_src}")
    css_v = output_hashes["styles.css"][:8]
    js_v = output_hashes["app.js"][:8]
    print_v = output_hashes["print.js"][:8]
    # The main app handles its own print buttons; only the standalone exports
    # load print.js. Match their exact request URLs to the worker cache key.
    def version_print_script(doc: str) -> bytes:
        return doc.replace('print.js" defer', f'print.js?v={print_v}" defer').encode("utf-8")
    idx_text = idx_src.read_text(encoding="utf-8")
    idx_text = idx_text.replace('href="styles.css"', f'href="styles.css?v={css_v}"')
    idx_text = idx_text.replace('src="app.js"', f'src="app.js?v={js_v}"')
    idx_bytes = idx_text.encode("utf-8")
    (out_dir / "index.html").write_bytes(idx_bytes)
    output_hashes["index.html"] = sha256_bytes(idx_bytes)

    # Emit deterministic PNG icons & Open Graph card (pure Python stdlib)
    import export_assets

    for png_name, png_bytes in export_assets.generate_pwa_pngs().items():
        (out_dir / png_name).write_bytes(png_bytes)
        output_hashes[png_name] = sha256_bytes(png_bytes)

    # Emit print-ready chapbook edition into dist/chapbook.html
    import export_book
    import export_clearview_booklet
    import export_recording_kit

    chapbook_bytes = version_print_script(export_book.render_chapbook_html(passages, woj_hashes))
    (out_dir / "chapbook.html").write_bytes(chapbook_bytes)
    output_hashes["chapbook.html"] = sha256_bytes(chapbook_bytes)

    # Emit print-ready ClearView v4.0 booklet into dist/clearview-booklet.html
    cv_booklet_bytes = version_print_script(export_clearview_booklet.render_clearview_booklet_html(
        clearview, input_hashes, passages
    ))
    (out_dir / "clearview-booklet.html").write_bytes(cv_booklet_bytes)
    output_hashes["clearview-booklet.html"] = sha256_bytes(cv_booklet_bytes)

    # Emit human-narration recording kit into dist/recording-kit/
    cue_html, tpl_obj, kit_readme = export_recording_kit.build_recording_kit_payloads(passages, woj_hashes)
    kit_dir = out_dir / "recording-kit"
    kit_dir.mkdir(parents=True, exist_ok=True)
    cue_bytes = version_print_script(cue_html)
    tpl_bytes = (json.dumps(tpl_obj, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")
    readme_bytes = kit_readme.encode("utf-8")
    (kit_dir / "cue-sheet.html").write_bytes(cue_bytes)
    (kit_dir / "audio-manifest.template.json").write_bytes(tpl_bytes)
    (kit_dir / "README.txt").write_bytes(readme_bytes)
    output_hashes["recording-kit/cue-sheet.html"] = sha256_bytes(cue_bytes)
    output_hashes["recording-kit/audio-manifest.template.json"] = sha256_bytes(tpl_bytes)
    output_hashes["recording-kit/README.txt"] = sha256_bytes(readme_bytes)

    # Version the complete payload, including exports and the service worker template.
    sw_src = SRC_DIR / "sw.js"
    build_ver = sha256_bytes(json.dumps(
        {**output_hashes, "sw-template": sha256_file(sw_src), "inputs": input_hashes},
        sort_keys=True, separators=(",", ":")
    ).encode("utf-8"))[:12]
    sw_text = (sw_src.read_text(encoding="utf-8")
               .replace("__BUILD_VERSION__", build_ver)
               .replace("__CSS_VERSION__", css_v)
               .replace("__JS_VERSION__", js_v)
               .replace("__PRINT_VERSION__", print_v))
    sw_bytes = sw_text.encode("utf-8")
    (out_dir / "sw.js").write_bytes(sw_bytes)
    output_hashes["sw.js"] = sha256_bytes(sw_bytes)

    manifest = {
        "schema_version": 1,
        "inputs": dict(sorted(input_hashes.items())),
        "outputs": dict(sorted(output_hashes.items())),
        "stats": site_data["stats"],
    }
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")
    (out_dir / "manifest.json").write_bytes(manifest_bytes)
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Fail-closed static site builder for ClearView + WordsOfJesus")
    parser.add_argument("--gc-dir", type=pathlib.Path, default=SITE_DIR.parent)
    parser.add_argument("--woj-dir", type=pathlib.Path, default=SITE_DIR.parent.parent / "WordsOfJesus")
    parser.add_argument("--out", type=pathlib.Path, default=SITE_DIR / "dist")
    args = parser.parse_args()

    try:
        manifest = build_site(args.gc_dir.resolve(), args.woj_dir.resolve(), args.out.resolve())
    except BuildError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 1

    print(json.dumps({"ok": True, "out": str(args.out), "stats": manifest["stats"], "data_sha256": manifest["outputs"]["data/site-data.json"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
