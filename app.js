(function () {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CIPHER_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+-*#';

  const state = {
    projects: [],
    activeCategory: 'All',
    searchQuery: '',
  };

  const gridEl = document.getElementById('launcher-grid');
  const controlsEl = document.getElementById('launcher-controls');
  const filtersEl = document.getElementById('category-filters');
  const searchInput = document.getElementById('app-search');
  const countPillEl = document.getElementById('suite-count-pill');

  // =========================================================================
  // 1. FALLBACK MONOGRAM ICON GENERATOR & SANITISATION HELPERS
  // =========================================================================
  function escapeXml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&apos;',
    }[ch]));
  }

  function sanitiseUrl(rawUrl) {
    const value = String(rawUrl || '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!value || value.startsWith('//')) return '#';

    if (/^https?:\/\//i.test(value)) {
      try {
        const parsed = new URL(value);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '#';
      } catch {
        return '#';
      }
    }

    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
      return '#';
    }

    return value;
  }

  function buildFallbackIconDataUri(name) {
    const letters = (name || 'SS')
      .trim()
      .split(/\s+/)
      .map((part) => Array.from(part)[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'SS';

    const safeLetters = escapeXml(letters);

    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84" width="84" height="84" fill="none">',
      '<rect x="1.5" y="1.5" width="81" height="81" rx="19" fill="#18191B" stroke="#2D3035" stroke-width="1.25"/>',
      '<circle cx="42" cy="42" r="24" stroke="#3F444D" stroke-width="1.5" stroke-dasharray="4 4"/>',
      `<text x="42" y="48" text-anchor="middle" font-family="Space Grotesk, system-ui, sans-serif" font-weight="700" font-size="22" letter-spacing="2" fill="#E5E7EB">${safeLetters}</text>`,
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
    const rawSiteUrl = raw.siteUrl !== undefined
      ? String(raw.siteUrl).trim()
      : (repoName ? `https://sisstem88.github.io/${repoName}/` : '');
    const rawReleasesUrl = raw.releasesUrl || (repoUrl ? `${repoUrl}/releases` : '');
    const siteUrl = rawSiteUrl ? sanitiseUrl(rawSiteUrl) : '';
    const safeRepoUrl = repoUrl ? sanitiseUrl(repoUrl) : '';
    const releasesUrl = rawReleasesUrl ? sanitiseUrl(rawReleasesUrl) : '';
    const rawIcon = raw.icon ? sanitiseUrl(raw.icon) : '#';
    const icon = rawIcon !== '#' ? rawIcon : buildFallbackIconDataUri(name);
    const rawPreview = raw.preview ? sanitiseUrl(raw.preview) : '#';
    const preview = rawPreview !== '#' ? rawPreview : '';
    const status = String(raw.status || 'Active').trim();
    const statusLower = status.toLowerCase();

    let statusKey = 'dev';
    if (statusLower.includes('active') || statusLower.includes('stable') || statusLower.includes('live')) {
      statusKey = 'active';
    } else if (statusLower.includes('beta') || statusLower.includes('preview') || statusLower.includes('early')) {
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
      icon,
      preview,
      siteUrl: siteUrl !== '#' ? siteUrl : '',
      repo,
      repoUrl: safeRepoUrl !== '#' ? safeRepoUrl : '',
      releasesUrl: releasesUrl !== '#' ? releasesUrl : '',
    };
  }

  // =========================================================================
  // 3. FILTER & CARD RENDERING
  // =========================================================================
  function createExternalLink(href, label, className) {
    const a = document.createElement('a');
    a.href = sanitiseUrl(href);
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

    if (project.preview) {
      const previewLink = createExternalLink(primaryHref, '', 'card-preview');
      previewLink.setAttribute('aria-label', `${project.name} screenshot preview`);
      const previewImg = document.createElement('img');
      previewImg.src = project.preview;
      previewImg.alt = `${project.name} interface screenshot`;
      previewImg.width = 1440;
      previewImg.height = 900;
      previewImg.loading = 'lazy';
      previewLink.appendChild(previewImg);
      card.appendChild(previewLink);
    }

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

  function syncStaticCardsIfNeeded(projects) {
    if (!gridEl) return false;
    const existingCards = Array.from(gridEl.children);
    if (existingCards.length !== projects.length) return false;

    for (let i = 0; i < projects.length; i++) {
      const card = existingCards[i];
      const project = projects[i];
      if (!card.classList || !card.classList.contains('app-card')) return false;
      if (card.dataset.projectId !== project.id) return false;

      const titleEl = card.querySelector('.card-title');
      if (!titleEl || titleEl.textContent.trim() !== project.name) return false;

      const eyebrowEl = card.querySelector('.card-eyebrow');
      const expectedEyebrow = `${project.indexNumber} \u00B7 ${project.category} \u00B7 ${project.licence}`;
      if (!eyebrowEl || eyebrowEl.textContent.trim() !== expectedEyebrow) return false;

      const descEl = card.querySelector('.card-description');
      const actualDesc = descEl ? descEl.textContent.trim() : '';
      if (actualDesc !== project.tagline) return false;

      const platformEls = Array.from(card.querySelectorAll('.platform-chip'));
      if (platformEls.length !== project.platforms.length) return false;
      for (let j = 0; j < project.platforms.length; j++) {
        if (platformEls[j].textContent.trim() !== project.platforms[j]) return false;
      }

      const primaryBtn = card.querySelector('.card-actions .btn-primary');
      const expectedPrimaryHref = sanitiseUrl(project.siteUrl || project.repoUrl || '#');
      if ((primaryBtn ? primaryBtn.getAttribute('href') : '#') !== expectedPrimaryHref) return false;

      const expectedSecondaryHrefs = [];
      if (project.releasesUrl) expectedSecondaryHrefs.push(sanitiseUrl(project.releasesUrl));
      if (project.repoUrl && project.siteUrl) expectedSecondaryHrefs.push(sanitiseUrl(project.repoUrl));
      const actualSecondaryLinks = Array.from(card.querySelectorAll('.card-secondary-links .secondary-link'));
      if (actualSecondaryLinks.length !== expectedSecondaryHrefs.length) return false;
      for (let j = 0; j < expectedSecondaryHrefs.length; j++) {
        if (actualSecondaryLinks[j].getAttribute('href') !== expectedSecondaryHrefs[j]) return false;
      }

      const iconEl = card.querySelector('.card-icon');
      if (!iconEl || iconEl.getAttribute('src') !== project.icon) return false;

      const previewEl = card.querySelector('.card-preview img');
      if ((previewEl ? previewEl.getAttribute('src') : '') !== project.preview) return false;

      const versionEl = card.querySelector('.version-pill');
      if (Boolean(versionEl) !== Boolean(project.version)) return false;

      const statusPill = card.querySelector('.status-pill');
      const statusTextEl = statusPill ? statusPill.querySelector('span:last-child') : null;
      if (!statusPill || !statusTextEl) return false;
    }

    // All static card structures match; update only dynamic fields that changed
    for (let i = 0; i < projects.length; i++) {
      const card = existingCards[i];
      const project = projects[i];
      const versionEl = card.querySelector('.version-pill');
      if (versionEl && versionEl.textContent.trim() !== project.version) {
        versionEl.textContent = project.version;
      }

      const statusPill = card.querySelector('.status-pill');
      const statusTextEl = statusPill.querySelector('span:last-child');
      if (statusPill.dataset.status !== project.statusKey) {
        statusPill.dataset.status = project.statusKey;
      }
      if (statusTextEl.textContent.trim() !== project.status) {
        statusTextEl.textContent = project.status;
      }
    }

    return true;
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
        const nextCountText = `${padded} ${count === 1 ? 'APP' : 'APPS'}`;
        if (countPillEl.textContent.trim() !== nextCountText) {
          countPillEl.textContent = nextCountText;
        }
      }

      const showControls = state.projects.length >= 8;
      if (controlsEl) {
        // Hide premature search/category filtering until the suite grows to 8+ apps
        controlsEl.hidden = !showControls;
      }

      if (showControls) {
        renderCategoryFilters();
        renderCards();
      } else if (!syncStaticCardsIfNeeded(state.projects)) {
        renderCards();
      }
    } catch (err) {
      // Preserve pre-rendered static HTML cards when running from file:// or offline
      if (countPillEl && !gridEl?.children.length) {
        countPillEl.textContent = 'MANIFEST UNAVAILABLE';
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
    if (!controlsEl || controlsEl.hidden) return;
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
    const defaultIsoLabel = isoTrigger.getAttribute('aria-label')
      || 'SISSTEM88 monogram — hover or tap to inspect geometric layers in exploded isometric view';
    const reducedIsoLabel = 'SISSTEM88 monogram';

    function syncIsoAccessibility() {
      if (prefersReducedMotion.matches) {
        isoTrigger.classList.remove('is-exploded');
        isoTrigger.disabled = true;
        isoTrigger.removeAttribute('aria-pressed');
        isoTrigger.setAttribute('aria-label', reducedIsoLabel);
      } else {
        isoTrigger.disabled = false;
        isoTrigger.setAttribute('aria-label', defaultIsoLabel);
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
      if (event.key === 'Escape') {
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
