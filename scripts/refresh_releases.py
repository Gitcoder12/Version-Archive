#!/usr/bin/env python3
"""Refresh complete public GitHub release snapshots for the Version Archive."""
from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "data" / "software.json"
OUTPUT = ROOT / "data" / "releases"

SLUG_RE = re.compile(r"^[a-z0-9-]+$")
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
RETRYABLE_HTTP_STATUS = frozenset({429, 500, 502, 503, 504})
REQUIRED_STR_FIELDS = ("name", "slug", "category", "description", "website", "releasesUrl")


def is_valid_http_url(url: str) -> bool:
    """Return True if url is an http(s) URL with a non-empty host."""
    parsed = urllib.parse.urlparse(url)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def validate_catalogue(catalogue: Any) -> list[str]:
    """Validate software catalogue entries and return a list of human-readable errors."""
    errors: list[str] = []
    if not isinstance(catalogue, list) or not catalogue:
        return ["Catalogue must be a non-empty JSON array."]

    seen_slugs: set[str] = set()
    for index, item in enumerate(catalogue):
        prefix = f"Entry #{index}"
        if not isinstance(item, dict):
            errors.append(f"{prefix}: expected a JSON object.")
            continue

        name = item.get("name")
        if isinstance(name, str) and name.strip():
            prefix = f"Entry #{index} ({name})"

        for field in REQUIRED_STR_FIELDS:
            val = item.get(field)
            if not isinstance(val, str) or not val.strip():
                errors.append(f"{prefix}: missing or empty '{field}'.")

        slug = item.get("slug")
        if isinstance(slug, str):
            if not SLUG_RE.fullmatch(slug):
                errors.append(f"{prefix}: invalid slug '{slug}' (expected lowercase letters, digits, hyphens).")
            elif slug in seen_slugs:
                errors.append(f"{prefix}: duplicate slug '{slug}'.")
            else:
                seen_slugs.add(slug)

        repo = item.get("repository", "")
        if not isinstance(repo, str):
            errors.append(f"{prefix}: 'repository' must be a string.")
        elif repo and not REPO_RE.fullmatch(repo):
            errors.append(f"{prefix}: invalid GitHub repository '{repo}' (expected 'owner/repo').")

        for url_field in ("website", "releasesUrl"):
            url_val = item.get(url_field)
            if isinstance(url_val, str) and url_val.strip() and not is_valid_http_url(url_val.strip()):
                errors.append(f"{prefix}: invalid URL for '{url_field}': {url_val!r}.")

    return errors


def request_json(
    url: str,
    *,
    token: str | None = None,
    timeout: int = 30,
    max_retries: int = 2,
    backoff_seconds: float = 1.0,
) -> Any:
    """Fetch JSON from the GitHub API with bounded retry on transient failures."""
    resolved_token = os.environ.get("GITHUB_TOKEN", "") if token is None else token
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Version-Archive/1.0",
    }
    if resolved_token:
        headers["Authorization"] = f"Bearer {resolved_token}"

    attempt = 0
    while True:
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if exc.code in RETRYABLE_HTTP_STATUS and attempt < max_retries:
                attempt += 1
                retry_after = exc.headers.get("Retry-After") if exc.headers else None
                delay = backoff_seconds * attempt
                if retry_after and retry_after.isdigit():
                    delay = min(float(retry_after), 30.0)
                time.sleep(delay)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, http.client.HTTPException, OSError):
            if attempt < max_retries:
                attempt += 1
                time.sleep(backoff_seconds * attempt)
                continue
            raise


def fetch_all_releases(
    repository: str,
    *,
    token: str | None = None,
    page_delay: float = 0.15,
) -> list[dict[str, Any]]:
    """Fetch all paginated public GitHub releases for owner/repo."""
    if not REPO_RE.fullmatch(repository):
        raise ValueError(f"Invalid GitHub repository format: {repository!r}")

    releases: list[dict[str, Any]] = []
    page = 1
    while True:
        url = f"https://api.github.com/repos/{repository}/releases?per_page=100&page={page}"
        batch = request_json(url, token=token)
        if not isinstance(batch, list):
            raise TypeError(f"Unexpected API response for {repository}: expected list, got {type(batch).__name__}")
        releases.extend(batch)
        if len(batch) < 100:
            break
        page += 1
        if page_delay > 0:
            time.sleep(page_delay)
    return releases


def snapshot_unchanged(
    target: Path,
    *,
    software: str,
    repository: str,
    releases: list[dict[str, Any]],
) -> bool:
    """Return True if an existing snapshot already contains the same release data."""
    if not target.exists():
        return False
    try:
        existing = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return (
        isinstance(existing, dict)
        and existing.get("software") == software
        and existing.get("repository") == repository
        and existing.get("release_count") == len(releases)
        and existing.get("releases") == releases
    )


def write_json_atomic(target: Path, payload: dict[str, Any]) -> None:
    """Atomically write formatted JSON to target path."""
    target.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    fd, tmp_path = tempfile.mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(serialized)
        os.replace(tmp_path, target)
    except BaseException:
        Path(tmp_path).unlink(missing_ok=True)
        raise


def refresh_catalogue(
    catalogue_path: Path = CATALOGUE,
    output_dir: Path = OUTPUT,
    *,
    validate_only: bool = False,
) -> int:
    """Validate and optionally refresh release snapshots for the software catalogue."""
    try:
        catalogue = json.loads(catalogue_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print(f"ERROR: Could not read catalogue {catalogue_path}: {exc}", file=sys.stderr)
        return 1

    errors = validate_catalogue(catalogue)
    if errors:
        print("Catalogue validation failed:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1

    if validate_only:
        print(f"Catalogue valid: {len(catalogue)} software entries checked.")
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    updated = 0
    unchanged = 0
    external = 0
    skipped: list[str] = []

    for item in catalogue:
        slug: str = item["slug"]
        repository: str = item.get("repository", "").strip()
        if not repository:
            print(f"EXTERNAL {slug}: no GitHub repository configured (skipping API fetch)")
            external += 1
            continue

        try:
            releases = fetch_all_releases(repository)
            target = output_dir / f"{slug}.json"
            if snapshot_unchanged(
                target,
                software=item["name"],
                repository=repository,
                releases=releases,
            ):
                print(f"UNCHANGED {repository}: {len(releases)} releases")
                unchanged += 1
                continue

            write_json_atomic(
                target,
                {
                    "software": item["name"],
                    "repository": repository,
                    "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "release_count": len(releases),
                    "releases": releases,
                },
            )
            print(f"UPDATED {repository}: {len(releases)} releases")
            updated += 1
        except (
            urllib.error.HTTPError,
            urllib.error.URLError,
            TimeoutError,
            http.client.HTTPException,
            OSError,
            ValueError,
            TypeError,
        ) as exc:
            print(f"SKIPPED {repository}: {exc}")
            skipped.append(repository)

    print(
        f"Snapshot refresh complete: {updated} updated, {unchanged} unchanged, "
        f"{external} external-only, {len(skipped)} skipped.",
    )
    if skipped:
        print("Skipped repositories: " + ", ".join(skipped))

    attempted = updated + unchanged + len(skipped)
    if attempted > 0 and updated == 0 and unchanged == 0:
        print("ERROR: All GitHub release refreshes failed.", file=sys.stderr)
        return 1
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments."""
    parser = argparse.ArgumentParser(
        description="Refresh complete public GitHub release snapshots for Version Archive.",
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate data/software.json without calling the GitHub API.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint."""
    args = parse_args(argv)
    return refresh_catalogue(validate_only=args.validate_only)


if __name__ == "__main__":
    raise SystemExit(main())
