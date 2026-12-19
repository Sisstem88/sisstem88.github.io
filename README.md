# Sisstem88 Suite Launcher

The organisation landing page and application launcher for **Sisstem88**, published at `https://sisstem88.github.io/`.

Built with zero build steps using plain HTML, CSS, and JavaScript in the `@sisstem88` Swiss-Grid Architectural System.

---

## Adding or Updating an Application

When adding a new Sisstem88 project, update **both** [`projects.json`](projects.json) and the pre-rendered static fallback markup in [`index.html`](index.html) so crawlers, no-JS visitors, and instant first paint match the manifest:

1. **Add an entry to [`projects.json`](projects.json):**

```json
{
  "id": "my-app",
  "name": "My App",
  "tagline": "Short description of what the tool does and why it is local-first.",
  "category": "Utilities",
  "status": "Active",
  "version": "v0.1.0",
  "licence": "GPLv3",
  "platforms": ["macOS", "Windows", "Linux"],
  "icon": "./icons/my-app.svg",
  "preview": "./assets/my-app-preview.png",
  "siteUrl": "https://sisstem88.github.io/MyApp/",
  "repo": "Sisstem88/MyApp",
  "releasesUrl": "https://github.com/Sisstem88/MyApp/releases"
}
```

2. **Add the matching static card and update `#suite-count-pill` in [`index.html`](index.html):**
   - Add an `<article class="app-card" data-project-id="<id>">` inside `#launcher-grid` matching the `projects.json` fields (`version`, `licence`, `status`, `tagline`, `platforms`, `siteUrl`, `releasesUrl`, `icon`, `preview`).
   - Update `<span class="meta-pill" id="suite-count-pill">` (e.g. `03 APPS` -> `04 APPS`).

3. **Add icon and preview assets:**
   - Recommended icon: `84x84` obsidian squircle SVG at `icons/<id>.svg` matching `icons/apogee.svg` and `icons/parallax.svg`. If omitted or missing at runtime, `app.js` generates a monochrome monogram squircle from the app name.
   - Preview screenshot: `1440x900` image at `assets/<id>-preview.png`.

4. **Dynamic behaviour & automated version sync:**
   - **Search & category filters (`#launcher-controls`):** remain `hidden` (and the `/` focus shortcut inactive) until the suite reaches **8+ apps**, then appear automatically with category pills generated from unique `category` values in `projects.json`.
   - **Suite app count:** `#suite-count-pill` stays synced with `projects.json` at runtime.
   - **Release version sync (`.github/workflows/sync-versions.yml`):** runs weekly on schedule (or via `workflow_dispatch`) to check GitHub Releases server-side instead of making browser-side `api.github.com` requests. When a release tag changes, it updates both `projects.json` and the `<span class="version-pill" data-version-for="...">` tags in `index.html`, commits the update, and triggers `pages.yml`.

---

## Local Preview & Tests

Because the launcher loads `projects.json` via `fetch()`, serve the folder over a local HTTP server rather than opening `index.html` directly via `file://`:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

Run the static site verification suite with Node.js (v22+):

```bash
node --test test/site.test.mjs
```
