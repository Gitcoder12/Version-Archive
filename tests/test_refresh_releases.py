"""Regression tests for scripts/refresh_releases.py and archive data integrity."""
from __future__ import annotations

import io
import json
import sys
import urllib.error
from email.message import Message
from pathlib import Path
from typing import Any
from unittest import mock

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import refresh_releases as rr


def test_real_catalogue_is_valid_and_alphabetical() -> None:
    catalogue = json.loads(rr.CATALOGUE.read_text(encoding="utf-8"))
    assert rr.validate_catalogue(catalogue) == []
    names = [item["name"] for item in catalogue]
    assert names == sorted(names, key=str.lower)


def test_real_snapshots_match_catalogue_schema() -> None:
    catalogue = json.loads(rr.CATALOGUE.read_text(encoding="utf-8"))
    valid_slugs = {item["slug"] for item in catalogue}
    snapshot_files = sorted(rr.OUTPUT.glob("*.json"))
    assert snapshot_files, "Expected release snapshot files in data/releases/"

    for path in snapshot_files:
        assert path.stem in valid_slugs, f"Orphan snapshot file: {path.name}"
        data = json.loads(path.read_text(encoding="utf-8"))
        assert isinstance(data, dict)
        assert isinstance(data.get("software"), str) and data["software"]
        assert isinstance(data.get("repository"), str) and data["repository"]
        assert isinstance(data.get("fetched_at"), str) and data["fetched_at"]
        assert isinstance(data.get("releases"), list)
        assert data.get("release_count") == len(data["releases"])


def test_validate_catalogue_rejects_bad_entries() -> None:
    assert rr.validate_catalogue([])
    bad = [
        {
            "name": "Evil",
            "slug": "../escape",
            "category": "Tools",
            "description": "Path traversal attempt",
            "repository": "invalid repo name",
            "website": "javascript:alert(1)",
            "releasesUrl": "ftp://example.com/releases",
        },
        {
            "name": "Dup1",
            "slug": "dup",
            "category": "Tools",
            "description": "First",
            "repository": "owner/repo",
            "website": "https://example.com",
            "releasesUrl": "https://github.com/owner/repo/releases",
        },
        {
            "name": "Dup2",
            "slug": "dup",
            "category": "Tools",
            "description": "Second",
            "repository": "",
            "website": "https://example.com",
            "releasesUrl": "https://example.com/releases",
        },
    ]
    errors = rr.validate_catalogue(bad)
    joined = "\n".join(errors)
    assert "invalid slug" in joined
    assert "invalid GitHub repository" in joined
    assert "invalid URL for 'website'" in joined
    assert "invalid URL for 'releasesUrl'" in joined
    assert "duplicate slug" in joined


def test_fetch_all_releases_paginates_and_validates_types() -> None:
    page1 = [{"id": i, "tag_name": f"v1.0.{i}"} for i in range(100)]
    page2 = [{"id": 100, "tag_name": "v0.9.0"}]

    with mock.patch.object(rr, "request_json", side_effect=[page1, page2]) as mocked:
        result = rr.fetch_all_releases("owner/repo", page_delay=0)

    assert len(result) == 101
    assert mocked.call_count == 2

    with (
        mock.patch.object(rr, "request_json", return_value={"message": "not a list"}),
        pytest.raises(TypeError),
    ):
        rr.fetch_all_releases("owner/repo", page_delay=0)

    with pytest.raises(ValueError):
        rr.fetch_all_releases("not-a-valid-repo", page_delay=0)


def test_request_json_retries_transient_http_error_and_reads_env_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GITHUB_TOKEN", "test-token-value")
    captured_headers: list[dict[str, str]] = []

    class FakeResponse:
        def __enter__(self) -> io.StringIO:
            return io.StringIO('[{"id": 1}]')

        def __exit__(self, *args: object) -> None:
            return None

    headers = Message()
    err = urllib.error.HTTPError(
        url="https://api.github.com/repos/a/b/releases",
        code=503,
        msg="Service Unavailable",
        hdrs=headers,
        fp=io.BytesIO(b""),
    )

    calls = 0

    def fake_urlopen(req: Any, timeout: int = 30) -> Any:
        nonlocal calls
        calls += 1
        captured_headers.append(dict(req.header_items()))
        if calls == 1:
            raise err
        return FakeResponse()

    with (
        mock.patch("refresh_releases.urllib.request.urlopen", side_effect=fake_urlopen),
        mock.patch("refresh_releases.time.sleep"),
    ):
        payload = rr.request_json("https://api.github.com/repos/a/b/releases", backoff_seconds=0)

    assert payload == [{"id": 1}]
    assert calls == 2
    assert captured_headers[0].get("Authorization") == "Bearer test-token-value"


def test_refresh_catalogue_skips_unchanged_and_external(tmp_path: Path) -> None:
    catalogue_file = tmp_path / "software.json"
    output_dir = tmp_path / "releases"
    catalogue_file.write_text(
        json.dumps(
            [
                {
                    "name": "Alpha",
                    "slug": "alpha",
                    "category": "Tools",
                    "description": "Alpha tool",
                    "repository": "org/alpha",
                    "website": "https://alpha.example",
                    "releasesUrl": "https://github.com/org/alpha/releases",
                },
                {
                    "name": "ExternalApp",
                    "slug": "external-app",
                    "category": "OS",
                    "description": "Published outside GitHub",
                    "repository": "",
                    "website": "https://external.example",
                    "releasesUrl": "https://releases.external.example/",
                },
            ],
        ),
        encoding="utf-8",
    )

    releases = [{"id": 42, "tag_name": "v1.0.0"}]
    with mock.patch.object(rr, "fetch_all_releases", return_value=releases) as mocked_fetch:
        exit_code = rr.refresh_catalogue(catalogue_file, output_dir)
        assert exit_code == 0
        mocked_fetch.assert_called_once_with("org/alpha")

        snapshot_path = output_dir / "alpha.json"
        assert snapshot_path.exists()
        assert not (output_dir / "external-app.json").exists()
        first_content = snapshot_path.read_text(encoding="utf-8")

        # Second run with identical releases should not rewrite fetched_at
        with mock.patch("refresh_releases.time.strftime", return_value="2099-01-01T00:00:00Z"):
            exit_code_2 = rr.refresh_catalogue(catalogue_file, output_dir)
        assert exit_code_2 == 0
        assert snapshot_path.read_text(encoding="utf-8") == first_content


def test_refresh_catalogue_returns_nonzero_when_all_github_fetches_fail(tmp_path: Path) -> None:
    catalogue_file = tmp_path / "software.json"
    output_dir = tmp_path / "releases"
    catalogue_file.write_text(
        json.dumps(
            [
                {
                    "name": "Broken",
                    "slug": "broken",
                    "category": "Tools",
                    "description": "Failing repo",
                    "repository": "org/broken",
                    "website": "https://broken.example",
                    "releasesUrl": "https://github.com/org/broken/releases",
                },
            ],
        ),
        encoding="utf-8",
    )

    with mock.patch.object(rr, "fetch_all_releases", side_effect=TimeoutError("network down")):
        assert rr.refresh_catalogue(catalogue_file, output_dir) == 1
