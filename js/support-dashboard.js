const supportState = {
  staff: [],
  allRequests: [],
  requests: [],
  selectedId: null,
  history: [],
  notifications: [],
  profile: null,
  isAdmin: false
};

function supportElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function supportDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString('en-ZA', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function showSupportMessage(message, isError = false) {
  const region = document.getElementById('support-message');
  region.textContent = message;
  region.classList.toggle('is-error', isError);
  region.hidden = false;
}

function clearSupportMessage() {
  const region = document.getElementById('support-message');
  region.textContent = '';
  region.hidden = true;
  region.classList.remove('is-error');
}

function selectedRequest() {
  return supportState.requests.find((request) => request.id === supportState.selectedId);
}

function hasCandidateReply(request) {
  const updates = (request.updates || []).filter((update) => update.visibility === 'public');
  return updates.length > 0 && updates.at(-1).author_role === 'youth';
}

function requestStatusLabel(request) {
  if (request.status === 'pending') return hasCandidateReply(request) ? 'Pending response' : 'New';
  if (request.status === 'in_review') return 'In progress';
  if (request.status === 'approved') return 'Resolved';
  if (request.status === 'rejected') return 'Closed';
  return request.status.replaceAll('_', ' ');
}

function updateMetrics() {
  const requests = supportState.allRequests;
  document.getElementById('metric-total').textContent = requests.length.toLocaleString();
  document.getElementById('metric-new').textContent = requests.filter((request) => request.status === 'pending' && !request.updates?.length).length.toLocaleString();
  document.getElementById('metric-progress').textContent = requests.filter((request) => request.status === 'in_review').length.toLocaleString();
  document.getElementById('metric-pending').textContent = requests.filter((request) => !['approved', 'rejected', 'resolved'].includes(request.status) && hasCandidateReply(request)).length.toLocaleString();
  document.getElementById('metric-resolved').textContent = requests.filter((request) => ['approved', 'resolved'].includes(request.status)).length.toLocaleString();
}

function filteredRequests() {
  const query = document.getElementById('support-search').value.trim().toLocaleLowerCase();
  const status = document.getElementById('support-status-filter').value;
  const priority = document.getElementById('support-priority-filter').value;
  return supportState.allRequests.filter((request) => {
    const matchesText = !query || `${request.id} ${request.requester_name || ''} ${request.requester_email || ''} ${request.title || ''}`.toLocaleLowerCase().includes(query);
    const matchesPriority = !priority || request.priority === priority;
    const matchesStatus = status === 'all'
      || (status === 'new' && request.status === 'pending' && !request.updates?.length)
      || (status === 'in_progress' && request.status === 'in_review')
      || (status === 'pending' && !['approved', 'rejected', 'resolved'].includes(request.status) && hasCandidateReply(request))
      || (status === 'resolved' && ['approved', 'resolved'].includes(request.status));
    return matchesText && matchesPriority && matchesStatus;
  });
}

function renderRequestList() {
  const list = document.getElementById('support-request-list');
  const count = document.getElementById('support-result-count');
  const requests = filteredRequests();
  supportState.requests = requests;
  count.textContent = `${requests.length} ${requests.length === 1 ? 'query' : 'queries'}`;
  list.replaceChildren();
  if (!requests.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 9;
    cell.className = 'support-empty-list';
    cell.textContent = supportState.allRequests.length ? 'No assigned queries match these filters.' : 'No queries are assigned to this account yet.';
    row.appendChild(cell);
    list.appendChild(row);
    return;
  }

  for (const request of requests) {
    const row = document.createElement('tr');
    row.classList.toggle('is-selected', request.id === supportState.selectedId);
    const idCell = document.createElement('td');
    idCell.dataset.label = 'Request ID';
    idCell.textContent = request.id;
    const candidateCell = document.createElement('td');
    candidateCell.className = 'support-candidate';
    candidateCell.dataset.label = 'Candidate';
    candidateCell.append(supportElement('strong', '', request.requester_name || 'Youth member'), supportElement('small', '', request.requester_email || ''));
    const subjectCell = document.createElement('td');
    subjectCell.className = 'support-subject';
    subjectCell.dataset.label = 'Subject';
    subjectCell.textContent = request.title;
    const categoryCell = document.createElement('td');
    categoryCell.dataset.label = 'Category';
    categoryCell.textContent = request.category;
    const priorityCell = document.createElement('td');
    priorityCell.dataset.label = 'Priority';
    priorityCell.appendChild(supportElement('span', `support-pill priority-${request.priority}`, request.priority));
    const submittedCell = document.createElement('td');
    submittedCell.dataset.label = 'Submitted';
    submittedCell.textContent = supportDate(request.created_at);
    const assignedCell = document.createElement('td');
    assignedCell.dataset.label = 'Assigned';
    assignedCell.textContent = supportDate(request.assigned_at);
    const statusCell = document.createElement('td');
    statusCell.dataset.label = 'Status';
    statusCell.appendChild(supportElement('span', `support-pill status-${request.status}`, requestStatusLabel(request)));
    const actionCell = document.createElement('td');
    actionCell.dataset.label = 'Action';
    const view = supportElement('button', 'support-view-button', 'View details');
    view.type = 'button';
    view.addEventListener('click', () => selectRequest(request.id));
    actionCell.appendChild(view);
    row.append(idCell, candidateCell, subjectCell, categoryCell, priorityCell, submittedCell, assignedCell, statusCell, actionCell);
    list.appendChild(row);
  }
}

function refreshFilteredView() {
  renderRequestList();
  if (!supportState.requests.some((request) => request.id === supportState.selectedId)) {
    supportState.selectedId = supportState.requests[0]?.id || null;
    supportState.history = [];
  }
  renderRequestList();
  renderRequestDetail();
  if (supportState.selectedId) loadHistory();
}

function addField(parent, labelText, select) {
  const wrapper = supportElement('div', 'support-field');
  const label = supportElement('label', '', labelText);
  label.htmlFor = select.id;
  wrapper.append(label, select);
  parent.appendChild(wrapper);
  return wrapper;
}

function makeSelect(id, options, value) {
  const select = supportElement('select', 'form-select');
  select.id = id;
  for (const [optionValue, labelText] of options) {
    const option = new Option(labelText, optionValue);
    select.add(option);
  }
  select.value = value;
  return select;
}

function makeSaveButton(label, callback) {
  const button = supportElement('button', 'btn btn-sm support-filter-button', label);
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

function appendSectionTitle(container, text) {
  container.appendChild(supportElement('h3', '', text));
}

function renderUpdates(container, request) {
  appendSectionTitle(container, 'Updates');
  if (!request.updates?.length) {
    container.appendChild(supportElement('p', 'support-empty-list', 'No updates have been added.'));
    return;
  }
  for (const update of request.updates) {
    const article = supportElement('article', `support-update${update.visibility === 'internal' ? ' is-internal' : ''}`);
    article.append(
      supportElement('span', 'support-update-label', update.visibility === 'internal' ? 'Internal note' : 'Public update'),
      supportElement('p', '', update.content),
      supportElement('small', '', `${update.author || 'Former team member'} · ${supportDate(update.created_at)}`)
    );
    container.appendChild(article);
  }
}

function renderHistory(container) {
  if (!supportState.history.length) {
    container.appendChild(supportElement('p', 'support-empty-list', 'No history is available.'));
    return;
  }
  const list = supportElement('div', 'support-history');
  for (const entry of supportState.history) {
    const item = supportElement('article', 'support-history-item');
    const action = entry.action.replaceAll('_', ' ');
    item.append(
      supportElement('strong', '', `${action}${entry.field ? ` · ${entry.field.replaceAll('_', ' ')}` : ''}`),
      supportElement('small', '', `${entry.actor_name || 'System'} · ${supportDate(entry.created_at)}`)
    );
    if (entry.old_value !== null || entry.new_value !== null) {
      const change = entry.old_value === null
        ? entry.new_value
        : `${entry.old_value || '—'} → ${entry.new_value || '—'}`;
      if (change) item.appendChild(supportElement('p', '', change));
    }
    list.appendChild(item);
  }
  container.appendChild(list);
}

function renderRequestDetail() {
  const container = document.getElementById('support-detail');
  const request = selectedRequest();
  if (!request) {
    container.replaceChildren();
    const empty = supportElement('div', 'support-empty-detail');
    empty.append(
      supportElement('span', 'material-symbols-outlined', 'inbox'),
      supportElement('h2', '', 'Select a request'),
      supportElement('p', '', 'Choose an incoming request to review its details and activity.')
    );
    container.appendChild(empty);
    return;
  }

  container.replaceChildren();
  const header = supportElement('header', 'support-detail-header');
  const heading = supportElement('div');
  heading.append(
    supportElement('p', 'support-eyebrow', `REQUEST ${request.id}`),
    supportElement('h2', '', request.title),
    supportElement('p', '', `${request.requester_name || 'Youth member'} · ${request.requester_email || ''}`)
  );
  const statusBadge = supportElement('span', `support-pill status-${request.status}`, requestStatusLabel(request));
  header.append(heading, statusBadge);
  container.append(header, supportElement('p', 'support-detail-description', request.description));

  const metadata = supportElement('div', 'support-detail-meta');
  for (const [label, value] of [
    ['Candidate', request.requester_name || 'Youth member'],
    ['Email', request.requester_email || '—'],
    ['Category', request.category],
    ['Priority', request.priority],
    ['Submitted', supportDate(request.created_at)],
    ['Assigned', supportDate(request.assigned_at)],
    ['Assigned to', request.assignee_name || '—'],
    ['Status', requestStatusLabel(request)]
  ]) {
    const item = supportElement('div');
    item.append(supportElement('strong', '', label), supportElement('span', '', value));
    metadata.appendChild(item);
  }
  container.appendChild(metadata);

  const controls = supportElement('div', 'support-controls');
  const status = makeSelect('request-status', [
    ['pending', 'Pending / New'], ['in_review', 'In progress'], ['approved', 'Resolved'], ['rejected', 'Closed']
  ], request.status);
  const statusField = addField(controls, 'Status', status);
  statusField.appendChild(makeSaveButton('Save status', () => saveRequestField(`/requests/${request.id}/review`, { status: status.value }, 'Status updated.')));
  if (!['approved', 'rejected', 'resolved'].includes(request.status)) {
    statusField.appendChild(makeSaveButton('Mark resolved', () => saveRequestField(`/requests/${request.id}/review`, { status: 'approved' }, 'Request marked resolved.')));
  }

  const priority = makeSelect('request-priority', [
    ['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']
  ], request.priority);
  const priorityField = addField(controls, 'Priority', priority);
  priorityField.appendChild(makeSaveButton('Save priority', () => saveRequestField(`/requests/${request.id}/priority`, { priority: priority.value }, 'Priority updated.')));

  if (supportState.isAdmin) {
    const assignmentOptions = [['', 'Unassigned'], ...supportState.staff.map((member) => [member.id, member.full_name])];
    const assignment = makeSelect('request-assignee', assignmentOptions, request.assigned_to || '');
    const assignmentField = addField(controls, 'Assigned to', assignment);
    assignmentField.appendChild(makeSaveButton('Save assignment', async () => {
      try {
        await PortalApi.request(`/requests/${encodeURIComponent(request.id)}/assignment`, {
          method: 'PATCH', body: JSON.stringify({ assigned_to: assignment.value || null })
        });
        await loadRequests();
        await loadHistory();
        showSupportMessage('Assignment updated.');
      } catch (error) {
        showSupportMessage(error.message, true);
      }
    }));
  }
  container.appendChild(controls);

  const updateSection = supportElement('section', 'support-section');
  renderUpdates(updateSection, request);
  const updateForm = supportElement('form', 'support-form');
  const visibility = makeSelect('update-visibility', [['public', 'Send response to candidate'], ['internal', 'Add internal note']], 'public');
  const visibilityLabel = supportElement('label', '', 'Response type');
  visibilityLabel.htmlFor = visibility.id;
  const updateText = supportElement('textarea', 'form-control');
  updateText.id = 'update-content';
  updateText.maxLength = 4000;
  updateText.required = true;
  updateText.placeholder = 'Write a clear response for the candidate…';
  const updateLabel = supportElement('label', '', 'Response');
  updateLabel.htmlFor = updateText.id;
  const updateButton = supportElement('button', 'btn support-filter-button', 'Send response');
  updateButton.type = 'submit';
  updateForm.append(visibilityLabel, visibility, updateLabel, updateText, updateButton);
  updateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitUpdate(request.id, updateText.value, visibility.value, updateButton);
  });
  updateSection.appendChild(updateForm);
  container.appendChild(updateSection);

  const resolutionSection = supportElement('section', 'support-section');
  appendSectionTitle(resolutionSection, 'Resolution');
  const resolutionForm = supportElement('form', 'support-form');
  const resolutionText = supportElement('textarea', 'form-control');
  resolutionText.id = 'request-resolution';
  resolutionText.maxLength = 5000;
  resolutionText.required = true;
  resolutionText.value = request.resolution || '';
  resolutionText.placeholder = 'Record the resolution shared with the requester…';
  const resolutionLabel = supportElement('label', '', 'Resolution summary');
  resolutionLabel.htmlFor = resolutionText.id;
  const resolutionButton = supportElement('button', 'btn support-filter-button', 'Save resolution');
  resolutionButton.type = 'submit';
  resolutionForm.append(resolutionLabel, resolutionText, resolutionButton);
  resolutionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveResolution(request.id, resolutionText.value, resolutionButton);
  });
  resolutionSection.appendChild(resolutionForm);
  container.appendChild(resolutionSection);

  const historySection = supportElement('section', 'support-section');
  const historyHeading = supportElement('div', 'support-history-heading');
  historyHeading.appendChild(supportElement('h3', '', 'Request history'));
  historyHeading.appendChild(makeSaveButton('Refresh history', loadHistory));
  historySection.appendChild(historyHeading);
  renderHistory(historySection);
  container.appendChild(historySection);
}

async function loadHistory() {
  const requestId = supportState.selectedId;
  if (!requestId) return;
  try {
    const result = await PortalApi.request(`/requests/${requestId}/history`);
    if (supportState.selectedId !== requestId) return;
    supportState.history = result.history;
    renderRequestDetail();
  } catch (error) {
    showSupportMessage(error.message, true);
  }
}

async function selectRequest(id) {
  document.getElementById('support-status-filter').value = 'all';
  document.getElementById('support-priority-filter').value = '';
  document.getElementById('support-search').value = '';
  supportState.selectedId = id;
  supportState.history = [];
  renderRequestList();
  renderRequestDetail();
  await loadHistory();
}

async function loadRequests() {
  const params = new URLSearchParams({ assigned: supportState.isAdmin ? 'all' : 'mine' });
  try {
    const result = await PortalApi.request(`/requests?${params}`);
    supportState.allRequests = result.requests;
    updateMetrics();
    renderRequestList();
    if (!supportState.requests.some((request) => request.id === supportState.selectedId)) {
      supportState.selectedId = supportState.requests[0]?.id || null;
      supportState.history = [];
    }
    renderRequestList();
    renderRequestDetail();
    if (supportState.selectedId) await loadHistory();
    clearSupportMessage();
  } catch (error) {
    showSupportMessage(error.message, true);
  }
}

function notificationMessage(notification) {
  const title = notification.title || 'Candidate request';
  const actor = notification.actor_name || 'A user';
  if (notification.action === 'assignment_changed') return `New query assigned: ${title}`;
  if (notification.action === 'update_added') return `Candidate response from ${actor}: ${title}`;
  if (notification.action === 'priority_changed') return `${actor} changed priority: ${title}`;
  if (notification.action === 'status_changed') return `${actor} updated the status: ${title}`;
  return `Request activity: ${title}`;
}

function renderNotifications() {
  const list = document.getElementById('support-notification-list');
  const count = document.getElementById('support-notification-count');
  list.replaceChildren();
  count.textContent = supportState.notifications.length > 9 ? '9+' : String(supportState.notifications.length);
  count.hidden = !supportState.notifications.length;
  if (!supportState.notifications.length) {
    list.appendChild(supportElement('p', 'support-empty-list', 'No recent activity.'));
    return;
  }
  for (const notification of supportState.notifications) {
    const item = supportElement('button', 'support-notification-item');
    item.type = 'button';
    item.append(
      supportElement('strong', '', notificationMessage(notification)),
      supportElement('small', '', `${notification.actor_name || 'System'} · ${supportDate(notification.created_at)}`)
    );
    item.addEventListener('click', () => {
      document.getElementById('support-notifications').hidden = true;
      document.getElementById('support-notifications-toggle').setAttribute('aria-expanded', 'false');
      selectRequest(notification.request_id);
    });
    list.appendChild(item);
  }
}

async function loadNotifications() {
  try {
    const result = await PortalApi.request('/requests/notifications');
    supportState.notifications = result.notifications || [];
    renderNotifications();
  } catch (error) {
    showSupportMessage(error.message, true);
  }
}

async function saveRequestField(path, body, successMessage) {
  try {
    const result = await PortalApi.request(path, { method: 'PATCH', body: JSON.stringify(body) });
    const index = supportState.allRequests.findIndex((request) => request.id === result.request.id);
    if (index >= 0) supportState.allRequests[index] = { ...supportState.allRequests[index], ...result.request };
    updateMetrics();
    renderRequestList();
    renderRequestDetail();
    await loadHistory();
    await loadNotifications();
    showSupportMessage(successMessage);
  } catch (error) {
    showSupportMessage(error.message, true);
  }
}

async function submitUpdate(requestId, content, visibility, button) {
  button.disabled = true;
  try {
    await PortalApi.request(`/requests/${requestId}/updates`, {
      method: 'POST', body: JSON.stringify({ content, visibility })
    });
    await loadRequests();
    showSupportMessage(visibility === 'public' ? 'Public update sent to the requester.' : 'Internal note added.');
  } catch (error) {
    showSupportMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function saveResolution(requestId, resolution, button) {
  button.disabled = true;
  try {
    await PortalApi.request(`/requests/${requestId}/resolution`, {
      method: 'PATCH', body: JSON.stringify({ resolution })
    });
    await loadRequests();
    showSupportMessage('Resolution recorded.');
  } catch (error) {
    showSupportMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function signOutSupport() {
  try {
    await PortalApi.request('/auth/logout', { method: 'POST' });
  } catch (error) {
    showSupportMessage(error.message, true);
  } finally {
    PortalApi.clearSession();
    window.location.replace('../account.html');
  }
}

async function initializeSupportDashboard() {
  const loading = document.getElementById('support-loading');
  if (!PortalApi.getSession()?.access_token) {
    window.location.replace('../account.html?next=staff/dashboard.html');
    return;
  }

  try {
    const profile = await PortalApi.request('/auth/me');
    if (!['staff', 'admin'].includes(profile.user.role)) {
      window.location.replace('../dashboard.html');
      return;
    }
    supportState.profile = profile.user;
    supportState.isAdmin = profile.user.role === 'admin';
    document.getElementById('support-user-name').textContent = profile.user.full_name || 'Team member';
    document.getElementById('support-user-email').textContent = profile.user.email;
    document.getElementById('support-profile-name').textContent = profile.user.full_name || '—';
    document.getElementById('support-profile-email').textContent = profile.user.email || '—';
    document.getElementById('support-profile-role').textContent = profile.user.role === 'admin' ? 'Administrator' : 'Team member';
    if (supportState.isAdmin) {
      document.getElementById('support-page-title').textContent = 'Support operations';
      document.getElementById('support-page-subtitle').textContent = 'Review all requests, assign team members, and track progress.';
      supportState.staff = (await PortalApi.request('/requests/staff')).staff;
    }
    document.getElementById('support-filters').addEventListener('submit', (event) => event.preventDefault());
    document.getElementById('support-search-form').addEventListener('submit', (event) => event.preventDefault());
    document.getElementById('support-search').addEventListener('input', refreshFilteredView);
    document.getElementById('support-status-filter').addEventListener('change', refreshFilteredView);
    document.getElementById('support-priority-filter').addEventListener('change', refreshFilteredView);
    document.getElementById('support-clear-filters').addEventListener('click', () => {
      document.getElementById('support-search').value = '';
      document.getElementById('support-status-filter').value = 'all';
      document.getElementById('support-priority-filter').value = '';
      refreshFilteredView();
    });
    document.getElementById('support-notifications-toggle').addEventListener('click', () => {
      const panel = document.getElementById('support-notifications');
      panel.hidden = !panel.hidden;
      document.getElementById('support-notifications-toggle').setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.getElementById('support-notifications-close').addEventListener('click', () => {
      document.getElementById('support-notifications').hidden = true;
      document.getElementById('support-notifications-toggle').setAttribute('aria-expanded', 'false');
    });
    const profileDialog = document.getElementById('support-profile-dialog');
    document.getElementById('support-profile-open').addEventListener('click', () => profileDialog.showModal());
    document.getElementById('support-profile-close').addEventListener('click', () => profileDialog.close());
    document.getElementById('support-refresh').addEventListener('click', () => {
      loadRequests();
      loadNotifications();
    });
    document.getElementById('support-logout').addEventListener('click', signOutSupport);
    await loadRequests();
    await loadNotifications();
    loading.hidden = true;
    document.getElementById('support-workspace').hidden = false;
    window.setInterval(() => {
      loadRequests();
      loadNotifications();
    }, 30000);
  } catch (error) {
    loading.hidden = true;
    showSupportMessage(error.message, true);
    if (error.status === 401) {
      PortalApi.clearSession();
      window.location.replace('../account.html?next=staff/dashboard.html');
    } else if (error.status === 403) {
      window.location.replace('../dashboard.html');
    }
  }
}

document.addEventListener('DOMContentLoaded', initializeSupportDashboard);
