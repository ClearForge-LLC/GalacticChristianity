"""Fail-closed build and determinism tests for ClearView + WordsOfJesus static site."""
from __future__ import annotations

import json
import pathlib
import re
import shutil
import subprocess
import sys

import pytest

SITE_DIR = pathlib.Path(__file__).resolve().parent.parent
GC_DIR = SITE_DIR.parent
WOJ_DIR = GC_DIR.parent / "WordsOfJesus"

sys.path.insert(0, str(SITE_DIR))
import build  # noqa: E402


def clone_inputs(tmp_path: pathlib.Path) -> tuple[pathlib.Path, pathlib.Path]:
    gc = tmp_path / "GalacticChristianity"
    woj = tmp_path / "WordsOfJesus"
    (gc / "clearview").mkdir(parents=True)
    (gc / "docs").mkdir(parents=True)
    (woj / "data").mkdir(parents=True)
    (woj / "docs" / "notes").mkdir(parents=True)

    shutil.copy2(GC_DIR / "clearview" / "ClearView_v4_0.md", gc / "clearview" / "ClearView_v4_0.md")
    shutil.copy2(GC_DIR / "docs" / "WhatCorruptionCostsACraft_v1_0.md", gc / "docs" / "WhatCorruptionCostsACraft_v1_0.md")
    shutil.copy2(GC_DIR / "docs" / "WhatCorruptionCostsARelationship_v1_0.md", gc / "docs" / "WhatCorruptionCostsARelationship_v1_0.md")
    shutil.copy2(GC_DIR / "docs" / "WhatCorruptionCostsJustice_v1_0.md", gc / "docs" / "WhatCorruptionCostsJustice_v1_0.md")
    shutil.copy2(GC_DIR / "docs" / "WhatCorruptionCostsAttention_v1_0.md", gc / "docs" / "WhatCorruptionCostsAttention_v1_0.md")
    shutil.copy2(GC_DIR / "docs" / "GalacticChristianity_v1_0.md", gc / "docs" / "GalacticChristianity_v1_0.md")
    shutil.copy2(WOJ_DIR / "data" / "passages.jsonl", woj / "data" / "passages.jsonl")
    shutil.copy2(WOJ_DIR / "data" / "enrichments.jsonl", woj / "data" / "enrichments.jsonl")
    if (WOJ_DIR / "data" / "ot_sources.json").exists():
        shutil.copy2(WOJ_DIR / "data" / "ot_sources.json", woj / "data" / "ot_sources.json")
    shutil.copy2(WOJ_DIR / "docs" / "notes" / "misunderstandings-and-hidden-themes.md", woj / "docs" / "notes" / "misunderstandings-and-hidden-themes.md")
    shutil.copy2(WOJ_DIR / "docs" / "one-thing.md", woj / "docs" / "one-thing.md")
    return gc, woj


def test_clean_build_and_determinism(tmp_path: pathlib.Path) -> None:
    out_a = tmp_path / "dist_a"
    out_b = tmp_path / "dist_b"

    man_a = build.build_site(GC_DIR, WOJ_DIR, out_a)
    man_b = build.build_site(GC_DIR, WOJ_DIR, out_b)

    assert man_a == man_b
    assert (out_a / "data" / "site-data.json").read_bytes() == (out_b / "data" / "site-data.json").read_bytes()
    assert (out_a / "data" / "audio-manifest.json").read_bytes() == (out_b / "data" / "audio-manifest.json").read_bytes()
    assert (out_a / "chapbook.html").read_bytes() == (out_b / "chapbook.html").read_bytes()
    assert (out_a / "manifest.json").read_bytes() == (out_b / "manifest.json").read_bytes()

    assert man_a["stats"]["total_passages"] == 329
    assert man_a["stats"]["spoken_clean"] == 329
    assert man_a["stats"]["misunderstandings"] == 12
    assert man_a["stats"]["clearview_sections"] == 19
    assert man_a["stats"]["clearview_glossary_terms"] >= 10
    assert man_a["stats"]["one_thing_sections"] >= 8
    assert man_a["stats"]["retractions"] == 9
    assert "chapbook.html" in man_a["outputs"]
    assert "clearview-booklet.html" in man_a["outputs"]
    assert "sw.js" in man_a["outputs"]
    assert "manifest.webmanifest" in man_a["outputs"]
    assert "icon.svg" in man_a["outputs"]
    assert "og-card.svg" in man_a["outputs"]
    for png_name in ("icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "og-card.png"):
        assert png_name in man_a["outputs"]
        raw_a = (out_a / png_name).read_bytes()
        raw_b = (out_b / png_name).read_bytes()
        assert raw_a.startswith(b"\x89PNG\r\n\x1a\n")
        assert raw_a == raw_b
    assert "recording-kit/cue-sheet.html" in man_a["outputs"]
    assert "recording-kit/audio-manifest.template.json" in man_a["outputs"]
    assert (out_a / "clearview-booklet.html").read_bytes() == (out_b / "clearview-booklet.html").read_bytes()
    assert (out_a / "sw.js").read_bytes() == (out_b / "sw.js").read_bytes()
    assert (out_a / "manifest.webmanifest").read_bytes() == (out_b / "manifest.webmanifest").read_bytes()
    assert (out_a / "icon.svg").read_bytes() == (out_b / "icon.svg").read_bytes()
    assert (out_a / "og-card.svg").read_bytes() == (out_b / "og-card.svg").read_bytes()
    assert "__BUILD_VERSION__" not in (out_a / "sw.js").read_text(encoding="utf-8")
    assert (out_a / "recording-kit" / "cue-sheet.html").read_bytes() == (out_b / "recording-kit" / "cue-sheet.html").read_bytes()
    booklet_html = (out_a / "clearview-booklet.html").read_text(encoding="utf-8")
    assert "20. What the popular picture gets wrong" in booklet_html
    assert "21. Retracted from v3.3" in booklet_html
    assert "Appendix B" in booklet_html

    # The generated audio-manifest template must itself pass fail-closed manifest validation
    tpl_path = out_a / "recording-kit" / "audio-manifest.template.json"
    site_data = json.loads((out_a / "data" / "site-data.json").read_text(encoding="utf-8"))
    # Preserve the original major-part hierarchy across editorial revisions.
    expected_parts = [
        (range(1, 3), "PART I — THE FOUNDATION"),
        (range(3, 8), "PART II — WHAT IS OFTEN TAUGHT WRONG"),
        (range(8, 13), "PART III — WHAT IS OFTEN MISSED"),
        (range(13, 17), "PART IV — THE LENS, HELD LOOSELY"),
        (range(17, 19), "PART V — ORIGINS, HONESTLY"),
        (range(19, 20), "PART VI — MINDS AND HONESTY"),
    ]
    expected = [(number, part) for numbers, part in expected_parts for number in numbers]
    assert [(sec["number"], sec["part"]) for sec in site_data["clearview"]["sections"]] == expected
    valid_ids = {p["id"] for p in site_data["passages"]}
    parsed_tpl, _ = build.load_and_verify_audio_manifest(tpl_path, valid_ids)
    assert len(parsed_tpl["passages"]) == 329
    assert len(parsed_tpl["acts"]) == 5


def test_refuses_unknown_audio_manifest_uuid(tmp_path: pathlib.Path) -> None:
    bad_audio = tmp_path / "audio-manifest.json"
    bad_audio.write_text(
        json.dumps({"schema_version": 1, "acts": {}, "passages": {"00000000-0000-0000-0000-000000000000": {"url": "a.mp3"}}}),
        encoding="utf-8",
    )
    with pytest.raises(build.BuildError, match="unknown passage UUID"):
        build.build_site(GC_DIR, WOJ_DIR, tmp_path / "dist", audio_manifest_path=bad_audio)


def test_refuses_unknown_audio_manifest_act(tmp_path: pathlib.Path) -> None:
    bad_audio = tmp_path / "audio-manifest.json"
    bad_audio.write_text(
        json.dumps({"schema_version": 1, "acts": {"nonexistent": {"url": "a.mp3"}}, "passages": {}}),
        encoding="utf-8",
    )
    with pytest.raises(build.BuildError, match="unknown act key"):
        build.build_site(GC_DIR, WOJ_DIR, tmp_path / "dist", audio_manifest_path=bad_audio)


def test_chapbook_refuses_missing_spoken_text(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    enr_path = woj / "data" / "enrichments.jsonl"
    rows = [json.loads(l) for l in enr_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    rows[0]["spoken_text"] = None
    rows[0]["status"] = "draft"
    enr_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    with pytest.raises(build.BuildError, match="Chapbook export refused"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_refuses_unlabeled_clearview_section(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    cv = gc / "clearview" / "ClearView_v4_0.md"
    original = cv.read_text(encoding="utf-8")
    changed, count = re.subn(r"^(## 3\. .+?) \[.*?\]$", r"\1", original, count=1, flags=re.M)
    assert count == 1 and original != changed, "negative test must actually mutate the heading"
    cv.write_text(changed, encoding="utf-8")
    with pytest.raises(build.BuildError, match="missing a required \\[E\\]/\\[I\\]/\\[S\\] label"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_refuses_broken_summary_table_link(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    cv = gc / "clearview" / "ClearView_v4_0.md"
    original = cv.read_text(encoding="utf-8")
    changed, count = re.subn(r"^(\| Christians go to heaven forever \|[^\n]*?\| )4( \|)$", r"\g<1>99\2", original, count=1, flags=re.M)
    assert count == 1 and original != changed, "negative test must actually mutate the summary link"
    cv.write_text(changed, encoding="utf-8")
    with pytest.raises(build.BuildError, match="nonexistent section 99"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_refuses_dropped_retractions(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    cv = gc / "clearview" / "ClearView_v4_0.md"
    text = cv.read_text(encoding="utf-8")
    text = text.replace("**Retracted from v3.3.**", "**Removed heading**")
    cv.write_text(text, encoding="utf-8")
    with pytest.raises(build.BuildError, match="retractions incomplete"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_refuses_enrichment_reference_drift(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    enr_path = woj / "data" / "enrichments.jsonl"
    rows = [json.loads(l) for l in enr_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    rows[0]["reference"] = "Matthew 99:99"
    enr_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    with pytest.raises(build.BuildError, match="reference mismatch"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_refuses_unlinked_misunderstanding(tmp_path: pathlib.Path) -> None:
    gc, woj = clone_inputs(tmp_path)
    enr_path = woj / "data" / "enrichments.jsonl"
    rows = [json.loads(l) for l in enr_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    for r in rows:
        if r["misunderstanding_id"] == 1:
            r["misunderstanding_id"] = None
    enr_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    with pytest.raises(build.BuildError, match="Misunderstanding #1"):
        build.build_site(gc, woj, tmp_path / "dist")


def test_cli_exits_nonzero_on_failure(tmp_path: pathlib.Path) -> None:
    res = subprocess.run(
        [sys.executable, str(SITE_DIR / "build.py"), "--woj-dir", str(tmp_path / "missing"), "--out", str(tmp_path / "out")],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode != 0
    payload = json.loads(res.stderr)
    assert payload["ok"] is False

def test_exact_ot_source_reference():
    sources = [{"reference": "Psalm 22:1"}, {"reference": "Psalm 22:15"},
               {"reference": "Genesis 1:27; 2:24"}]
    rows = [{"ot_echo": {"reference": "Psalm 22:15"}},
            {"ot_echo": {"reference": "Psalm 22:1; Psalm 22:15"}},
            {"ot_echo": {"reference": "Genesis 1:27; 2:24"}}]
    assert build.attach_ot_sources(rows, sources) == 3
    assert rows[0]["ot_echo"]["sources"] == [sources[1]]
    assert rows[1]["ot_echo"]["sources"] == sources[:2]
    assert rows[2]["ot_echo"]["sources"] == [sources[2]]


def test_public_corrections_and_versioned_cache(tmp_path):
    manifest = build.build_site(GC_DIR, WOJ_DIR, tmp_path / "dist")
    out = tmp_path / "dist"
    data = json.loads((out / "data/site-data.json").read_text())
    assert len(data["clearview"]["retractions"]) == 9
    assert data["clearview"]["methodology"] and data["clearview"]["reading_list"]
    assert data["clearview"]["corrections"]
    assert "GalacticChristianity/site/src/corrections.json" in manifest["inputs"]
    for filename in ("styles.css", "app.js"):
        versioned = filename + "?v=" + manifest["outputs"][filename][:8]
        assert versioned in (out / "index.html").read_text()
        assert versioned in (out / "sw.js").read_text()
    print_versioned = "print.js?v=" + manifest["outputs"]["print.js"][:8]
    assert f'"./{print_versioned}"' in (out / "sw.js").read_text()
    assert '"./print.js"' not in (out / "sw.js").read_text()
    for filename in ("chapbook.html", "clearview-booklet.html", "recording-kit/cue-sheet.html"):
        html = (out / filename).read_text()
        assert "onclick=" not in html
        prefix = "../" if filename.startswith("recording-kit/") else ""
        assert f'src="{prefix}{print_versioned}"' in html
    assert "Words of Jesus &middot; Primary-Source Chapbook" in (out / "chapbook.html").read_text()
    assert "WordsOfJesus &middot; Primary-Source Chapbook" not in (out / "chapbook.html").read_text()
    assert "_headers" in manifest["outputs"]

def test_chapbook_study_links_and_provenance(tmp_path):
    out = tmp_path / "dist"
    manifest = build.build_site(GC_DIR, WOJ_DIR, out)
    doc = (out / "chapbook.html").read_text()
    data = json.loads((out / "data/site-data.json").read_text())
    links = re.findall(r'https://clearview\.clearforge\.dev/#voice/([^"]+)', doc)
    assert len(links) == len(set(links)) == 329
    assert set(links) == {p["id"] for p in data["passages"]}
    assert "Every recorded statement" not in doc
    assert 'href="https://clearview.clearforge.dev/"' in doc
    assert 'href="https://clearview.clearforge.dev/#retractions"' in doc
    assert 'href="https://clearview.clearforge.dev/#paths/king-and-kingdom"' in doc
    assert 'href="index.html"' not in doc
    for name, digest in manifest["inputs"].items():
        if name.startswith("WordsOfJesus/") and not name.endswith("ot_sources.json"):
            assert digest in doc
