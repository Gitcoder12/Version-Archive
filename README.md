# Version Archive

**A central archive of software versions, release histories, updates, and changelogs across the technology ecosystem.**

Version Archive helps developers explore how software evolves over time. Search a curated catalogue, inspect release tags and dates, compare versions, and open original release notes.

## Features

- Browse software across programming languages, operating systems, frameworks, databases, developer tools, AI, cloud and applications.
- Search by product name, category, or description.
- View recent releases, version tags, publication dates, and prerelease status.
- Open original release notes and source repositories.
- Lightweight static site — no backend or API key required.
- GitHub Pages deployment included.

## Data coverage

The initial catalogue uses public GitHub repositories and the GitHub Releases API. This is **not yet a complete history of every software product**: projects that publish releases elsewhere, use private distribution channels, or do not create GitHub Releases may have incomplete or unavailable records. Each entry links to its source so users can verify the data.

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
- [x] Live GitHub release history
- [x] Release-note links and prerelease labels
- [x] GitHub Pages deployment workflow
- [ ] Persistent historical snapshots
- [ ] Non-GitHub sources (official APIs and release feeds)
- [ ] Version-to-version comparison and change summaries
- [ ] Community-submitted software catalogue

## Contributing

Contributions are welcome. Please provide the official project website, canonical source repository, category, and a reliable release source. Avoid duplicate entries and unofficial mirrors.

## License

MIT. See [LICENSE](LICENSE).

---

*Version Archive is an independent community project and is not affiliated with the software projects listed here.*
