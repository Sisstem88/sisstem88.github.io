import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function decodeHtmlEntities(str) {
  return str
    .replace(/&mdash;/g, '\u2014')
    .replace(/&middot;/g, '\u00B7')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createMockDom({ reducedMotion = false, projects = [] } = {}) {
  class MockElement {
    constructor(tagName = 'div') {
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this._className = '';
      this.classList = {
        _set: new Set(),
        add: (...names) => names.forEach((n) => this.classList._set.add(n)),
        remove: (...names) => names.forEach((n) => this.classList._set.delete(n)),
        toggle: (name, force) => {
          if (force === true) {
            this.classList._set.add(name);
            return true;
          }
          if (force === false) {
            this.classList._set.delete(name);
            return false;
          }
          if (this.classList._set.has(name)) {
            this.classList._set.delete(name);
            return false;
          }
          this.classList._set.add(name);
          return true;
        },
        contains: (name) => this.classList._set.has(name),
      };
      this.dataset = {};
      this.attributes = new Map();
      this.children = [];
      this.childNodes = this.children;
      this.listeners = new Map();
      this._textContent = '';
      this._innerHTML = '';
      this.innerHTMLClearedCount = 0;
      this.hidden = false;
      this.disabled = false;
      this.focused = false;
      this.value = '';
    }

    set className(val) {
      this._className = String(val);
      this.classList._set = new Set(this._className.split(/\s+/).filter(Boolean));
    }

    get className() {
      return Array.from(this.classList._set).join(' ');
    }

    set innerHTML(val) {
      if (val === '') this.innerHTMLClearedCount += 1;
      this._innerHTML = val;
      this.children.length = 0;
    }

    get innerHTML() {
      return this._innerHTML;
    }

    set textContent(val) {
      this._textContent = String(val);
    }

    get textContent() {
      if (this._textContent) return this._textContent;
      return this.children.map((c) => c.textContent).join('');
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value));
      if (name === 'href') this.href = String(value);
      if (name === 'src') this.src = String(value);
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[key] = String(value);
      }
    }

    getAttribute(name) {
      if (name === 'href' && this.href !== undefined) return this.href;
      if (name === 'src' && this.src !== undefined) return this.src;
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    hasAttribute(name) {
      return this.attributes.has(name);
    }

    removeAttribute(name) {
      this.attributes.delete(name);
    }

    appendChild(child) {
      this.children.push(child);
      return child;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    focus() {
      this.focused = true;
      documentObj.activeElement = this;
    }

    matchesSingle(selector) {
      if (selector.startsWith('.')) {
        return this.classList.contains(selector.slice(1));
      }
      if (selector.startsWith('#')) {
        return this.id === selector.slice(1);
      }
      if (selector.includes(':last-child')) {
        const tag = selector.split(':')[0];
        return this.tagName === tag.toUpperCase();
      }
      return this.tagName === selector.toUpperCase();
    }

    querySelectorAll(selector) {
      const parts = selector.trim().split(/\s+/);
      const results = [];
      const walk = (node, depthParts) => {
        for (const child of node.children) {
          const matchedHere = child.matchesSingle(depthParts[0]);
          if (matchedHere && depthParts.length === 1) {
            results.push(child);
          }
          walk(child, matchedHere && depthParts.length > 1 ? depthParts.slice(1) : depthParts);
        }
      };
      walk(this, parts);
      return results;
    }

    querySelector(selector) {
      const list = this.querySelectorAll(selector);
      return list[0] || null;
    }
  }

  function makeStaticCard(project, index) {
    const card = new MockElement('article');
    card.className = 'app-card';
    card.dataset.projectId = project.id;

    const icon = new MockElement('img');
    icon.className = 'card-icon';
    icon.src = project.icon;
    card.appendChild(icon);

    const badges = new MockElement('div');
    badges.className = 'card-badges';
    const statusPill = new MockElement('span');
    statusPill.className = 'status-pill';
    statusPill.dataset.status = project.status.toLowerCase().includes('beta') || project.status.toLowerCase().includes('early')
      ? 'beta'
      : 'active';
    const statusDot = new MockElement('span');
    statusDot.className = 'status-dot';
    const statusText = new MockElement('span');
    statusText.textContent = project.status;
    statusPill.appendChild(statusDot);
    statusPill.appendChild(statusText);
    badges.appendChild(statusPill);

    if (project.version) {
      const versionPill = new MockElement('span');
      versionPill.className = 'version-pill';
      versionPill.dataset.versionFor = project.id;
      versionPill.textContent = project.version;
      badges.appendChild(versionPill);
    }
    card.appendChild(badges);

    if (project.preview) {
      const previewWrap = new MockElement('a');
      previewWrap.className = 'card-preview';
      const previewImg = new MockElement('img');
      previewImg.src = project.preview;
      previewWrap.appendChild(previewImg);
      card.appendChild(previewWrap);
    }

    const eyebrow = new MockElement('p');
    eyebrow.className = 'card-eyebrow';
    eyebrow.textContent = `${String(index + 1).padStart(2, '0')} \u00B7 ${project.category} \u00B7 ${project.licence}`;
    card.appendChild(eyebrow);

    const title = new MockElement('h3');
    title.className = 'card-title';
    title.textContent = project.name;
    card.appendChild(title);

    const desc = new MockElement('p');
    desc.className = 'card-description';
    desc.textContent = project.tagline;
    card.appendChild(desc);

    const platList = new MockElement('ul');
    platList.className = 'platform-list';
    for (const p of project.platforms || []) {
      const chip = new MockElement('li');
      chip.className = 'platform-chip';
      chip.textContent = p;
      platList.appendChild(chip);
    }
    card.appendChild(platList);

    const actions = new MockElement('div');
    actions.className = 'card-actions';
    const primary = new MockElement('a');
    primary.className = 'btn-primary';
    primary.href = project.siteUrl || '#';
    actions.appendChild(primary);

    const sec = new MockElement('div');
    sec.className = 'card-secondary-links';
    if (project.releasesUrl) {
      const rel = new MockElement('a');
      rel.className = 'secondary-link';
      rel.href = project.releasesUrl;
      sec.appendChild(rel);
    }
    if (project.repo && project.siteUrl) {
      const src = new MockElement('a');
      src.className = 'secondary-link';
      src.href = `https://github.com/${project.repo}`;
      sec.appendChild(src);
    }
    actions.appendChild(sec);
    card.appendChild(actions);
    return card;
  }

  const gridEl = new MockElement('div');
  gridEl.id = 'launcher-grid';
  projects.forEach((p, i) => gridEl.appendChild(makeStaticCard(p, i)));

  const controlsEl = new MockElement('div');
  controlsEl.id = 'launcher-controls';
  controlsEl.hidden = true;

  const filtersEl = new MockElement('div');
  filtersEl.id = 'category-filters';

  const searchInput = new MockElement('input');
  searchInput.id = 'app-search';

  const countPillEl = new MockElement('span');
  countPillEl.id = 'suite-count-pill';
  countPillEl.textContent = `${String(projects.length).padStart(2, '0')} ${projects.length === 1 ? 'APP' : 'APPS'}`;

  const isoTrigger = new MockElement('button');
  isoTrigger.id = 'ss88-iso-trigger';
  isoTrigger.setAttribute(
    'aria-label',
    'SISSTEM88 monogram — hover or tap to inspect geometric layers in exploded isometric view'
  );
  isoTrigger.setAttribute('aria-pressed', 'false');

  const elementsById = {
    'launcher-grid': gridEl,
    'launcher-controls': controlsEl,
    'category-filters': filtersEl,
    'app-search': searchInput,
    'suite-count-pill': countPillEl,
    'ss88-iso-trigger': isoTrigger,
  };

  const docListeners = new Map();
  const documentObj = {
    activeElement: null,
    getElementById: (id) => elementsById[id] || null,
    querySelectorAll: () => [],
    createElement: (tag) => new MockElement(tag),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    dispatchEvent: (type, eventObj) => {
      for (const fn of docListeners.get(type) || []) {
        fn(eventObj);
      }
    },
  };

  const mqlListeners = [];
  const mql = {
    matches: reducedMotion,
    addEventListener: (type, fn) => {
      if (type === 'change') mqlListeners.push(fn);
    },
    setMatches: (next) => {
      mql.matches = next;
      for (const fn of mqlListeners) fn({ matches: next });
    },
  };

  const windowObj = {
    matchMedia: () => mql,
  };

  return {
    windowObj,
    documentObj,
    mql,
    elements: elementsById,
  };
}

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

  it('matches every project in projects.json with its static card in index.html and assets on disk', async () => {
    const [html, projects] = await Promise.all([
      fs.readFile(path.join(ROOT, 'index.html'), 'utf8'),
      fs.readFile(path.join(ROOT, 'projects.json'), 'utf8').then(JSON.parse),
    ]);

    assert.ok(Array.isArray(projects.projects));
    assert.ok(projects.projects.length >= 3, 'Expected at least 3 projects in projects.json');

    const expectedCountLabel = `${String(projects.projects.length).padStart(2, '0')} ${projects.projects.length === 1 ? 'APP' : 'APPS'}`;
    const countPillMatch = html.match(/<span class="meta-pill" id="suite-count-pill">([^<]+)<\/span>/);
    assert.ok(countPillMatch, 'Expected #suite-count-pill in index.html');
    assert.equal(countPillMatch[1].trim(), expectedCountLabel);

    const cardMatches = Array.from(html.matchAll(/<article class="app-card" data-project-id="([^"]+)">([\s\S]*?)<\/article>/g));
    assert.equal(cardMatches.length, projects.projects.length, 'Static card count should match projects.json');

    for (let i = 0; i < projects.projects.length; i++) {
      const p = projects.projects[i];
      const cardId = cardMatches[i][1];
      const cardHtml = cardMatches[i][2];
      assert.equal(cardId, p.id, `Card ${i} id should match projects.json order`);

      const versionMatch = cardHtml.match(
        new RegExp(`<span class="version-pill" data-version-for="${escapeRegex(p.id)}">([^<]+)<\\/span>`)
      );
      assert.ok(versionMatch, `Card ${p.id} should contain version pill`);
      assert.equal(decodeHtmlEntities(versionMatch[1].trim()), p.version);

      const eyebrowMatch = cardHtml.match(/<p class="card-eyebrow">([^<]+)<\/p>/);
      assert.ok(eyebrowMatch, `Card ${p.id} should contain eyebrow`);
      const expectedEyebrow = `${String(i + 1).padStart(2, '0')} \u00B7 ${p.category} \u00B7 ${p.licence}`;
      assert.equal(decodeHtmlEntities(eyebrowMatch[1].trim()), expectedEyebrow);

      const statusMatch = cardHtml.match(/<span class="status-pill"[^>]*><span class="status-dot"[^>]*><\/span><span>([^<]+)<\/span><\/span>/);
      assert.ok(statusMatch, `Card ${p.id} should contain status pill`);
      assert.equal(decodeHtmlEntities(statusMatch[1].trim()), p.status);

      const descMatch = cardHtml.match(/<p class="card-description">([^<]+)<\/p>/);
      assert.ok(descMatch, `Card ${p.id} should contain description`);
      assert.equal(decodeHtmlEntities(descMatch[1].trim()), p.tagline);

      const platformMatches = Array.from(cardHtml.matchAll(/<li class="platform-chip">([^<]+)<\/li>/g))
        .map((m) => decodeHtmlEntities(m[1].trim()));
      assert.deepEqual(platformMatches, p.platforms);

      assert.match(
        cardHtml,
        new RegExp(`<a href="${escapeRegex(p.siteUrl)}"[^>]*class="btn-primary"`),
        `Card ${p.id} primary button should link to siteUrl`
      );
      assert.match(
        cardHtml,
        new RegExp(`<a href="${escapeRegex(p.releasesUrl)}"[^>]*class="secondary-link">Releases`),
        `Card ${p.id} should link to releasesUrl`
      );
      assert.match(
        cardHtml,
        new RegExp(`<img class="card-icon" src="${escapeRegex(p.icon)}"`),
        `Card ${p.id} should reference icon`
      );
      assert.match(
        cardHtml,
        new RegExp(`<img src="${escapeRegex(p.preview)}" alt="${escapeRegex(p.name)} interface screenshot"`),
        `Card ${p.id} preview alt should match app.js`
      );

      const iconPath = path.join(ROOT, p.icon.replace(/^\.\//, ''));
      const iconStat = await fs.stat(iconPath);
      assert.ok(iconStat.size > 100, `Icon file ${p.icon} should exist and be non-empty`);

      const previewPath = path.join(ROOT, p.preview.replace(/^\.\//, ''));
      const previewStat = await fs.stat(previewPath);
      assert.ok(previewStat.size > 10000, `Preview image ${p.preview} should exist`);
    }
  });

  it('includes accessibility landmarks, social metadata, Organization JSON-LD, and clean CSS', async () => {
    const [html, css, appJs] = await Promise.all([
      fs.readFile(path.join(ROOT, 'index.html'), 'utf8'),
      fs.readFile(path.join(ROOT, 'styles.css'), 'utf8'),
      fs.readFile(path.join(ROOT, 'app.js'), 'utf8'),
    ]);

    assert.match(html, /<a href="#top" class="skip-link">Skip to content<\/a>\s*<!-- =+ -->\s*<!-- 1\. MINIMAL TOP HEADER/);
    assert.match(html, /<!-- 6\. MINIMAL FOOTER\s+-->/);
    assert.doesNotMatch(html, /<!-- 5\. MINIMAL FOOTER\s+-->/);

    assert.match(html, /<meta property="og:image" content="https:\/\/sisstem88\.github\.io\/og-image\.png" \/>/);
    assert.match(html, /<meta property="og:image:alt" content="[^"]+" \/>/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
    assert.match(html, /<meta name="twitter:image:alt" content="[^"]+" \/>/);
    assert.ok((await fs.stat(path.join(ROOT, 'og-image.png'))).size > 10000);

    const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(jsonLdMatch, 'Expected JSON-LD script block in index.html');
    const jsonLd = JSON.parse(jsonLdMatch[1]);
    assert.equal(jsonLd['@type'], 'Organization');
    assert.equal(jsonLd.name, 'Sisstem88');
    assert.equal(jsonLd.url, 'https://sisstem88.github.io/');

    assert.match(html, /<button type="button"\s+id="ss88-iso-trigger"/);
    assert.doesNotMatch(html, /<div id="ss88-iso-trigger"/);
    assert.doesNotMatch(appJs, /mouseenter/);
    assert.match(html, /id="launcher-controls" class="launcher-controls" hidden/);
    assert.match(css, /\.iso-stage:disabled\s*\{\s*cursor:\s*default;\s*\}/);
    assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.site-header[\s\S]*?flex-wrap:\s*wrap/);
    assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.header-nav[\s\S]*?flex-wrap:\s*wrap/);

    await assert.rejects(fs.stat(path.join(ROOT, 'icons', 'sisstem88.svg')), { code: 'ENOENT' });
  });

  it('guards / shortcut, updates reduced-motion aria-label, avoids needless live-region re-render, and validates URLs/SVG', async () => {
    const [appJs, projects] = await Promise.all([
      fs.readFile(path.join(ROOT, 'app.js'), 'utf8'),
      fs.readFile(path.join(ROOT, 'projects.json'), 'utf8').then(JSON.parse),
    ]);

    const mock = createMockDom({ reducedMotion: true, projects: projects.projects });
    let fetched = false;
    const context = {
      window: mock.windowObj,
      document: mock.documentObj,
      URL,
      fetch: async () => {
        fetched = true;
        return { ok: true, json: async () => projects };
      },
      performance: { now: () => 0 },
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
    };

    vm.runInNewContext(appJs, context);
    // Allow async initLauncher() promise microtasks to flush
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(fetched, true);
    assert.equal(
      mock.elements['launcher-grid'].innerHTMLClearedCount,
      0,
      'Should not clear matching static cards inside aria-live="polite" on initial load'
    );

    // Reduced-motion aria-label check and toggle back to motion allowed
    const isoBtn = mock.elements['ss88-iso-trigger'];
    assert.equal(isoBtn.disabled, true);
    assert.equal(isoBtn.hasAttribute('aria-pressed'), false);
    assert.doesNotMatch(isoBtn.getAttribute('aria-label'), /hover or tap/i);

    mock.mql.setMatches(false);
    assert.equal(isoBtn.disabled, false);
    assert.equal(isoBtn.getAttribute('aria-pressed'), 'false');
    assert.match(isoBtn.getAttribute('aria-label'), /hover or tap/i);

    // "/" keyboard shortcut guard when controls are hidden vs visible
    let preventedWhenHidden = false;
    mock.documentObj.dispatchEvent('keydown', {
      key: '/',
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      preventDefault: () => { preventedWhenHidden = true; },
    });
    assert.equal(preventedWhenHidden, false);
    assert.equal(mock.elements['app-search'].focused, false);

    mock.elements['launcher-controls'].hidden = false;
    let preventedWhenVisible = false;
    mock.documentObj.dispatchEvent('keydown', {
      key: '/',
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      preventDefault: () => { preventedWhenVisible = true; },
    });
    assert.equal(preventedWhenVisible, true);
    assert.equal(mock.elements['app-search'].focused, true);

    // URL sanitisation & fallback SVG XML escaping when rendering an untrusted project entry
    const maliciousManifest = {
      projects: [
        {
          id: 'xss-test',
          name: '<Script & Co>',
          tagline: 'Test entry',
          category: 'Tools',
          status: 'Active',
          version: 'v0.0.1',
          licence: 'MIT',
          platforms: ['Linux'],
          siteUrl: 'javascript:alert(1)',
          releasesUrl: '//evil.example.com/releases',
          repoUrl: 'https://github.com/Sisstem88/Example',
        },
      ],
    };
    const maliciousMock = createMockDom({ reducedMotion: false, projects: [] });
    const maliciousCtx = {
      window: maliciousMock.windowObj,
      document: maliciousMock.documentObj,
      URL,
      fetch: async () => ({ ok: true, json: async () => maliciousManifest }),
      performance: { now: () => 0 },
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
    };
    vm.runInNewContext(appJs, maliciousCtx);
    await new Promise((resolve) => setTimeout(resolve, 20));

    const renderedCard = maliciousMock.elements['launcher-grid'].children[0];
    assert.ok(renderedCard, 'Expected rendered card for test manifest');
    const cardIcon = renderedCard.querySelector('.card-icon');
    const decodedSvg = decodeURIComponent(cardIcon.src.split(',')[1]);
    assert.match(decodedSvg, />&lt;&amp;</);
    assert.doesNotMatch(decodedSvg, /<&</);

    const links = renderedCard.querySelectorAll('a');
    for (const link of links) {
      const href = link.getAttribute('href') || '';
      assert.doesNotMatch(href, /^javascript:/i);
      assert.doesNotMatch(href, /^\/\//);
    }
  });
});
