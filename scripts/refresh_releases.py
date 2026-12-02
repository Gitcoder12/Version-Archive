#!/usr/bin/env python3
"""Refresh complete public GitHub release snapshots for the Version Archive."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "data" / "software.json"
OUTPUT = ROOT / "data" / "releases"
TOKEN = os.environ.get("GITHUB_TOKEN", "")


def request_json(url: str):
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Version-Archive/1.0",
    }
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def fetch_all_releases(repository: str):
    releases = []
    page = 1
    while True:
        url = f"https://api.github.com/repos/{repository}/releases?per_page=100&page={page}"
        batch = request_json(url)
        if not isinstance(batch, list):
            raise ValueError(f"Unexpected API response for {repository}")
        releases.extend(batch)
        if len(batch) < 100:
            break
        page += 1
        time.sleep(0.15)
    return releases


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    updated, skipped = 0, []
    for item in catalogue:
        slug = item["slug"]
        repository = item["repository"]
        try:
            releases = fetch_all_releases(repository)
            target = OUTPUT / f"{slug}.json"
            target.write_text(
                json.dumps(
                    {
                        "software": item["name"],
                        "repository": repository,
                        "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "release_count": len(releases),
                        "releases": releases,
                    },
                    ensure_ascii=False,
                    indent=2,
                ) + "\n",
                encoding="utf-8",
            )
            print(f"UPDATED {repository}: {len(releases)} releases")
            updated += 1
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError) as exc:
            print(f"SKIPPED {repository}: {exc}")
            skipped.append(repository)
    print(f"Snapshot refresh complete: {updated} updated, {len(skipped)} skipped.")
    if skipped:
        print("Skipped repositories: " + ", ".join(skipped))


if __name__ == "__main__":
    main()
