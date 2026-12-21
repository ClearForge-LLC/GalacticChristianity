"""Positive and negative controls for the production Pages preflight."""
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from check_pages_targets import main, verify_targets


def pages_fixture():
    return {
        "clearview": {"name": "clearview", "production_branch": "main", "source": None},
        "wordsofjesus": {"name": "wordsofjesus", "production_branch": "main", "source": None},
        "clearview/domains": [{"name": "clearview.clearforge.dev", "status": "active"}],
        "wordsofjesus/domains": [{"name": "woj.clearforge.dev", "status": "active"}],
    }


def test_both_dedicated_targets_pass(capsys):
    verify_targets(pages_fixture().__getitem__)
    assert "clearview" in capsys.readouterr().out


@pytest.mark.parametrize("path,key,value", [
    ("clearview", "production_branch", "preview"),
    ("wordsofjesus", "name", "wrong-project"),
    ("wordsofjesus", "source", {"type": "github"}),
    ("wordsofjesus/domains", "status", "pending"),
    ("clearview/domains", "name", "wrong.example"),
])
def test_wrong_or_inactive_destination_fails(path, key, value):
    fixture = pages_fixture()
    row = fixture[path]
    (row[0] if isinstance(row, list) else row)[key] = value
    with pytest.raises(SystemExit, match="Unexpected Pages target"):
        verify_targets(fixture.__getitem__)


def test_missing_domain_list_fails():
    fixture = pages_fixture()
    fixture["wordsofjesus/domains"] = []
    with pytest.raises(SystemExit, match="inactive domain"):
        verify_targets(fixture.__getitem__)


def test_missing_credentials_fail_before_api(monkeypatch):
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    with pytest.raises(SystemExit, match="Missing or invalid"):
        main()
