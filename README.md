# Hongyu Qu · Academic Homepage

Live site: [quhongyu.github.io](https://quhongyu.github.io/)

Static academic homepage built with HTML, CSS and JavaScript. It includes biography, research interests, scrollable news, publications, honors, education, research experience and academic service.

## Update the website

- Edit `index.template.html` for biography, research interests, honors and experiences.
- Edit `content/publications.json` for publications, author contribution markers, categories and project roles.
- Edit `content/profile.json` for news and academic service.
- Google Scholar totals and per-paper counts in `content/scholar.json` are refreshed automatically.
- Add publication figures to `Figures/`.
- Edit `assets/style.css` and `assets/main.js` for appearance and interactions.

With Node.js installed, run:

```sh
npm run build
npm run check
npm run dev
```

Preview at http://127.0.0.1:4173. After editing, commit the regenerated `index.html` together with the source changes.

GitHub Pages serves the `main` branch root. The tracked `.nojekyll` file keeps the site buildless; no Ruby, Jekyll or npm dependencies are needed. Displaying the saved citation snapshot needs no API key; automatic cloud updates use a private repository secret.

The page selects first-author, co-first-author and Project Leader contributions. Set `selected: true` to include a collaboration in All and its listed topics without changing authorship. Other MLLM collaborations appear under MLLM and All. An optional `titleUrl` links the title to a separate record while `url` remains the paper link. The full publication records remain in `content/publications.json`.

Publications are ordered as accepted first-author papers, accepted co-first-author papers, first-author arXiv papers, then other retained coauthored work, with newer years first within each group. Empty `topics` arrays keep selected papers visible only under All. Set `esiHighlyCited: true` to add the ESI Highly Cited Paper label.

The original website is retained on the backup branch [backup/homepage-before-redesign-2026-11-26](https://github.com/quhongyu/quhongyu.github.io/tree/backup/homepage-before-redesign-2026-11-26).

## Automatic citation updates

Every displayed publication, including arXiv preprints, has a Google Scholar citation badge. Positive counts link to the citing papers; a genuine zero links to the paper's Scholar record. The total and last successful check date remain in the authorship legend.

The `Update Google Scholar citations` GitHub Actions workflow runs daily at approximately 10:17 China/Singapore time, and can also be run manually from the Actions tab. It reads the same Google Scholar profile through the [SerpApi Scholar Author API](https://serpapi.com/google-scholar-author-api), updates the snapshot, rebuilds and checks the page, commits changed data and HTML, and explicitly requests a GitHub Pages build. Direct Scholar access returned HTTP 403 on the GitHub-hosted runner during setup; the API keeps the Google Scholar counting methodology. This is a daily snapshot, not a live request on each visitor's browser; indexing and scheduling can add delays. GitHub can disable scheduled workflows after 60 days of repository inactivity; re-enable the workflow in Actions if necessary.

To enable automatic cloud refresh, add your SerpApi key as the repository Actions secret `SERPAPI_KEY` under **Settings → Secrets and variables → Actions → New repository secret**, then run **Actions → Update Google Scholar citations → Run workflow**. Until the secret is configured, the workflow shows a setup warning and keeps the verified snapshot. Check your SerpApi plan and quota; one author-profile request is made per daily update. The key is sent only to SerpApi by the updater and is never written into the generated page or citation JSON. Do not commit it or paste it into a chat.

Run `npm run citations`, `npm run build` and `npm run check` to refresh locally. When `SERPAPI_KEY` is absent, the local script can fetch the public Scholar page directly if it is accessible on your network. `npm run test:citations` checks both parsers and failure handling. `node scripts/update-citations.mjs --html /path/to/profile.html` uses a previously fetched profile for an offline check.

Papers initially match by their complete normalized titles. Later updates prefer the stored Scholar publication ID so a Scholar title change does not lose its count. If a new paper has a different indexed title, add `scholarAliases: ["Exact title on Google Scholar"]` or `scholarId: "X6-IzF4AAAAJ:paper-id"` to its publication record. No fuzzy title matching is used. An unmatched entry keeps its previous count and date; a paper without any verified count gets a Scholar citation-search link rather than an invented zero. A blocked, malformed or incomplete profile leaves the previous snapshot intact and fails the workflow visibly.

## Attribution

Layout adapted from Binqian Xu’s homepage and AcadHomepage. See `LICENSE` for the retained MIT license.
