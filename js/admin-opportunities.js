function opportunityAdminDate(value) {
  if (!value) return 'Not checked';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Not checked' : date.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

function opportunityAdminElement(tag, text, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function opportunityAdminNotice(message, isError = false) {
  const status = document.getElementById('opportunity-form-status');
  status.textContent = message;
  status.className = isError ? 'is-error' : 'is-success';
}

function opportunityAdminUrlIsValid(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function appendOpportunityLink(container, label, value) {
  const line = opportunityAdminElement('div');
  if (opportunityAdminUrlIsValid(value)) {
    const link = opportunityAdminElement('a', label);
    link.href = value;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    line.append(link, opportunityAdminElement('small', value));
  } else {
    line.append(opportunityAdminElement('span', `${label}:`), opportunityAdminElement('span', value ? 'Invalid link' : 'Missing link', 'is-missing'));
  }
  container.appendChild(line);
}

function opportunityAdminPublicationLabel(record) {
  if (record.expired) return 'Expired · inactive';
  if (record.archive_reason === 'expired') return 'Archived · expired';
  if (record.archive_reason === 'legacy') return 'Archived · legacy review';
  if (record.archive_reason === 'administrator') return 'Archived · administrator';
  return { private: 'Private', published: 'Published · visible to youth', archived: 'Archived · inactive' }[record.publication_status] || 'Private';
}

function opportunityAdminVerificationLabel(status) {
  return {
    draft: 'Draft',
    pending_verification: 'Pending verification',
    verified: 'Verified',
    rejected: 'Rejected'
  }[status] || 'Needs review';
}

function opportunityAdminVerificationDescription(status) {
  return {
    draft: 'Private · not yet submitted',
    pending_verification: 'Review required · check the source and application link',
    verified: 'Approved · source and application links checked',
    rejected: 'Not approved'
  }[status] || 'Administrator review required';
}

function opportunityAdminClosingLabel(record) {
  if (record.deadline_status === 'no_fixed_date') return 'No fixed closing date';
  if (!record.application_deadline) return 'Missing date · Date requires verification';
  const formatted = opportunityAdminDate(record.application_deadline);
  if (record.expired) return `${formatted} · Expired`;
  if (record.deadline_status !== 'confirmed') return `${formatted} · Date requires verification`;
  return formatted;
}

let adminOpportunityRecords = [];
let activeOpportunityTab = 'all';
let opportunityPage = 1;
let activeReviewOpportunity = null;
const opportunitiesPerPage = 10;

function updateOpportunityMetrics(records) {
  document.getElementById('metric-opportunity-total').textContent = records.length.toLocaleString();
  document.getElementById('metric-opportunity-review').textContent = records.filter((record) => record.publication_status !== 'archived'
    && (record.verification_status === 'pending_verification' || record.review_required)).length.toLocaleString();
  document.getElementById('metric-opportunity-verified').textContent = records.filter((record) => record.verification_status === 'verified').length.toLocaleString();
  document.getElementById('metric-opportunity-published').textContent = records.filter((record) => record.publication_status === 'published').length.toLocaleString();
}

function updateOpportunityTabCounts(records) {
  const counts = {
    all: records.length,
    draft: records.filter((record) => record.verification_status === 'draft' && record.publication_status === 'private').length,
    pending_verification: records.filter((record) => record.verification_status === 'pending_verification').length,
    verified: records.filter((record) => record.verification_status === 'verified' && record.publication_status === 'private').length,
    published: records.filter((record) => record.publication_status === 'published').length,
    archived: records.filter((record) => record.publication_status === 'archived').length
  };
  document.querySelectorAll('[data-status-tab]').forEach((tab) => {
    tab.querySelector('span').textContent = counts[tab.dataset.statusTab].toLocaleString();
  });
}

function populateOpportunityFilters(records) {
  const categoryFilter = document.getElementById('opportunity-filter-category');
  const provinceFilter = document.getElementById('opportunity-filter-province');
  const typeFilter = document.getElementById('opportunity-filter-type');
  const selected = [categoryFilter.value, provinceFilter.value, typeFilter.value];
  categoryFilter.replaceChildren(new Option('All categories', ''));
  provinceFilter.replaceChildren(new Option('All provinces', ''));
  typeFilter.replaceChildren(new Option('All listing types', ''));
  for (const category of window.YOPOpportunityCategories.categories) categoryFilter.add(new Option(category.label, category.value));
  for (const province of [...new Set(records.map((record) => record.province).filter(Boolean))].sort()) provinceFilter.add(new Option(province, province));
  for (const listingType of window.YOPOpportunityCategories.listingTypes) typeFilter.add(new Option(listingType.label, listingType.value));
  [categoryFilter, provinceFilter, typeFilter].forEach((filter, index) => {
    if ([...filter.options].some((option) => option.value === selected[index])) filter.value = selected[index];
  });
}

function getFilteredOpportunityRecords(records) {
  const query = document.getElementById('opportunity-search').value.trim().toLocaleLowerCase();
  const category = document.getElementById('opportunity-filter-category').value;
  const province = document.getElementById('opportunity-filter-province').value;
  const listingType = document.getElementById('opportunity-filter-type').value;
  const verificationStatus = document.getElementById('opportunity-filter-verification').value;
  const sortDirection = document.getElementById('opportunity-sort-closing').value;
  const filtered = records.filter((record) => {
    const matchesTab = activeOpportunityTab === 'all'
      || (activeOpportunityTab === 'draft' && record.verification_status === 'draft' && record.publication_status === 'private')
      || (activeOpportunityTab === 'pending_verification' && record.verification_status === 'pending_verification')
      || (activeOpportunityTab === 'verified' && record.verification_status === 'verified' && record.publication_status === 'private')
      || (activeOpportunityTab === 'published' && record.publication_status === 'published')
      || (activeOpportunityTab === 'archived' && record.publication_status === 'archived');
    const searchText = `${record.title || ''} ${record.organisation || ''}`.toLocaleLowerCase();
    return matchesTab
      && (!query || searchText.includes(query))
      && (!category || record.category === category)
      && (!province || record.province === province)
      && (!listingType || record.listing_type === listingType)
      && (!verificationStatus || record.verification_status === verificationStatus);
  });
  filtered.sort((left, right) => {
    const leftDate = left.deadline_status === 'no_fixed_date' || !left.application_deadline ? Number.POSITIVE_INFINITY : Date.parse(left.application_deadline);
    const rightDate = right.deadline_status === 'no_fixed_date' || !right.application_deadline ? Number.POSITIVE_INFINITY : Date.parse(right.application_deadline);
    return (sortDirection === 'latest' ? rightDate - leftDate : leftDate - rightDate)
      || String(left.title).localeCompare(String(right.title));
  });
  return filtered;
}

function opportunityTableCell(label, text, className) {
  const cell = opportunityAdminElement('td', text, className);
  cell.dataset.label = label;
  return cell;
}

function createOpportunityAction(label, className, handler) {
  const button = opportunityAdminElement('button', label, className);
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}

async function runOpportunityAction(path, method, errorMessage) {
  try {
    await PortalApi.request(path, { method });
    await loadAdminOpportunities();
  } catch (error) {
    opportunityAdminNotice(error.message || errorMessage, true);
  }
}

function publishAdminOpportunity(record) {
  if (!window.confirm(`Publish “${record.title}”? It will be visible to youth.`)) return;
  return runOpportunityAction(`/opportunities/${encodeURIComponent(record.id)}/publish`, 'POST', 'Could not publish this opportunity.');
}

function expireAdminOpportunity(record) {
  if (!window.confirm(`Expire “${record.title}”? It will no longer be active.`)) return;
  return runOpportunityAction(`/opportunities/${encodeURIComponent(record.id)}/expire`, 'POST', 'Could not expire this opportunity.');
}

function archiveAdminOpportunity(record) {
  if (!window.confirm(`Archive “${record.title}”? Existing applications and saved references will be retained.`)) return;
  return runOpportunityAction(`/opportunities/${encodeURIComponent(record.id)}/archive`, 'POST', 'Could not archive this opportunity.');
}

function restoreAdminOpportunity(record) {
  if (!window.confirm(`Restore “${record.title}” as a private Draft?`)) return;
  return runOpportunityAction(`/opportunities/${encodeURIComponent(record.id)}/restore`, 'POST', 'Could not restore this opportunity.');
}

async function permanentlyDeleteAdminOpportunity(record) {
  if (!window.confirm(`Permanently delete “${record.title}”? This cannot be undone. Records with saved items or applications cannot be deleted.`)) return;
  try {
    await PortalApi.request(`/opportunities/${encodeURIComponent(record.id)}/permanent`, { method: 'DELETE' });
    await loadAdminOpportunities();
  } catch (error) {
    opportunityAdminNotice(error.message || 'Could not permanently delete this opportunity. Archive it if it has related records.', true);
  }
}

function renderOpportunityPagination(total, pageCount) {
  const pagination = document.getElementById('opportunity-pagination');
  pagination.replaceChildren();
  if (!total) return;
  const summary = opportunityAdminElement('span', `Page ${opportunityPage} of ${pageCount} · ${total} records`);
  const previous = opportunityAdminElement('button', 'Previous', 'btn btn-sm btn-outline-secondary');
  previous.type = 'button';
  previous.disabled = opportunityPage <= 1;
  previous.addEventListener('click', () => { opportunityPage -= 1; renderAdminOpportunityRows(adminOpportunityRecords); });
  const next = opportunityAdminElement('button', 'Next', 'btn btn-sm btn-outline-secondary');
  next.type = 'button';
  next.disabled = opportunityPage >= pageCount;
  next.addEventListener('click', () => { opportunityPage += 1; renderAdminOpportunityRows(adminOpportunityRecords); });
  pagination.append(previous, summary, next);
}

function renderAdminOpportunityRows(records) {
  const body = document.getElementById('opportunity-records-body');
  body.replaceChildren();
  const filtered = getFilteredOpportunityRecords(records);
  const pageCount = Math.max(1, Math.ceil(filtered.length / opportunitiesPerPage));
  opportunityPage = Math.min(opportunityPage, pageCount);
  const start = (opportunityPage - 1) * opportunitiesPerPage;
  const visibleRecords = filtered.slice(start, start + opportunitiesPerPage);
  document.getElementById('opportunity-record-count').textContent = `${filtered.length.toLocaleString()} ${filtered.length === 1 ? 'record' : 'records'}`;
  if (!visibleRecords.length) {
    const row = document.createElement('tr');
    const cell = opportunityTableCell('Records', records.length ? 'No records match these filters.' : 'No opportunity records yet. Add a listing from its official notice page.', 'text-center admin-empty');
    cell.colSpan = 8;
    row.appendChild(cell);
    body.appendChild(row);
    renderOpportunityPagination(0, pageCount);
    return;
  }

  visibleRecords.forEach((record) => {
    const row = document.createElement('tr');
    const detail = opportunityTableCell('Opportunity', undefined, 'admin-opportunity-copy');
    detail.append(
      opportunityAdminElement('strong', record.title),
      opportunityAdminElement('small', record.organisation)
    );

    const category = opportunityTableCell('Category', window.YOPOpportunityCategories.label(record.category));
    const listingType = opportunityTableCell('Listing type', window.YOPOpportunityCategories.listingTypeLabel(record.listing_type));
    const place = opportunityTableCell('Province / location', `${record.province || 'Not set'}${record.location && record.location !== record.province ? ` · ${record.location}` : ''}`);
    const closing = opportunityTableCell('Closing date', opportunityAdminClosingLabel(record), record.expired ? 'is-expired' : '');
    const verificationStatus = record.verification_status || 'draft';
    const publicationStatus = record.publication_status || 'private';
    const warningFlags = Array.isArray(record.review_flags) ? record.review_flags : [];
    const verification = opportunityTableCell('Verification', undefined);
    verification.appendChild(opportunityAdminElement('span', opportunityAdminVerificationLabel(verificationStatus), `admin-opportunity-status is-${verificationStatus.replaceAll('_', '-')}`));
    if (record.review_required) verification.appendChild(opportunityAdminElement('span', `Needs review · ${warningFlags.length}`, 'admin-opportunity-warning-indicator'));
    const publication = opportunityTableCell('Publication', opportunityAdminPublicationLabel(record));

    const actions = opportunityTableCell('Actions', undefined, 'admin-opportunity-actions');
    actions.appendChild(createOpportunityAction('View details', 'btn btn-sm btn-outline-secondary', () => openOpportunityReview(record, false)));
    if (verificationStatus === 'pending_verification') {
      actions.appendChild(createOpportunityAction('Review opportunity', 'btn btn-sm btn-outline-primary', () => openOpportunityReview(record, true)));
    }
    if (publicationStatus !== 'archived') {
      actions.appendChild(createOpportunityAction('Edit', 'btn btn-sm btn-outline-secondary', () => editAdminOpportunity(record)));
    }

    if (verificationStatus === 'draft' && publicationStatus === 'private') {
      actions.appendChild(createOpportunityAction('Submit for verification', 'btn btn-sm btn-outline-primary', () => submitAdminOpportunity(record)));
    }

    if (verificationStatus === 'pending_verification') {
      actions.appendChild(createOpportunityAction('Reject', 'btn btn-sm btn-outline-danger', () => rejectAdminOpportunity(record)));
    }

    if (verificationStatus === 'verified' && publicationStatus === 'private') {
      actions.appendChild(createOpportunityAction('Publish', 'btn btn-sm btn-success', () => publishAdminOpportunity(record)));
    }

    if (publicationStatus === 'published') {
      actions.appendChild(createOpportunityAction('Expire', 'btn btn-sm btn-outline-warning', () => expireAdminOpportunity(record)));
    }

    if (publicationStatus !== 'archived') {
      actions.appendChild(createOpportunityAction('Archive', 'btn btn-sm btn-outline-danger', () => archiveAdminOpportunity(record)));
    } else {
      actions.appendChild(createOpportunityAction('Restore', 'btn btn-sm btn-outline-primary', () => restoreAdminOpportunity(record)));
    }
    actions.appendChild(createOpportunityAction('Delete', 'btn btn-sm btn-outline-danger', () => permanentlyDeleteAdminOpportunity(record)));

    row.append(detail, category, listingType, place, closing, verification, publication, actions);
    body.appendChild(row);
  });
  renderOpportunityPagination(filtered.length, pageCount);
}

function appendReviewDetail(container, label, value, { link = false, wide = false } = {}) {
  const detail = opportunityAdminElement('div', undefined, `admin-review-detail${wide ? ' is-wide' : ''}`);
  detail.appendChild(opportunityAdminElement('strong', label));
  if (link && opportunityAdminUrlIsValid(value)) {
    const anchor = opportunityAdminElement('a', value);
    anchor.href = value;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    detail.appendChild(anchor);
  } else {
    detail.appendChild(opportunityAdminElement('span', value || 'Not provided'));
  }
  container.appendChild(detail);
}

function openOpportunityReview(record, editable) {
  activeReviewOpportunity = record;
  const dialog = document.getElementById('opportunity-review-dialog');
  const details = document.getElementById('review-opportunity-details');
  const form = document.getElementById('opportunity-review-form');
  const checklist = document.getElementById('review-checklist');
  details.replaceChildren();
  document.getElementById('review-dialog-title').textContent = editable ? 'Review opportunity' : 'Opportunity details';
  document.getElementById('review-dialog-status').textContent = '';
  appendReviewDetail(details, 'Title', record.title);
  appendReviewDetail(details, 'Organisation', record.organisation);
  appendReviewDetail(details, 'Category', window.YOPOpportunityCategories.label(record.category));
  appendReviewDetail(details, 'Listing type', window.YOPOpportunityCategories.listingTypeLabel(record.listing_type));
  appendReviewDetail(details, 'Province and location', `${record.province || 'Not set'}${record.location && record.location !== record.province ? ` · ${record.location}` : ''}`);
  appendReviewDetail(details, 'Closing date', opportunityAdminClosingLabel(record));
  appendReviewDetail(details, 'Date verification status', record.deadline_status === 'confirmed' ? 'Confirmed' : record.deadline_status === 'no_fixed_date' ? 'No fixed closing date' : 'Requires verification');
  appendReviewDetail(details, 'Official announcement URL', record.source_url, { link: true, wide: true });
  appendReviewDetail(details, 'Direct application or programme URL', record.application_url, { link: true, wide: true });
  appendReviewDetail(details, 'Minimum qualification', record.minimum_qualification);
  appendReviewDetail(details, 'Eligibility requirements', Array.isArray(record.eligibility) ? record.eligibility.join(' · ') : '', { wide: true });
  appendReviewDetail(details, 'Description', record.description, { wide: true });
  appendReviewDetail(details, 'Previous administrator notes', record.review_notes, { wide: true });
  appendReviewDetail(details, 'Current verification status', opportunityAdminVerificationLabel(record.verification_status));
  appendReviewDetail(details, 'Current publication status', opportunityAdminPublicationLabel(record));

  for (const field of [
    'official_organisation_confirmed', 'official_source_confirmed', 'application_url_confirmed',
    'eligibility_confirmed', 'listing_type_confirmed'
  ]) {
    form.elements[field].checked = Boolean(record[field]);
  }
  form.elements.deadline_status.value = record.deadline_status || 'requires_verification';
  form.elements.review_notes.value = record.review_notes || '';
  checklist.disabled = !editable;
  form.elements.review_notes.disabled = !editable;
  document.getElementById('review-dialog-actions').hidden = !editable;
  dialog.showModal();
}

function getReviewPayload() {
  const form = document.getElementById('opportunity-review-form');
  return {
    official_organisation_confirmed: form.elements.official_organisation_confirmed.checked,
    official_source_confirmed: form.elements.official_source_confirmed.checked,
    application_url_confirmed: form.elements.application_url_confirmed.checked,
    eligibility_confirmed: form.elements.eligibility_confirmed.checked,
    listing_type_confirmed: form.elements.listing_type_confirmed.checked,
    deadline_status: form.elements.deadline_status.value,
    review_notes: form.elements.review_notes.value.trim()
  };
}

async function saveOpportunityReview(record) {
  return PortalApi.request(`/opportunities/${encodeURIComponent(record.id)}/review`, {
    method: 'PATCH', body: JSON.stringify(getReviewPayload())
  });
}

async function submitAdminOpportunity(record) {
  await runOpportunityAction(`/opportunities/${encodeURIComponent(record.id)}/submit`, 'POST', 'Could not submit this opportunity for verification.');
}

async function rejectAdminOpportunity(record) {
  if (!window.confirm(`Reject “${record.title}”? It will remain private.`)) return;
  const status = document.getElementById('review-dialog-status');
  try {
    await saveOpportunityReview(record);
    await PortalApi.request(`/opportunities/${encodeURIComponent(record.id)}/reject`, { method: 'POST' });
    document.getElementById('opportunity-review-dialog').close();
    await loadAdminOpportunities();
  } catch (error) {
    status.textContent = error.message || 'Could not reject this opportunity.';
  }
}

async function approveAdminOpportunity(record) {
  const status = document.getElementById('review-dialog-status');
  try {
    await saveOpportunityReview(record);
    await PortalApi.request(`/opportunities/${encodeURIComponent(record.id)}/verify`, {
      method: 'POST', body: JSON.stringify({ confirmed: true })
    });
    document.getElementById('opportunity-review-dialog').close();
    await loadAdminOpportunities();
  } catch (error) {
    status.textContent = error.message || 'Complete every required verification item before approval.';
  }
}

async function saveReviewFromDialog() {
  if (!activeReviewOpportunity) return;
  const status = document.getElementById('review-dialog-status');
  try {
    await saveOpportunityReview(activeReviewOpportunity);
    status.textContent = 'Review checklist and notes saved.';
    await loadAdminOpportunities();
  } catch (error) {
    status.textContent = error.message || 'Could not save this review.';
  }
}

function editAdminOpportunity(record) {
  const form = document.getElementById('opportunity-form');
  form.elements.id.value = record.id;
  form.elements.title.value = record.title || '';
  form.elements.organisation.value = record.organisation || '';
  if (record.category && !window.YOPOpportunityCategories.normalize(record.category)) {
    form.elements.category.add(new Option(`${record.category} · needs correction`, record.category));
  }
  form.elements.category.value = record.category || '';
  form.elements.listing_type.value = record.listing_type || '';
  form.elements.province.value = record.province || '';
  form.elements.location.value = record.location || '';
  form.elements.application_deadline.value = record.application_deadline || '';
  form.elements.deadline_status.value = record.deadline_status || 'requires_verification';
  form.elements.minimum_qualification.value = record.minimum_qualification || '';
  form.elements.description.value = record.description || '';
  form.elements.eligibility.value = Array.isArray(record.eligibility) ? record.eligibility.join('\n') : '';
  form.elements.source_url.value = record.source_url || '';
  form.elements.application_url.value = record.application_url || '';
  form.elements.source_is_specific_notice.checked = record.source_is_specific_notice;
  form.elements.application_url_confirmed.checked = record.application_url_confirmed;
  document.getElementById('opportunity-form-title').textContent = 'Edit opportunity';
  document.getElementById('opportunity-submit').lastChild.textContent = 'Save changes';
  document.getElementById('opportunity-cancel-edit').hidden = false;
  configureOpportunityForm(form);
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function configureOpportunityForm(form) {
  const noFixedDate = form.elements.deadline_status.value === 'no_fixed_date';
  const listingType = form.elements.listing_type.value;
  form.elements.application_deadline.disabled = noFixedDate;
  form.elements.application_deadline.required = form.elements.deadline_status.value === 'confirmed';
  if (noFixedDate) form.elements.application_deadline.value = '';
  const specificSourceLabel = form.elements.source_is_specific_notice.parentElement;
  specificSourceLabel.hidden = listingType !== 'specific_opportunity';
  form.elements.source_url.previousElementSibling.textContent = listingType === 'specific_opportunity'
    ? 'Specific official announcement URL'
    : 'Official programme or platform source URL';
  form.elements.application_url.previousElementSibling.textContent = listingType === 'opportunity_platform'
    ? 'Official opportunity platform URL'
    : listingType === 'ongoing_programme' ? 'Official programme information or application URL' : 'Direct application URL';
}

function setOpportunitySubmissionRequirements(form, submitting) {
  const isSpecific = form.elements.listing_type.value === 'specific_opportunity';
  form.elements.source_url.required = submitting;
  form.elements.application_url.required = submitting;
  form.elements.source_is_specific_notice.required = submitting && isSpecific;
}

function populateOpportunityFormOptions(form) {
  const categories = form.elements.category;
  const listingTypes = form.elements.listing_type;
  for (const category of window.YOPOpportunityCategories.categories) {
    categories.add(new Option(category.label, category.value));
  }
  for (const listingType of window.YOPOpportunityCategories.listingTypes) {
    listingTypes.add(new Option(listingType.label, listingType.value));
  }
}

function resetAdminOpportunityForm() {
  const form = document.getElementById('opportunity-form');
  form.reset();
  form.elements.id.value = '';
  document.getElementById('opportunity-form-title').textContent = 'Add opportunity';
  document.getElementById('opportunity-submit').lastChild.textContent = 'Save as draft';
  document.getElementById('opportunity-cancel-edit').hidden = true;
  configureOpportunityForm(form);
  opportunityAdminNotice('');
}

async function loadAdminOpportunities() {
  const result = await PortalApi.request('/opportunities?include_all=true');
  adminOpportunityRecords = result.opportunities || [];
  updateOpportunityMetrics(adminOpportunityRecords);
  updateOpportunityTabCounts(adminOpportunityRecords);
  populateOpportunityFilters(adminOpportunityRecords);
  renderAdminOpportunityRows(adminOpportunityRecords);
}

async function initializeOpportunityAdmin() {
  const loading = document.getElementById('opportunity-loading');
  const errorRegion = document.getElementById('opportunity-error');
  if (!PortalApi.getSession()?.access_token) {
    window.location.replace('../account.html?next=admin/opportunities.html');
    return;
  }

  try {
    const profile = await PortalApi.request('/auth/me');
    if (profile.user.role !== 'admin') {
      window.location.replace(profile.user.role === 'staff' ? '../staff/dashboard.html' : '../dashboard.html');
      return;
    }
    document.getElementById('admin-name').textContent = profile.user.full_name || 'Administrator';
    document.getElementById('admin-email').textContent = profile.user.email;
    const form = document.getElementById('opportunity-form');
    const submitDraftButton = document.getElementById('opportunity-submit');
    const submitReviewButton = document.getElementById('opportunity-submit-review');
    populateOpportunityFormOptions(form);
    configureOpportunityForm(form);
    submitDraftButton.addEventListener('click', () => setOpportunitySubmissionRequirements(form, false));
    submitReviewButton.addEventListener('click', () => setOpportunitySubmissionRequirements(form, true));
    form.elements.deadline_status.addEventListener('change', () => configureOpportunityForm(form));
    form.elements.listing_type.addEventListener('change', () => configureOpportunityForm(form));
    form.elements.source_url.addEventListener('input', () => { form.elements.source_is_specific_notice.checked = false; });
    form.elements.application_url.addEventListener('input', () => { form.elements.application_url_confirmed.checked = false; });
    form.elements.application_deadline.addEventListener('input', () => { form.elements.deadline_status.value = 'requires_verification'; });
    document.querySelectorAll('[data-status-tab]').forEach((tab) => tab.addEventListener('click', () => {
      activeOpportunityTab = tab.dataset.statusTab;
      opportunityPage = 1;
      document.querySelectorAll('[data-status-tab]').forEach((item) => item.setAttribute('aria-selected', String(item === tab)));
      renderAdminOpportunityRows(adminOpportunityRecords);
    }));
    ['opportunity-search', 'opportunity-filter-category', 'opportunity-filter-province', 'opportunity-filter-type', 'opportunity-filter-verification', 'opportunity-sort-closing'].forEach((id) => {
      const filter = document.getElementById(id);
      filter.addEventListener(id === 'opportunity-search' ? 'input' : 'change', () => {
        opportunityPage = 1;
        renderAdminOpportunityRows(adminOpportunityRecords);
      });
    });
    document.getElementById('review-dialog-close').addEventListener('click', () => document.getElementById('opportunity-review-dialog').close());
    document.getElementById('review-save').addEventListener('click', saveReviewFromDialog);
    document.getElementById('review-reject').addEventListener('click', () => activeReviewOpportunity && rejectAdminOpportunity(activeReviewOpportunity));
    document.getElementById('review-approve').addEventListener('click', () => activeReviewOpportunity && approveAdminOpportunity(activeReviewOpportunity));
    await loadAdminOpportunities();
    document.getElementById('admin-logout').addEventListener('click', async () => {
      try { await PortalApi.request('/auth/logout', { method: 'POST' }); } catch { /* Clear local session if offline. */ }
      PortalApi.clearSession();
      window.location.replace('../account.html');
    });
    document.getElementById('opportunity-cancel-edit').addEventListener('click', resetAdminOpportunityForm);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const id = form.elements.id.value;
      const submitForReview = event.submitter?.value === 'submit';
      const body = {
        title: form.elements.title.value.trim(),
        organisation: form.elements.organisation.value.trim(),
        category: form.elements.category.value,
        listing_type: form.elements.listing_type.value,
        province: form.elements.province.value,
        location: form.elements.location.value.trim() || form.elements.province.value,
        application_deadline: form.elements.deadline_status.value === 'no_fixed_date' ? '' : form.elements.application_deadline.value,
        deadline_status: form.elements.deadline_status.value,
        minimum_qualification: form.elements.minimum_qualification.value.trim(),
        description: form.elements.description.value.trim(),
        eligibility: form.elements.eligibility.value.split('\n').map((item) => item.trim()).filter(Boolean),
        source_url: form.elements.source_url.value.trim(),
        application_url: form.elements.application_url.value.trim(),
        source_is_specific_notice: form.elements.listing_type.value === 'specific_opportunity' && form.elements.source_is_specific_notice.checked,
        application_url_confirmed: form.elements.application_url_confirmed.checked
      };
      const submit = document.getElementById('opportunity-submit');
      submit.disabled = true;
      try {
        const saved = await PortalApi.request(id ? `/opportunities/${encodeURIComponent(id)}` : '/opportunities', {
          method: id ? 'PATCH' : 'POST', body: JSON.stringify(body)
        });
        if (submitForReview) {
          const savedId = id || saved.opportunity?.id;
          if (!savedId) throw new Error('The saved opportunity could not be found for submission.');
          await PortalApi.request(`/opportunities/${encodeURIComponent(savedId)}/submit`, { method: 'POST' });
        }
        resetAdminOpportunityForm();
        opportunityAdminNotice(submitForReview ? 'Saved and submitted for verification.' : id ? 'Saved. Changes returned this record to Draft.' : 'Saved as a private draft.');
        await loadAdminOpportunities();
      } catch (error) {
        opportunityAdminNotice(error.message || 'Could not save this opportunity.', true);
      } finally {
        submit.disabled = false;
      }
    });
    loading.hidden = true;
    document.getElementById('opportunity-content').hidden = false;
  } catch (error) {
    if (error.status === 401) {
      PortalApi.clearSession();
      window.location.replace('../account.html?next=admin/opportunities.html');
      return;
    }
    if (error.status === 403) {
      window.location.replace('../dashboard.html');
      return;
    }
    loading.hidden = true;
    errorRegion.textContent = error.message || 'Could not load opportunity records.';
    errorRegion.hidden = false;
  }
}

document.addEventListener('DOMContentLoaded', initializeOpportunityAdmin);