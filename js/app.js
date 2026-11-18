// ===== UTILITIES =====
function getDaysUntil(dateStr) {
  const diff = new Date(dateStr) - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function formatDate(dateStr) {
  if (!dateStr) return 'Not provided';
  return new Date(dateStr).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function getDeadlineBadge(dateStr) {
  if (!dateStr) return '<span class="deadline-badge">No fixed closing date</span>';
  const days = getDaysUntil(dateStr);
  if (days < 0) return `<span class="deadline-badge deadline-urgent">Closed</span>`;
  if (days <= 7) return `<span class="deadline-badge deadline-urgent">${days}d left — Urgent</span>`;
  if (days <= 21) return `<span class="deadline-badge deadline-soon">${days}d left — Closing Soon</span>`;
  return `<span class="deadline-badge deadline-ok">${days}d left — Open</span>`;
}

function getBadgeClass(category) {
  return `badge badge-${escapeHTML(category)}`;
}

function getCategoryLabel(cat) {
  return window.YOPOpportunityCategories.label(cat);
}

function getListingActionLabel(opportunity) {
  if (opportunity.listingType === 'opportunity_platform') return 'Visit official platform';
  if (opportunity.listingType === 'ongoing_programme') return 'View programme details';
  return 'Apply on official website';
}

function getSavedIds() {
  try {
    const saved = JSON.parse(localStorage.getItem('savedOpps') || '[]');
    return Array.isArray(saved) ? saved.filter(id => Number.isInteger(id) || typeof id === 'string') : [];
  } catch (error) {
    console.warn('Saved opportunities could not be read.', error);
    return [];
  }
}

function saveIds(ids) {
  localStorage.setItem('savedOpps', JSON.stringify([...new Set(ids)]));
}

async function loadSavedOpportunities() {
  if (!window.PortalApi?.getSession()?.access_token) {
    window.savedOpportunityRecords = [];
    return getSavedIds();
  }
  try {
    const result = await window.PortalApi.request('/saved-opportunities');
    window.savedOpportunityRecords = result.saved_opportunities;
    const ids = result.saved_opportunities.map(entry => entry.opportunity_id);
    saveIds(ids);
    return ids;
  } catch (error) {
    console.warn('Saved opportunities could not be synchronized.', error);
    window.savedOpportunityRecords = [];
    return getSavedIds();
  }
}

window.savedOpportunitiesReady = Promise.resolve();
window.savedOpportunityRecords = [];
window.loadSavedOpportunities = loadSavedOpportunities;

async function toggleSave(id) {
  await window.savedOpportunitiesReady;
  const saved = getSavedIds();
  const wasSaved = saved.includes(id);
  const nextSaved = wasSaved ? saved.filter(savedId => savedId !== id) : [...saved, id];
  const buttons = document.querySelectorAll(`.save-btn[data-id="${id}"]`);
  buttons.forEach(button => { button.disabled = true; });

  try {
    if (window.PortalApi?.getSession()?.access_token) {
      await window.PortalApi.request(wasSaved
        ? `/saved-opportunities/${encodeURIComponent(id)}`
        : '/saved-opportunities', wasSaved
        ? { method: 'DELETE' }
        : { method: 'POST', body: JSON.stringify({ opportunity_id: id }) });
      await loadSavedOpportunities();
    }
    saveIds(nextSaved);
    buttons.forEach(button => {
      button.classList.toggle('saved', !wasSaved);
      button.setAttribute('aria-label', wasSaved ? 'Save opportunity' : 'Remove from saved');
      button.title = wasSaved ? 'Save opportunity' : 'Remove from saved';
      const icon = button.querySelector('svg polygon');
      if (icon) {
        icon.setAttribute('fill', wasSaved ? 'none' : 'var(--accent)');
        icon.setAttribute('stroke', wasSaved ? 'currentColor' : 'var(--accent)');
      }
    });
    showToast(wasSaved ? 'Removed from saved.' : 'Opportunity saved!');
    document.dispatchEvent(new CustomEvent('saved-opportunities:changed'));
  } catch (error) {
    showToast(error.message || 'The opportunity could not be saved.');
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

function showToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) { toast = document.createElement('div'); toast.id = 'toast'; toast.className = 'toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2500);
}

function renderOpportunityLoadError(container, error) {
  if (!container) return;
  const state = document.createElement('div');
  state.className = 'empty-state';
  state.setAttribute('role', 'status');
  const heading = document.createElement('h3');
  heading.textContent = 'Unable to load opportunities';
  const message = document.createElement('p');
  message.textContent = error?.message || 'Opportunities could not be loaded. Please try again.';
  const retry = document.createElement('button');
  retry.className = 'btn btn-outline';
  retry.type = 'button';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => window.location.reload());
  state.append(heading, message, retry);
  container.replaceChildren(state);
}

// ===== CARD RENDERING =====
function renderCard(opp) {
  const saved = getSavedIds().includes(opp.id);
  const days = opp.closingDate ? getDaysUntil(opp.closingDate) : Number.POSITIVE_INFINITY;
  const closingClass = days <= 14 ? 'closing-soon' : 'closing-ok';
  return `
    <article class="opp-card" role="article">
      <div class="card-header">
        <h3 class="card-title">${escapeHTML(opp.title)}</h3>
        <button class="save-btn ${saved ? 'saved' : ''}" data-id="${escapeHTML(opp.id)}" aria-label="${saved ? 'Remove from saved' : 'Save opportunity'}" title="Save opportunity">
          ${saved ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="var(--accent)" stroke="var(--accent)" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'}
        </button>
      </div>
      <div class="card-meta">
        <span class="${getBadgeClass(opp.category)}">${getCategoryLabel(opp.category)}</span>
        <span class="listing-type-badge">${escapeHTML(opp.listingTypeLabel)}</span>
        <span class="meta-item"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> ${escapeHTML(opp.organisation)}</span>
        <span class="meta-item"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg> ${escapeHTML(opp.province || opp.location)}</span>
        <span class="meta-item"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> ${escapeHTML(opp.experienceLevel.charAt(0).toUpperCase() + opp.experienceLevel.slice(1))}</span>
      </div>
      <p class="card-desc">${escapeHTML(opp.description)}</p>
      <div class="opportunity-check-meta"><span class="verification-badge ${opp.expired ? 'expired' : 'verified'}">${opp.expired ? 'Expired opportunity' : 'Verified opportunity'}</span><span>Last checked ${escapeHTML(formatDate(opp.dateChecked))}</span></div>
      <div class="card-footer">
        <div>
          <span class="closing-date ${closingClass}">${opp.deadlineStatus === 'no_fixed_date' ? 'No fixed closing date' : `Closes: ${escapeHTML(formatDate(opp.closingDate))}`}</span>
          <br>${opp.expired ? '<span class="deadline-badge deadline-urgent">Expired</span>' : getDeadlineBadge(opp.closingDate)}
        </div>
        <div class="card-actions">
          <a href="opportunity-details.html?id=${encodeURIComponent(opp.id)}" class="btn btn-outline btn-sm">View Details</a>
          ${opp.applicationUrl && !opp.expired
            ? `<a href="${escapeHTML(opp.applicationUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${getListingActionLabel(opp)}</a>`
            : `<span class="application-unavailable">Application link pending</span>`}
        </div>
      </div>
    </article>`;
}

// ===== NAV =====
function initNav() {
  const hamburger = document.getElementById('hamburger');
  const nav = document.getElementById('main-nav');
  if (!hamburger || !nav) return;
  const navList = nav.querySelector('ul');
  if (navList && !navList.querySelector('a[href="account.html"]')) {
    const accountItem = document.createElement('li');
    const accountLink = document.createElement('a');
    accountLink.href = 'account.html';
    accountLink.textContent = 'Account';
    const contactItem = navList.querySelector('a[href="contact.html"]')?.parentElement;
    accountItem.appendChild(accountLink);
    if (contactItem) navList.insertBefore(accountItem, contactItem);
    else navList.appendChild(accountItem);
  }
  hamburger.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', open);
  });
  // Close on outside click
  document.addEventListener('click', e => {
    if (!hamburger.contains(e.target) && !nav.contains(e.target)) {
      nav.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    }
  });
  // Active link
  const current = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('nav a').forEach(a => {
    if (a.getAttribute('href') === current) a.classList.add('active');
  });
}

document.addEventListener('DOMContentLoaded', initNav);
document.addEventListener('click', (event) => {
  const button = event.target.closest('.save-btn[data-id]');
  if (button) toggleSave(button.dataset.id);
});
