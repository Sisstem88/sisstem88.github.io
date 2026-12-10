(function () {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CIPHER_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-*#';
  const RELEASE_CACHE_TTL_MS = 15 * 60 * 1000;

  const state = {
    projects: [],
    activeCategory: 'All',
    searchQuery: '',
  };

  const gridEl = document.getElementById('launcher-grid');
  const filtersEl = document.getElementById('category-filters');
  const searchInput = document.getElementById('app-search');
  const countPillEl = document.getElementById('suite-count-pill');

  // =========================================================================
  // 1. FALLBACK MONOGRAM ICON GENERATOR
  // =========================================================================
  function buildFallbackIconDataUri(name) {
    const letters = (name || 'SS')
      .trim()
      .split(/\s+/)
      .map((part) => part[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'SS';

    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84" width="84" height="84" fill="none">',
      '<rect x="1.5" y="1.5" width="81" height="81" rx="19" fill="#18191B" stroke="#2D3035" stroke-width="1.25"/>',
      '<circle cx="42" cy="42" r="24" stroke="#3F444D" stroke-width="1.5" stroke-dasharray="4 4"/>',
      `<text x="42" y="48" text-anchor="middle" font-family="Space Grotesk, system-ui, sans-serif" font-weight="700" font-size="22" letter-spacing="2" fill="#E5E7EB">${letters}</text>`,
      '</svg>',
    ].join('');

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  // =========================================================================
  // 2. PROJECT NORMALISATION & LIVE RELEASE ENRICHMENT
  // =========================================================================
  function normaliseProject(raw, index) {
    const name = String(raw.name || 'Untitled').trim();
    const id = String(raw.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    const repo = raw.repo ? String(raw.repo).trim() : '';
    const repoUrl = raw.repoUrl || (repo ? `https://github.com/${repo}` : '');
    const repoName = repo.includes('/') ? repo.split('/')[1] : '';
    const siteUrl = raw.siteUrl !== undefined
      ? String(raw.siteUrl).trim()
      : (repoName ? `https://sisstem88.github.io/${repoName}/` : '');
    const releasesUrl = raw.releasesUrl || (repoUrl ? `${repoUrl}/releases` : '');
    const status = String(raw.status || 'Active').trim();
    const statusLower = status.toLowerCase();

    let statusKey = 'dev';
    if (statusLower.includes('active') || statusLower.includes('stable') || statusLower.includes('live')) {
      statusKey = 'active';
    } else if (statusLower.includes('beta') || statusLower.includes('preview')) {
      statusKey = 'beta';
    }

    return {
      indexNumber: String(index + 1).padStart(2, '0'),
      id,
      name,
      tagline: String(raw.tagline || '').trim(),
      category: String(raw.category || 'Tools').trim(),
      status,
      statusKey,
      version: String(raw.version || '').trim(),
      licence: String(raw.licence || raw.license || 'GPLv3').trim(),
      platforms: Array.isArray(raw.platforms) ? raw.platforms.map((p) => String(p)) : [],
      icon: raw.icon ? String(raw.icon).trim() : buildFallbackIconDataUri(name),
      siteUrl,
      repo,
      repoUrl,
      releasesUrl,
    };
  }

  async function fetchLatestReleaseTag(repo) {
    if (!repo || window.location.protocol === 'file:') return null;

    const cacheKey = `ss88_release_${repo}`;
    try {
      const cachedRaw = sessionStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (Date.now() - cached.timestamp < RELEASE_CACHE_TTL_MS) {
          return cached.tag || null;
        }
      }
    } catch (_) {
      // Ignore sessionStorage access errors in restricted contexts.
    }

    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      const tag = data && data.tag_name ? String(data.tag_name) : null;

      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), tag }));
      } catch (_) {
        // Ignore storage quota/privacy errors.
      }
      return tag;
    } catch (_) {
      return null;
    }
  }

  function hydrateLiveVersions() {
    state.projects.forEach(async (project) => {
      if (!project.repo) return;
      const liveTag = await fetchLatestReleaseTag(project.repo);
      if (!liveTag || liveTag === project.version) return;

      project.version = liveTag;
      const badge = document.querySelector(`[data-version-for="${CSS.escape(project.id)}"]`);
      if (badge) {
        badge.textContent = liveTag;
      }
    });
  }

  // =========================================================================
  // 3. FILTER & CARD RENDERING
  // =========================================================================
  function createExternalLink(href, label, className) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = className;
    a.textContent = label;
    return a;
  }

  function renderCategoryFilters() {
    if (!filtersEl) return;
    filtersEl.innerHTML = '';

    const categories = ['All'];
    state.projects.forEach((project) => {
      if (project.category && !categories.includes(project.category)) {
        categories.push(project.category);
      }
    });

    categories.forEach((category) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-btn';
      btn.textContent = category;
      btn.setAttribute('aria-pressed', String(state.activeCategory === category));
      btn.addEventListener('click', () => {
        state.activeCategory = category;
        renderCategoryFilters();
        renderCards();
      });
      filtersEl.appendChild(btn);
    });
  }

  function renderEmptyState(titleText, copyText, showReset) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';

    const title = document.createElement('h3');
    title.className = 'empty-state-title';
    title.textContent = titleText;
    empty.appendChild(title);

    const copy = document.createElement('p');
    copy.className = 'empty-state-copy';
    copy.textContent = copyText;
    empty.appendChild(copy);

    if (showReset) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn-reset';
      resetBtn.textContent = 'Reset Filters';
      resetBtn.addEventListener('click', () => {
        state.activeCategory = 'All';
        state.searchQuery = '';
        if (searchInput) searchInput.value = '';
        renderCategoryFilters();
        renderCards();
      });
      empty.appendChild(resetBtn);
    }

    gridEl.appendChild(empty);
  }

  function buildProjectCard(project) {
    const card = document.createElement('article');
    card.className = 'app-card';
    card.dataset.projectId = project.id;

    // Top row: icon + status/version badges
    const top = document.createElement('div');
    top.className = 'card-top';

    const primaryHref = project.siteUrl || project.repoUrl || '#';
    const iconLink = createExternalLink(primaryHref, '', 'card-icon-link');
    iconLink.setAttribute('aria-label', `Open ${project.name}`);

    const iconImg = document.createElement('img');
    iconImg.className = 'card-icon';
    iconImg.src = project.icon;
    iconImg.alt = `${project.name} icon`;
    iconImg.width = 56;
    iconImg.height = 56;
    iconImg.loading = 'lazy';
    iconImg.addEventListener('error', () => {
      iconImg.src = buildFallbackIconDataUri(project.name);
    }, { once: true });

    iconLink.appendChild(iconImg);
    top.appendChild(iconLink);

    const badges = document.createElement('div');
    badges.className = 'card-badges';

    const statusPill = document.createElement('span');
    statusPill.className = 'status-pill';
    statusPill.dataset.status = project.statusKey;

    const statusDot = document.createElement('span');
    statusDot.className = 'status-dot';
    statusDot.setAttribute('aria-hidden', 'true');
    statusPill.appendChild(statusDot);

    const statusText = document.createElement('span');
    statusText.textContent = project.status;
    statusPill.appendChild(statusText);
    badges.appendChild(statusPill);

    if (project.version) {
      const versionPill = document.createElement('span');
      versionPill.className = 'version-pill';
      versionPill.dataset.versionFor = project.id;
      versionPill.textContent = project.version;
      badges.appendChild(versionPill);
    }

    top.appendChild(badges);
    card.appendChild(top);

    // Body: eyebrow + title + description + platforms
    const body = document.createElement('div');
    body.className = 'card-body';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'card-eyebrow';
    eyebrow.textContent = `${project.indexNumber} \u00B7 ${project.category} \u00B7 ${project.licence}`;
    body.appendChild(eyebrow);

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = project.name;
    body.appendChild(title);

    if (project.tagline) {
      const desc = document.createElement('p');
      desc.className = 'card-description';
      desc.textContent = project.tagline;
      body.appendChild(desc);
    }

    if (project.platforms.length > 0) {
      const platformList = document.createElement('ul');
      platformList.className = 'platform-list';
      platformList.setAttribute('aria-label', 'Supported platforms');

      project.platforms.forEach((platform) => {
        const li = document.createElement('li');
        li.className = 'platform-chip';
        li.textContent = platform;
        platformList.appendChild(li);
      });

      body.appendChild(platformList);
    }

    card.appendChild(body);

    // Footer actions
    const actions = document.createElement('div');
    actions.className = 'card-actions';

    if (project.siteUrl) {
      actions.appendChild(createExternalLink(project.siteUrl, 'Open Site \u2197', 'btn-primary'));
    } else if (project.repoUrl) {
      actions.appendChild(createExternalLink(project.repoUrl, 'View Repository \u2197', 'btn-primary'));
    }

    const secondaryLinks = document.createElement('div');
    secondaryLinks.className = 'card-secondary-links';

    const secondaryItems = [];
    if (project.releasesUrl) {
      secondaryItems.push(createExternalLink(project.releasesUrl, 'Releases \u2197', 'secondary-link'));
    }
    if (project.repoUrl && project.siteUrl) {
      secondaryItems.push(createExternalLink(project.repoUrl, 'Source \u2197', 'secondary-link'));
    }

    secondaryItems.forEach((linkEl, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'link-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '\u00B7';
        secondaryLinks.appendChild(sep);
      }
      secondaryLinks.appendChild(linkEl);
    });

    if (secondaryLinks.childNodes.length > 0) {
      actions.appendChild(secondaryLinks);
    }

    card.appendChild(actions);
    return card;
  }

  function renderCards() {
    if (!gridEl) return;
    gridEl.innerHTML = '';

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = state.projects.filter((project) => {
      const matchesCategory = state.activeCategory === 'All' || project.category === state.activeCategory;
      if (!matchesCategory) return false;
      if (!query) return true;

      const haystack = [
        project.name,
        project.tagline,
        project.category,
        project.status,
        project.platforms.join(' '),
      ].join(' ').toLowerCase();

      return haystack.includes(query);
    });

    if (filtered.length === 0) {
      renderEmptyState(
        'No matching applications',
        'No tools in the manifest match your current filter or search query.',
        true
      );
      return;
    }

    filtered.forEach((project) => {
      gridEl.appendChild(buildProjectCard(project));
    });
  }

  async function initLauncher() {
    try {
      const response = await fetch('./projects.json', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const rawList = Array.isArray(data) ? data : (data.projects || []);
      state.projects = rawList.map(normaliseProject);

      if (countPillEl) {
        const count = state.projects.length;
        const padded = String(count).padStart(2, '0');
        countPillEl.textContent = `${padded} ${count === 1 ? 'APP' : 'APPS'}`;
      }

      renderCategoryFilters();
      renderCards();
      hydrateLiveVersions();
    } catch (err) {
      if (countPillEl) {
        countPillEl.textContent = 'MANIFEST UNAVAILABLE';
      }
      if (gridEl) {
        const hint = window.location.protocol === 'file:'
          ? 'Serve this directory over HTTP (for example: python3 -m http.server) so browsers can load projects.json.'
          : `Could not load projects.json (${err.message}).`;
        renderEmptyState('Unable to load application suite', hint, false);
      }
    }
  }

  // =========================================================================
  // 4. SEARCH INPUT & KEYBOARD SHORTCUTS
  // =========================================================================
  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      state.searchQuery = event.target.value;
      renderCards();
    });

    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && searchInput.value) {
        searchInput.value = '';
        state.searchQuery = '';
        renderCards();
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (searchInput) {
      event.preventDefault();
      searchInput.focus();
    }
  });

  // =========================================================================
  // 5. HERO EXPLODED ISOMETRIC MONOGRAM TOGGLE
  // =========================================================================
  const isoTrigger = document.getElementById('ss88-iso-trigger');
  if (isoTrigger) {
    function syncIsoAccessibility() {
      if (prefersReducedMotion.matches) {
        isoTrigger.classList.remove('is-exploded');
        isoTrigger.removeAttribute('role');
        isoTrigger.removeAttribute('tabindex');
        isoTrigger.removeAttribute('aria-pressed');
      } else {
        isoTrigger.setAttribute('role', 'button');
        isoTrigger.setAttribute('tabindex', '0');
        if (!isoTrigger.hasAttribute('aria-pressed')) {
          isoTrigger.setAttribute('aria-pressed', 'false');
        }
      }
    }

    syncIsoAccessibility();
    if (typeof prefersReducedMotion.addEventListener === 'function') {
      prefersReducedMotion.addEventListener('change', syncIsoAccessibility);
    }

    function toggleExploded(forceState) {
      if (prefersReducedMotion.matches) return;
      const next = typeof forceState === 'boolean'
        ? forceState
        : !isoTrigger.classList.contains('is-exploded');
      isoTrigger.classList.toggle('is-exploded', next);
      isoTrigger.setAttribute('aria-pressed', String(next));
    }

    isoTrigger.addEventListener('click', () => toggleExploded());
    isoTrigger.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleExploded();
      } else if (event.key === 'Escape') {
        toggleExploded(false);
      }
    });
  }

  // =========================================================================
  // 6. CIPHER SCRAMBLE DECODE FOR HEADINGS
  // =========================================================================
  function collectTextNodes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      if (current.nodeValue && current.nodeValue.trim().length > 0) {
        nodes.push({ node: current, original: current.nodeValue });
      }
    }
    return nodes;
  }

  function decodeHeading(el) {
    if (prefersReducedMotion.matches) return;
    if (el._cipherFrameId) cancelAnimationFrame(el._cipherFrameId);
    if (!el._cipherSegments) el._cipherSegments = collectTextNodes(el);

    const segments = el._cipherSegments;
    const totalChars = segments.reduce((sum, seg) => sum + seg.original.length, 0);
    const duration = Number(el.dataset.cipherDuration) || 650;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 2.2);
      const resolvedCount = Math.floor(eased * totalChars);

      let globalIndex = 0;
      for (let s = 0; s < segments.length; s++) {
        const { node, original } = segments[s];
        let output = '';

        for (let i = 0; i < original.length; i++) {
          const ch = original[i];
          if (/\s/.test(ch) || ch === '\u2014' || globalIndex < resolvedCount || progress >= 1) {
            output += ch;
          } else {
            output += CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
          }
          globalIndex++;
        }

        node.nodeValue = output;
      }

      if (progress < 1) {
        el._cipherFrameId = requestAnimationFrame(step);
      } else {
        el._cipherFrameId = null;
      }
    }

    el._cipherFrameId = requestAnimationFrame(step);
  }

  const cipherHeadings = document.querySelectorAll('[data-cipher]');
  cipherHeadings.forEach((heading) => {
    heading.addEventListener('mouseenter', () => decodeHeading(heading));
  });

  if ('IntersectionObserver' in window) {
    const cipherObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            decodeHeading(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.25 }
    );
    cipherHeadings.forEach((heading) => cipherObserver.observe(heading));
  } else {
    cipherHeadings.forEach((heading) => decodeHeading(heading));
  }

  initLauncher();
})();
