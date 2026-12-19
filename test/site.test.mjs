import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('sisstem88.github.io static site audit checks', () => {
  it('uses self-hosted fonts and zero external Google Fonts or GitHub API client fetches', async () => {
    const [html, css, appJs] = await Promise.all([
      fs.readFile(path.join(ROOT, 'index.html'), 'utf8'),
      fs.readFile(path.join(ROOT, 'styles.css'), 'utf8'),
      fs.readFile(path.join(ROOT, 'app.js'), 'utf8'),
    ]);

    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.doesNotMatch(css, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.doesNotMatch(appJs, /api\.github\.com/);
    assert.match(css, /@font-face[\s\S]*fonts\/inter-400\.woff2/);
    assert.match(css, /@font-face[\s\S]*fonts\/jetbrains-mono-400\.woff2/);
    assert.match(css, /@font-face[\s\S]*fonts\/space-grotesk-700\.woff2/);

    for (const fontFile of ['inter-400.woff2', 'jetbrains-mono-400.woff2', 'space-grotesk-700.woff2']) {
      const st = await fs.stat(path.join(ROOT, 'fonts', fontFile));
      assert.ok(st.size > 5000, `${fontFile} should be non-empty`);
    }
  });

  it('pre-renders static project cards, social cards, accessible headings, and native button', async () => {
    const [html, appJs, projects] = await Promise.all([
      fs.readFile(path.join(ROOT, 'index.html'), 'utf8'),
      fs.readFile(path.join(ROOT, 'app.js'), 'utf8'),
      fs.readFile(path.join(ROOT, 'projects.json'), 'utf8').then(JSON.parse),
    ]);

    assert.ok(projects.projects.length === 3);
    for (const p of projects.projects) {
      assert.match(html, new RegExp(`data-project-id="${p.id}"`));
      const previewPath = path.join(ROOT, p.preview.replace(/^\.\//, ''));
      const st = await fs.stat(previewPath);
      assert.ok(st.size > 10000, `Preview image ${p.preview} should exist`);
    }

    assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
    assert.match(html, /<meta property="og:image" content="https:\/\/sisstem88\.github\.io\/og-image\.png" \/>/);
    assert.ok((await fs.stat(path.join(ROOT, 'og-image.png'))).size > 10000);

    assert.match(html, /<button type="button"\s+id="ss88-iso-trigger"/);
    assert.doesNotMatch(html, /<div id="ss88-iso-trigger"/);
    assert.doesNotMatch(appJs, /mouseenter/);
    assert.match(html, /id="launcher-controls" class="launcher-controls" hidden/);
    assert.match(html, /OPEN SOURCE \(GPLv3 \/ MIT\)/);
    assert.match(html, /Built by someone who uses them every day/);
    assert.match(html, /Site source/);
    assert.match(html, /sisstem88@gmail\.com/);
  });
});
