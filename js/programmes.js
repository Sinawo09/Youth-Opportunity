(() => {
  const legacyForm = document.getElementById('programmes-filter-form');
  const directories = [...document.querySelectorAll('[data-programme-directory]')];
  if (!directories.length && legacyForm) directories.push(legacyForm.closest('.res-section-inner'));
  const categoryGrids = [...document.querySelectorAll('[data-programme-categories]')];
  if (!directories.length && !categoryGrids.length) return;

  function appendDetail(container, label, value) {
    const detail = document.createElement('p');
    const labelElement = document.createElement('strong');
    labelElement.textContent = `${label}: `;
    detail.append(labelElement, document.createTextNode(value));
    container.appendChild(detail);
  }

  function createCard(programme) {
    const card = document.createElement('article');
    card.className = 'programme-card';

    const category = document.createElement('span');
    category.className = 'programme-category';
    category.textContent = programme.category;

    const title = document.createElement('h3');
    title.textContent = programme.name;

    const description = document.createElement('p');
    description.textContent = programme.description;

    const meta = document.createElement('div');
    meta.className = 'programme-meta';
    appendDetail(meta, 'For', programme.target_audience);
    appendDetail(meta, 'Qualification', programme.qualification_required);
    appendDetail(meta, 'Apply via', programme.application_channel);

    const link = document.createElement('a');
    link.className = 'programme-link';
    link.href = programme.official_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Visit official website';
    link.setAttribute('aria-label', `Visit the official website for ${programme.name} (opens in a new tab)`);

    card.append(category, title, description, meta, link);
    return card;
  }

  function renderCategories(programmes) {
    const categoryCounts = new Map();
    programmes.forEach(({ category }) => categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1));
    const totalStat = document.getElementById('stat-total');
    const categoryStat = document.getElementById('stat-categories');
    if (totalStat) totalStat.textContent = programmes.length.toLocaleString();
    if (categoryStat) categoryStat.textContent = categoryCounts.size.toLocaleString();

    categoryGrids.forEach((grid) => {
      const links = [...categoryCounts].sort(([first], [second]) => first.localeCompare(second)).map(([category, count]) => {
        const link = document.createElement('a');
        link.className = 'category-card';
        link.setAttribute('role', 'listitem');
        link.href = `opportunities.html?programmeCategory=${encodeURIComponent(category)}#programmes`;
        const title = document.createElement('h3');
        title.textContent = category;
        const total = document.createElement('span');
        total.textContent = `${count} programmes`;
        link.append(title, total);
        return link;
      });
      grid.replaceChildren(...links);
    });
  }

  function renderDirectory(root, programmes) {
    const searchInput = root.querySelector('[data-programme-search]') || document.getElementById('programmes-search');
    const categorySelect = root.querySelector('[data-programme-category]') || document.getElementById('programmes-category');
    const clearButton = root.querySelector('[data-programme-clear]') || document.getElementById('programmes-clear');
    const results = root.querySelector('[data-programme-results]') || document.getElementById('programmes-results');
    const grid = root.querySelector('[data-programme-grid]') || document.getElementById('programmes-grid');
    const form = root.querySelector('[data-programme-form]') || document.getElementById('programmes-filter-form');
    if (!results || !grid) return;

    const categories = [...new Set(programmes.map((programme) => programme.category))].sort();
    if (categorySelect) {
      categories.forEach((category) => categorySelect.add(new Option(category, category)));
      const requestedCategory = new URLSearchParams(location.search).get('programmeCategory');
      if (requestedCategory && categories.includes(requestedCategory)) categorySelect.value = requestedCategory;
    }

    function render() {
      const query = searchInput?.value.trim().toLocaleLowerCase() || '';
      const selectedCategory = categorySelect?.value || '';
      const featuredIds = (root.dataset.programmeIds || '').split(',').map((id) => id.trim()).filter(Boolean);
      let matchingProgrammes = programmes.filter((programme) => {
        const searchableText = [
          programme.name,
          programme.category,
          programme.target_audience,
          programme.qualification_required,
          programme.application_channel,
          programme.description
        ].join(' ').toLocaleLowerCase();
        return (!selectedCategory || programme.category === selectedCategory) && (!query || searchableText.includes(query));
      });

      const limit = Number(root.dataset.programmeLimit);
      const isLimited = limit > 0 && !query && !selectedCategory;
      if (isLimited && featuredIds.length) {
        const byId = new Map(programmes.map((programme) => [String(programme.id), programme]));
        matchingProgrammes = featuredIds.map((id) => byId.get(id)).filter(Boolean).slice(0, limit);
      } else if (isLimited) {
        matchingProgrammes = matchingProgrammes.slice(0, limit);
      }
      results.textContent = isLimited
        ? `Featured ${matchingProgrammes.length} of ${programmes.length} programmes`
        : `Showing ${matchingProgrammes.length} of ${programmes.length} programmes`;

      if (matchingProgrammes.length === 0) {
        const emptyState = document.createElement('p');
        emptyState.className = 'empty-state';
        emptyState.textContent = 'No programmes match your search. Try another keyword or programme type.';
        grid.replaceChildren(emptyState);
        return;
      }
      grid.replaceChildren(...matchingProgrammes.map(createCard));
    }

    searchInput?.addEventListener('input', render);
    categorySelect?.addEventListener('change', render);
    form?.addEventListener('submit', (event) => event.preventDefault());
    clearButton?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      if (categorySelect) categorySelect.value = '';
      render();
      searchInput?.focus();
    });
    render();
  }

  async function loadProgrammes() {
    try {
      const response = await fetch('data/youth-opportunities.json');
      if (!response.ok) throw new Error(`The programme catalogue request failed with HTTP ${response.status}.`);
      const payload = await response.json();
      const programmes = payload.south_africa_youth_opportunities;
      if (!Array.isArray(programmes) || programmes.length !== Number(payload.total_records)) {
        throw new Error('The programme catalogue has an invalid record count.');
      }
      renderCategories(programmes);
      directories.forEach((directory) => renderDirectory(directory, programmes));
    } catch (error) {
      directories.forEach((directory) => {
        const results = directory.querySelector('[data-programme-results]') || document.getElementById('programmes-results');
        const grid = directory.querySelector('[data-programme-grid]') || document.getElementById('programmes-grid');
        if (results) results.textContent = 'Programmes could not be loaded.';
        if (grid) {
          const message = document.createElement('p');
          message.className = 'empty-state';
          message.setAttribute('role', 'status');
          message.textContent = error.message || 'Please try again later.';
          grid.replaceChildren(message);
        }
      });
    }
  }

  loadProgrammes();
})();