# Version Archive

<!-- BOOK-NAV-START -->
## Contents

| Chapter | Type |
|---|---|
| 01 · [Features](#features) | Chapter |
| 02 · [Data coverage](#data-coverage) | Chapter |
| 03 · [Run locally](#run-locally) | Chapter |
| 04 · [Add software](#add-software) | Chapter |
| 05 · [Roadmap](#roadmap) | Chapter |
| 06 · [Contributing](#contributing) | Chapter |
| 07 · [License](#license) | Chapter |
<!-- BOOK-NAV-END -->

---


**A central archive of software versions, release histories, updates, and changelogs across the technology ecosystem.**

Version Archive helps developers explore how software evolves over time. Search a curated catalogue, inspect release tags and dates, compare versions, and open original release notes.

## Features

- Browse software across programming languages, operating systems, frameworks, databases, developer tools, AI, cloud and applications.
- Search by product name, category, or description.
- Browse paginated public GitHub release history (100 releases per page).\n- View version tags, publication dates, prerelease status, and original notes.\n- Compare two releases side by side using transparent release-note keyword grouping.
- Open original release notes and source repositories.
- Lightweight static site — no backend or API key required.
- GitHub Pages deployment included.\n- Weekly automated snapshots of complete public GitHub release histories.

## Data coverage

The initial catalogue uses public GitHub repositories and the GitHub Releases API. A scheduled GitHub Actions workflow snapshots all paginated public GitHub releases once a week into `data/releases/`; run it manually from the Actions tab to refresh on demand. This is **not yet a complete history of every software product**: projects that publish releases elsewhere, use private distribution channels, or do not create GitHub Releases may have incomplete or unavailable records. Each entry links to its source so users can verify the data.

## Run locally

Because the site uses browser JavaScript modules and local JSON, serve the repository with any static HTTP server:

```bash
python -m http.server 8000
```

Open http://localhost:8000.

## Add software

Edit `data/software.json` and add an entry:

```json
{
  "name": "Example",
  "slug": "example",
  "category": "Developer Tools",
  "description": "Short product description.",
  "repository": "owner/repository",
  "website": "https://example.com",
  "releasesUrl": "https://github.com/owner/repository/releases"
}
```

Use the canonical upstream repository. The `repository` field powers release retrieval through GitHub's public API.

## Roadmap

- [x] Curated software catalogue
- [x] Search and category filters
- [x] Paginated GitHub release history (load older releases on demand)\n- [x] Release-note comparison with breaking-change, feature, fix and security keyword groups
- [x] Release-note links and prerelease labels
- [x] GitHub Pages deployment workflow
- [x] Weekly automated historical release snapshots
- [ ] Non-GitHub sources (official APIs and release feeds)
- [ ] Source-code diffs and semantically validated change summaries
- [ ] Community-submitted software catalogue

## Contributing

Contributions are welcome. Please provide the official project website, canonical source repository, category, and a reliable release source. Avoid duplicate entries and unofficial mirrors.

## License

MIT. See [LICENSE](LICENSE).

---

*Version Archive is an independent community project and is not affiliated with the software projects listed here.*
