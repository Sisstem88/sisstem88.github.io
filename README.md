# Sisstem88 Suite Launcher

The organisation landing page and application launcher for **Sisstem88**, published at `https://sisstem88.github.io/`.

Built with zero build steps using plain HTML, CSS, and JavaScript in the `@sisstem88` Swiss-Grid Architectural System.

---

## Adding a New Application

You do not need to edit `index.html`, `styles.css`, or `app.js` when launching a new Sisstem88 project.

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
  "siteUrl": "https://sisstem88.github.io/MyApp/",
  "repo": "Sisstem88/MyApp",
  "releasesUrl": "https://github.com/Sisstem88/MyApp/releases"
}
```

2. **(Optional) Add an icon to `icons/<id>.svg`:**
   - Recommended canvas: `84x84` obsidian squircle SVG matching `icons/apogee.svg` and `icons/parallax.svg`.
   - If you omit `icon` (or the file is missing), the launcher automatically generates a monochrome monogram squircle from the app name.

3. **Dynamic features included automatically:**
   - **Category filter pills** are generated from unique `category` values in `projects.json`.
   - **Suite app count** in the hero strip updates automatically.
   - **Live version badge** checks `https://api.github.com/repos/<repo>/releases/latest` (cached in `sessionStorage`) and falls back silently to `version` from `projects.json`.

---

## Local Preview

Because the launcher loads `projects.json` via `fetch()`, serve the folder over a local HTTP server rather than opening `index.html` directly via `file://`:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
