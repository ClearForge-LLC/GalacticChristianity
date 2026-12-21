"""Verify the precise static payload before deployment (no external dependencies)."""
import hashlib
import json
from pathlib import Path

dist = Path(__file__).resolve().parent / "dist"
if dist.is_symlink() or not dist.is_dir():
    raise SystemExit("Invalid dist directory")
actual = set()
for path in dist.rglob("*"):
    if path.is_symlink():
        raise SystemExit(f"Unexpected symlink: {path}")
    if path.is_file():
        actual.add(path.relative_to(dist).as_posix())
manifest = json.loads((dist / "manifest.json").read_text(encoding="utf-8"))
outputs = manifest["outputs"]
if not isinstance(outputs, dict) or not outputs:
    raise SystemExit("Missing output inventory")
if actual != set(outputs) | {"manifest.json"}:
    raise SystemExit("Output inventory mismatch")
for name, digest in outputs.items():
    if hashlib.sha256((dist / name).read_bytes()).hexdigest() != digest:
        raise SystemExit(f"Hash mismatch: {name}")
data = json.loads((dist / "data/site-data.json").read_text(encoding="utf-8"))
if len(data["passages"]) != manifest["stats"]["total_passages"]:
    raise SystemExit("Passage count mismatch")
if len(data["clearview"]["retractions"]) != manifest["stats"]["retractions"]:
    raise SystemExit("Retraction count mismatch")
print(f"Verified {len(outputs)} output hashes; corpus {outputs['data/site-data.json']}")
