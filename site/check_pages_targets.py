"""Fail-closed, read-only validation of both existing Pages destinations."""
import json
import os
import re
import urllib.request

TARGETS = (
    ("clearview", "clearview.clearforge.dev"),
    ("wordsofjesus", "woj.clearforge.dev"),
)


def verify_targets(get):
    for name, domain in TARGETS:
        project = get(name)
        domains = get(f"{name}/domains")
        if (
            not isinstance(project, dict)
            or project.get("name") != name
            or project.get("production_branch") != "main"
            or project.get("source")
            or not isinstance(domains, list)
            or not any(
                isinstance(row, dict) and row.get("name") == domain and row.get("status") == "active"
                for row in domains
            )
        ):
            raise SystemExit(f"Unexpected Pages target or inactive domain: {name}")
        print(f"Verified dedicated direct-upload Pages project: {name}")


def main():
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", account) or not token:
        raise SystemExit("Missing or invalid production Pages credentials")

    def get(path):
        request = urllib.request.Request(
            f"https://api.cloudflare.com/client/v4/accounts/{account}/pages/projects/{path}",
            headers={"Authorization": f"Bearer {token}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                payload = json.load(response)
        except (OSError, ValueError) as exc:
            raise SystemExit(f"Pages preflight failed for {path}: {type(exc).__name__}")
        if not isinstance(payload, dict) or payload.get("success") is not True or "result" not in payload:
            raise SystemExit(f"Pages preflight rejected {path}")
        return payload["result"]

    verify_targets(get)


if __name__ == "__main__":
    main()
