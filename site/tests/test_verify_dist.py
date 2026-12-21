"""Positive and negative controls for the production integrity gate."""
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest


@pytest.mark.parametrize("flags", [[], ["-O"]], ids=["normal", "optimized"])
@pytest.mark.parametrize(
    ("fault", "error"),
    [
        (None, None),
        ("tamper", "Hash mismatch"),
        ("extra", "Output inventory mismatch"),
        ("missing", "Output inventory mismatch"),
        ("empty", "Missing output inventory"),
        ("symlink", "Unexpected symlink"),
        ("passages", "Passage count mismatch"),
        ("retractions", "Retraction count mismatch"),
    ],
)
def test_verify_dist(tmp_path, flags, fault, error):
    script = tmp_path / "verify_dist.py"
    shutil.copyfile(Path(__file__).resolve().parents[1] / script.name, script)
    dist = tmp_path / "dist"
    (dist / "data").mkdir(parents=True)
    data = dist / "data/site-data.json"
    data.write_text(json.dumps({"passages": [{}], "clearview": {"retractions": []}}))
    app = dist / "app.js"
    app.write_text("hello")
    manifest = {
        "outputs": {
            p.relative_to(dist).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in (data, app)
        },
        "stats": {"total_passages": 1, "retractions": 0},
    }
    if fault == "tamper":
        app.write_text("changed")
    elif fault == "extra":
        (dist / "extra.js").write_text("extra")
    elif fault == "missing":
        app.unlink()
    elif fault == "empty":
        manifest["outputs"] = {}
    elif fault == "symlink":
        app.unlink()
        app.symlink_to(data)
    elif fault == "passages":
        manifest["stats"]["total_passages"] = 2
    elif fault == "retractions":
        manifest["stats"]["retractions"] = 1
    (dist / "manifest.json").write_text(json.dumps(manifest))
    result = subprocess.run(
        [sys.executable, *flags, str(script)], capture_output=True, text=True
    )
    if error is None:
        assert result.returncode == 0, result.stderr
        assert "Verified 2 output hashes" in result.stdout
    else:
        assert result.returncode != 0
        assert error in result.stderr
