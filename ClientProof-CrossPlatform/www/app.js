(() => {
  'use strict';

  const STORAGE_KEY = 'clientproof.v1';
  const PROJECT_STATUSES = ['Draft', 'Active', 'Completed', 'Archived'];
  const REVISION_STATUSES = ['Pending', 'Accepted', 'Completed'];
  const DOC_TYPES = {
    scope: 'Project Scope Agreement',
    revisions: 'Revision Request Record',
    approval: 'Final Project Approval Record'
  };

  const root = document.getElementById('viewRoot');
  const modalRoot = document.getElementById('modalRoot');
  const toastRegion = document.getElementById('toastRegion');
  const importFile = document.getElementById('importFile');
  const topbarDate = document.getElementById('topbarDate');

  let state = loadState();
  let activeView = 'dashboard';
  let selectedProjectId = null;
  let docType = 'scope';
  let saving = false;

  topbarDate.textContent = new Intl.DateTimeFormat('en-BD', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  }).format(new Date());

  function emptyState() {
    return { version: 1, projects: [], profile: { businessName: '' } };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      const parsed = JSON.parse(raw);
      const result = validateBackup(parsed, false);
      return result.ok ? result.data : emptyState();
    } catch (error) {
      return emptyState();
    }
  }

  function persist(showError = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      if (showError) toast('Could not save to this browser. Check available storage.', 'error');
      return false;
    }
  }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `cp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowIso() { return new Date().toISOString(); }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function validDateOnly(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function formatDate(value, options = {}) {
    if (!value) return 'Not set';
    const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const date = dateOnly
      ? (() => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); })()
      : new Date(value);
    if (Number.isNaN(date.getTime())) return 'Not set';
    return new Intl.DateTimeFormat('en-BD', {
      day: 'numeric', month: 'short', year: 'numeric', ...options
    }).format(date);
  }

  function formatDateTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-BD', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(date);
  }

  function formatMoney(value) {
    if (value === null || value === undefined || value === '') return 'Not specified';
    return `৳${Number(value).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
  }

  function statusClass(status) {
    return `status-${String(status || 'draft').toLowerCase().replace(/[^a-z]+/g, '-')}`;
  }

  function pill(status) {
    return `<span class="status-pill ${statusClass(status)}">${escapeHtml(status)}</span>`;
  }

  function getProject(id = selectedProjectId) {
    return state.projects.find(project => project.id === id) || null;
  }

  function ensureSelectedProject() {
    if (getProject()) return getProject();
    const sorted = [...state.projects].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    selectedProjectId = sorted[0]?.id || null;
    return getProject();
  }

  function addActivity(project, action, details) {
    if (!Array.isArray(project.activity)) project.activity = [];
    project.activity.push({ id: uid(), date: nowIso(), action, details });
    project.updatedAt = nowIso();
  }

  function toast(message, type = 'success') {
    const node = document.createElement('div');
    node.className = `toast${type === 'error' ? ' error' : ''}`;
    node.textContent = message;
    toastRegion.appendChild(node);
    window.setTimeout(() => node.remove(), 3600);
  }

  const navStack = [];
  function setView(view, isBack) {
    if (!['dashboard', 'create', 'workspace', 'documents'].includes(view)) return;
    if (!isBack && view !== activeView) { navStack.push(activeView); if (navStack.length > 20) navStack.shift(); }
    if (view === 'create') window.__editingProject = null;
    else delete window.__editingProject;
    if ((view === 'workspace' || view === 'documents') && !ensureSelectedProject()) {
      activeView = view;
    } else {
      activeView = view;
    }
    modalRoot.innerHTML = '';
    render();
    root.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    root.classList.remove('view-enter'); void root.offsetWidth; root.classList.add('view-enter');
    haptic();
  }

  function updateNavigation() {
    document.querySelectorAll('[data-view]').forEach(button => {
      button.classList.toggle('active', button.dataset.view === activeView);
      button.setAttribute('aria-current', button.dataset.view === activeView ? 'page' : 'false');
    });
  }

  function render() {
    updateNavigation();
    if (activeView === 'dashboard') root.innerHTML = renderDashboard();
    else if (activeView === 'create') root.innerHTML = renderProjectForm();
    else if (activeView === 'workspace') root.innerHTML = renderWorkspace();
    else if (activeView === 'documents') root.innerHTML = renderDocuments();
  }

  function renderDashboard() {
    const projects = [...state.projects].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const active = projects.filter(project => project.status === 'Active').length;
    const completed = projects.filter(project => project.status === 'Completed').length;
    const recent = projects.slice(0, 6);
    const cards = recent.map(project => `
      <button type="button" class="project-card" data-action="open-project" data-id="${escapeHtml(project.id)}" aria-label="Open ${escapeHtml(project.name)}">
        <div class="project-card-top">
          <div><h3>${escapeHtml(project.name)}</h3><div class="project-client">${escapeHtml(project.client)}</div></div>
          ${pill(project.status)}
        </div>
        <div class="project-card-meta"><span>Deadline <strong>${escapeHtml(formatDate(project.deadline))}</strong></span><span>${project.revisions.length} revision${project.revisions.length === 1 ? '' : 's'}</span></div>
      </button>`).join('');

    return `
      <div class="page-heading">
        <div><p class="eyebrow">OVERVIEW</p><h1>Your projects</h1><p class="subtitle">A clear record of every brief, revision and sign-off.</p></div>
        <button class="btn btn-primary" data-action="new-project" type="button"><span>＋</span> New project</button>
      </div>
      <section class="stats-grid" aria-label="Project totals">
        <article class="stat-card"><div><div class="stat-label">Total projects</div><div class="stat-value">${projects.length}</div><div class="stat-note">All project records</div></div><span class="stat-icon">▦</span></article>
        <article class="stat-card"><div><div class="stat-label">Active projects</div><div class="stat-value">${active}</div><div class="stat-note">Currently in progress</div></div><span class="stat-icon">↗</span></article>
        <article class="stat-card"><div><div class="stat-label">Completed projects</div><div class="stat-value">${completed}</div><div class="stat-note">Marked as completed</div></div><span class="stat-icon">✓</span></article>
      </section>
      <div class="section-head"><div><h2>Recent projects</h2><p>Your latest updated records</p></div>${projects.length > 6 ? `<button class="btn btn-quiet btn-small" data-action="view-all" type="button">View workspace →</button>` : ''}</div>
      ${recent.length ? `<section class="project-list" aria-label="Recent projects">${cards}</section>` : `
        <section class="empty-state"><div class="empty-illustration">＋</div><h3>Your first project starts here</h3><p>Create a project to record its scope, agreed deliverables and included revisions in one place.</p><button class="btn btn-primary" data-action="new-project" type="button">Create a project</button></section>`}
      <section class="settings-panel">
        <div class="section-head"><div><h2>Local data & backups</h2><p>Keep a portable copy of your project records.</p></div></div>
        <div class="panel">
          <div class="notice"><span class="notice-icon">ⓘ</span><div><strong>Your data stays in this browser.</strong> ClientProof stores project details and revision records locally on this device. It does not sync to a server or share records with clients. Clearing browser storage may remove this data, so export a backup periodically.</div></div>
          <div class="data-actions" style="margin-top:14px">
            <button class="btn btn-secondary" data-action="export-data" type="button">↓ Export JSON backup</button>
            <button class="btn btn-secondary" data-action="import-data" type="button">↑ Import backup</button>
            <button class="btn btn-danger" data-action="clear-data" type="button">Clear all data</button>
          </div>
        </div>
      </section>`;
  }

  function renderProjectForm() {
    const project = getProject();
    const editing = activeView === 'create' && Boolean(state.projects.find(item => item.id === selectedProjectId && window.__editingProject === item.id));
    const current = editing ? project : null;
    const deliverables = current?.deliverables?.length ? current.deliverables : [''];
    const field = (label, name, value, options = {}) => `
      <div class="form-field ${options.full ? 'full' : ''}">
        <label for="${name}">${label}${options.required ? ' <span class="required-mark">*</span>' : ''}</label>
        ${options.textarea
          ? `<textarea id="${name}" name="${name}" placeholder="${options.placeholder || ''}" ${options.required ? 'required' : ''} maxlength="2000">${escapeHtml(value || '')}</textarea>`
          : `<input id="${name}" name="${name}" type="${options.type || 'text'}" value="${escapeHtml(value ?? '')}" placeholder="${options.placeholder || ''}" ${options.required ? 'required' : ''} ${options.min !== undefined ? `min="${options.min}"` : ''} ${options.max !== undefined ? `max="${options.max}"` : ''} ${options.step ? `step="${options.step}"` : ''} ${options.maxlength ? `maxlength="${options.maxlength}"` : ''}>`}
        ${options.hint ? `<small class="field-hint">${options.hint}</small>` : ''}
      </div>`;

    return `
      <div class="page-heading"><div><p class="eyebrow">PROJECT SETUP</p><h1>${current ? 'Edit project' : 'Create a project'}</h1><p class="subtitle">Write down what is included before the work begins.</p></div><button class="btn btn-secondary" data-action="back-dashboard" type="button">← Dashboard</button></div>
      <div class="form-layout"><form id="projectForm" class="form-card" novalidate>
        <section class="form-section"><div class="form-section-head"><div><h2>Project details</h2><p>Identify the work and the client.</p></div></div>
          <div class="form-grid">
            ${field('Project name', 'projectName', current?.name, { required: true, placeholder: 'e.g. Brand identity package', maxlength: 120 })}
            ${field('Client name', 'clientName', current?.client, { required: true, placeholder: 'Person or company', maxlength: 120 })}
            ${field('Client contact information', 'clientContact', current?.contact, { placeholder: 'Email or phone (optional)', maxlength: 160 })}
            ${field('Project deadline', 'deadline', current?.deadline, { required: true, type: 'date' })}
            ${field('Project description', 'description', current?.description, { required: true, full: true, textarea: true, placeholder: 'Describe the objective, style direction and agreed project boundaries.' })}
          </div>
        </section>
        <section class="form-section"><div class="form-section-head"><div><h2>Agreed deliverables</h2><p>List each item the client should receive.</p></div></div>
          <div id="deliverableList" class="deliverable-list">${deliverables.map((item, index) => `<div class="deliverable-row"><input type="text" name="deliverable" aria-label="Deliverable ${index + 1}" maxlength="180" placeholder="e.g. Primary logo in SVG and PNG" value="${escapeHtml(item)}"><button class="remove-item" data-action="remove-deliverable" type="button" aria-label="Remove deliverable">×</button></div>`).join('')}</div>
          <button class="add-link" data-action="add-deliverable" type="button">＋ Add another deliverable</button>
        </section>
        <section class="form-section"><div class="form-section-head"><div><h2>Revision terms & fee</h2><p>Set the agreed revision allowance and project fee.</p></div></div>
          <div class="form-grid">
            ${field('Included revisions', 'includedRevisions', current?.includedRevisions ?? 2, { required: true, type: 'number', min: 0, max: 1000, step: 1, hint: 'Only accepted or completed requests count as used.' })}
            ${field('Project fee (BDT)', 'projectFee', current?.fee ?? '', { type: 'number', min: 0, max: 1000000000, step: '0.01', placeholder: 'Optional' })}
          </div>
        </section>
        <div class="form-actions"><button class="btn btn-secondary" data-action="back-dashboard" type="button">Cancel</button><button class="btn btn-primary" type="submit" id="saveProjectButton">${current ? 'Save changes' : 'Save project'} <span>→</span></button></div>
      </form></div>`;
  }

  function renderWorkspace() {
    const project = ensureSelectedProject();
    if (!project) {
      return `<div class="page-heading"><div><p class="eyebrow">PROJECT WORKSPACE</p><h1>No project selected</h1><p class="subtitle">Create a project to start tracking its scope and revisions.</p></div></div><section class="empty-state"><div class="empty-illustration">▤</div><h3>Your workspace is ready</h3><p>Project details, revision requests and activity history will appear here.</p><button class="btn btn-primary" data-action="new-project" type="button">Create a project</button></section>`;
    }
    const used = project.revisions.filter(revision => ['Accepted', 'Completed'].includes(revision.status)).length;
    const remaining = Math.max(0, Number(project.includedRevisions) - used);
    const sortedRevisions = [...project.revisions].sort((a, b) => {
      const dateCompare = String(a.date).localeCompare(String(b.date));
      return dateCompare || String(a.createdAt).localeCompare(String(b.createdAt));
    });
    const revisionCards = sortedRevisions.map((revision, index) => {
      const over = index >= Number(project.includedRevisions);
      return `<article class="revision-card ${over ? 'over-limit' : ''}">
        <div class="revision-card-top"><div><h3>Request ${index + 1}</h3><p>${escapeHtml(revision.description)}</p><span class="revision-date">Requested ${escapeHtml(formatDate(revision.date))}</span></div>${pill(revision.status)}</div>
        ${over ? `<span class="over-limit-label">! Beyond included allowance</span>` : ''}
        <div class="revision-card-actions"><label class="visually-hidden" for="revision-status-${escapeHtml(revision.id)}">Revision status</label><select id="revision-status-${escapeHtml(revision.id)}" data-action="revision-status" data-id="${escapeHtml(revision.id)}" aria-label="Update request status">${REVISION_STATUSES.map(status => `<option value="${status}" ${revision.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select><button class="btn btn-quiet btn-small" data-action="edit-revision" data-id="${escapeHtml(revision.id)}" type="button">Edit</button><button class="btn btn-quiet btn-small" data-action="delete-revision" data-id="${escapeHtml(revision.id)}" type="button">Delete</button></div>
      </article>`;
    }).join('');
    const activities = [...(project.activity || [])].sort((a, b) => new Date(b.date) - new Date(a.date)).map(item => `<div class="activity-item"><span class="activity-marker"></span><div class="activity-copy"><strong>${escapeHtml(item.action)}</strong><span>${escapeHtml(item.details)} · ${escapeHtml(formatDateTime(item.date))}</span></div></div>`).join('');
    const isArchived = project.status === 'Archived';

    return `
      <div class="workspace-head"><div><p class="eyebrow">PROJECT WORKSPACE</p><div class="workspace-title"><h1>${escapeHtml(project.name)}</h1>${pill(project.status)}</div><p class="subtitle">Client: ${escapeHtml(project.client)}</p></div>
        <div class="workspace-actions"><button class="btn btn-secondary btn-small" data-action="edit-project" type="button">Edit details</button><button class="btn btn-secondary btn-small" data-action="go-documents" type="button">Document center</button><button class="btn btn-secondary btn-small" data-action="toggle-archive" type="button">${isArchived ? 'Unarchive' : 'Archive'}</button><button class="btn btn-danger btn-small" data-action="delete-project" type="button">Delete</button></div>
      </div>
      <div class="workspace-grid">
        <div>
          <section class="panel"><div class="panel-title"><h2>Project information</h2><small>Last updated ${escapeHtml(formatDateTime(project.updatedAt))}</small></div>
            <div class="detail-grid">
              <div class="detail-item"><span class="detail-label">Client</span><div class="detail-value">${escapeHtml(project.client)}</div></div>
              <div class="detail-item"><span class="detail-label">Contact</span><div class="detail-value">${escapeHtml(project.contact || 'Not provided')}</div></div>
              <div class="detail-item"><span class="detail-label">Deadline</span><div class="detail-value">${escapeHtml(formatDate(project.deadline))}</div></div>
              <div class="detail-item"><span class="detail-label">Project fee</span><div class="detail-value">${escapeHtml(formatMoney(project.fee))}</div></div>
              <div class="detail-item full"><span class="detail-label">Description</span><div class="detail-value">${escapeHtml(project.description)}</div></div>
              <div class="detail-item full"><span class="detail-label">Agreed deliverables</span><ul class="deliverable-display">${project.deliverables.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>
              <div class="detail-item full"><span class="detail-label">Project status</span><select class="select-control" data-action="project-status" aria-label="Project status" style="max-width:220px">${PROJECT_STATUSES.map(status => `<option value="${status}" ${status === project.status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
            </div>
          </section>
          <section class="panel"><div class="panel-title"><h2>Revision requests</h2><button class="btn btn-primary btn-small" data-action="add-revision" type="button">＋ Add request</button></div>
            ${revisionCards ? `<div class="revision-list">${revisionCards}</div>` : `<div class="empty-state" style="padding:27px 16px"><div class="empty-illustration">↻</div><h3>No revision requests yet</h3><p>Log every change request here to keep the agreed scope visible.</p><button class="btn btn-secondary btn-small" data-action="add-revision" type="button">Add first request</button></div>`}
          </section>
        </div>
        <div>
          <section class="panel"><div class="panel-title"><h2>Revision allowance</h2><small>Scope terms</small></div>
            <div class="revision-stats"><div class="revision-stat"><strong>${Number(project.includedRevisions)}</strong><span>Included</span></div><div class="revision-stat used"><strong>${used}</strong><span>Used</span></div><div class="revision-stat remaining"><strong>${remaining}</strong><span>Remaining</span></div></div>
            <p class="revision-note">Used = accepted or completed requests. Pending requests do not consume the allowance until accepted. Requests are flagged by their chronological position against the included total.</p>
          </section>
          <section class="panel"><div class="panel-title"><h2>Activity history</h2><small>${(project.activity || []).length} events</small></div>
            ${activities ? `<div class="activity-list">${activities}</div>` : `<p class="subtitle">No activity recorded yet.</p>`}
          </section>
          <section class="panel"><div class="panel-title"><h2>Project records</h2></div><p class="subtitle" style="margin-bottom:13px">Create a print-ready scope, revision or final approval record.</p><button class="btn btn-secondary btn-block" data-action="go-documents" type="button">Open document center →</button></section>
        </div>
      </div>`;
  }

  function renderDocuments() {
    const project = ensureSelectedProject();
    if (!project) {
      return `<div class="page-heading"><div><p class="eyebrow">DOCUMENT CENTER</p><h1>Project documents</h1><p class="subtitle">Generate clean, print-ready project records.</p></div></div><section class="empty-state"><div class="empty-illustration">▧</div><h3>No projects to document</h3><p>Create a project first. Its scope, revisions and current status will be used in the document preview.</p><button class="btn btn-primary" data-action="new-project" type="button">Create a project</button></section>`;
    }
    const choices = [
      ['scope', 'Scope agreement'], ['revisions', 'Revision record'], ['approval', 'Final approval']
    ];
    return `
      <div class="page-heading"><div><p class="eyebrow">DOCUMENT CENTER</p><h1>Project documents</h1><p class="subtitle">Generate a professional record from the latest saved project details.</p></div><button class="btn btn-secondary" data-action="back-workspace" type="button">← Workspace</button></div>
      <div class="toolbar-row"><div class="form-field"><label for="documentProject">Project</label><select id="documentProject" class="select-control">${[...state.projects].sort((a,b) => a.name.localeCompare(b.name)).map(item => `<option value="${escapeHtml(item.id)}" ${item.id === project.id ? 'selected' : ''}>${escapeHtml(item.name)} — ${escapeHtml(item.client)}</option>`).join('')}</select></div><span class="subtitle">Preview updates from saved records.</span></div>
      <div class="doc-type-list" role="group" aria-label="Document type">${choices.map(([key, label]) => `<button class="doc-type-btn ${docType === key ? 'active' : ''}" data-action="choose-doc-type" data-type="${key}" type="button" aria-pressed="${docType === key}">${label}</button>`).join('')}</div>
      <div class="doc-settings"><div class="form-field"><label for="businessName">Your name / business name</label><input id="businessName" type="text" maxlength="120" placeholder="Enter your name or studio" value="${escapeHtml(state.profile.businessName || '')}"><small class="field-hint">Appears as the document preparer. Saved on this device.</small></div><button class="btn btn-secondary" data-action="save-business-name" type="button">Save name</button></div>
      <div id="documentPreview">${renderDocumentMarkup(project, docType)}</div>
      <div class="doc-toolbar"><button class="btn btn-secondary" data-action="back-workspace" type="button">Back to project</button><button class="btn btn-primary" data-action="print-document" type="button" id="savePdfButton">⬇ Save as PDF</button></div>
      <p class="mobile-pdf-hint">${native ? 'The PDF is saved to Documents/ClientProof and you can share or open it right away.' : 'The PDF downloads to your device.'} It is not sent to your client.</p>`;
  }

  function renderDocumentMarkup(project, type) {
    const preparedBy = state.profile.businessName || 'Not provided';
    const nowDate = formatDate(new Date().toISOString());
    const docNumber = `CP-${String(project.id).replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase() || 'RECORD'}`;
    const heading = DOC_TYPES[type] || DOC_TYPES.scope;
    let content = '';

    const info = `
      <div class="doc-info-grid">
        <div class="doc-info-item"><small>Client</small><strong>${escapeHtml(project.client)}</strong></div>
        <div class="doc-info-item"><small>Prepared by</small><strong>${escapeHtml(preparedBy)}</strong></div>
        <div class="doc-info-item"><small>Project</small><strong>${escapeHtml(project.name)}</strong></div>
        <div class="doc-info-item"><small>Project status</small><strong>${escapeHtml(project.status)}</strong></div>
      </div>`;

    if (type === 'scope') {
      content = `${info}
        <section class="doc-section"><h3>Project overview</h3><p>${escapeHtml(project.description)}</p></section>
        <section class="doc-section"><h3>Agreed deliverables</h3><ol class="doc-list">${project.deliverables.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ol></section>
        <section class="doc-section"><h3>Schedule & fee</h3><p><strong>Target deadline:</strong> ${escapeHtml(formatDate(project.deadline))}</p><p><strong>Project fee:</strong> ${escapeHtml(formatMoney(project.fee))}</p></section>
        <section class="doc-section"><h3>Revision terms</h3><p>This project includes ${Number(project.includedRevisions)} revision${Number(project.includedRevisions) === 1 ? '' : 's'}. A revision is a requested change to the agreed deliverables. Requests outside the included allowance are identified separately and may require a separately agreed scope or fee before work proceeds.</p><p>New deliverables, a change in the original direction, or work not listed above are not automatically included in this revision allowance.</p></section>
        <section class="doc-section"><h3>Record acknowledgement</h3><p>This document records the project scope and terms entered in ClientProof. It is intended as a practical project record and is not an electronic signature or a statement that either party has legally accepted it.</p><div class="doc-ack-grid"><div class="doc-ack-line">Client acknowledgement — offline</div><div class="doc-ack-line">Prepared by — offline</div></div></section>`;
    } else if (type === 'revisions') {
      const ordered = [...project.revisions].sort((a,b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt).localeCompare(String(b.createdAt)));
      const rows = ordered.map((revision, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(formatDate(revision.date))}</td><td>${escapeHtml(revision.description)}</td><td>${escapeHtml(revision.status)}</td><td>${index >= Number(project.includedRevisions) ? 'Beyond allowance' : 'Within allowance'}</td></tr>`).join('');
      const used = project.revisions.filter(revision => ['Accepted', 'Completed'].includes(revision.status)).length;
      content = `${info}
        <section class="doc-section"><h3>Revision allowance summary</h3><p><strong>Included:</strong> ${Number(project.includedRevisions)} &nbsp; <strong>Used (accepted/completed):</strong> ${used} &nbsp; <strong>Remaining:</strong> ${Math.max(0, Number(project.includedRevisions) - used)}</p><p>Pending requests are not counted as used until accepted. Chronological requests beyond the included total are marked in this record.</p></section>
        <section class="doc-section"><h3>Request register</h3>${rows ? `<table class="doc-table"><thead><tr><th>#</th><th>Date</th><th>Description</th><th>Status</th><th>Allowance</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No revision requests have been recorded for this project.</p>'}</section>
        <section class="doc-section"><h3>Record note</h3><p>This report reflects the revision entries saved in ClientProof at the time of printing. It does not represent an electronic signature or automated client approval.</p></section>`;
    } else {
      const used = project.revisions.filter(revision => ['Accepted', 'Completed'].includes(revision.status)).length;
      const allDone = project.status === 'Completed';
      content = `${info}
        <section class="doc-section"><h3>Completion summary</h3><p>This record captures the current completion status for <strong>${escapeHtml(project.name)}</strong>.</p><p><strong>Recorded status:</strong> ${escapeHtml(project.status)}</p><p><strong>Approval record date:</strong> ${escapeHtml(nowDate)}</p><p><strong>Included revisions:</strong> ${Number(project.includedRevisions)} &nbsp; <strong>Accepted or completed requests:</strong> ${used}</p></section>
        <section class="doc-section"><h3>Deliverables on record</h3><ol class="doc-list">${project.deliverables.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ol></section>
        <section class="doc-section"><h3>Final project record</h3><p>${allDone ? 'The project is marked Completed in the local project record.' : 'The project is not currently marked Completed. This document is a status snapshot only; update the project status after the work has been reviewed and the appropriate approval has been obtained.'}</p><p>This document records the current information entered by the preparer. It is not an electronic signature, does not verify a client identity, and does not itself create a legally binding approval.</p></section>
        <section class="doc-section"><h3>Offline acknowledgement</h3><div class="doc-ack-grid"><div class="doc-ack-line">Client acknowledgement — offline</div><div class="doc-ack-line">Prepared by — offline</div></div></section>`;
    }

    return `<div class="doc-paper-wrap"><article class="document-page">
      <header class="doc-header"><div class="doc-brand"><span class="doc-logo">CP</span><div><strong>ClientProof</strong><small>Project documentation</small></div></div><div class="doc-meta"><small>Document reference</small><strong>${escapeHtml(docNumber)}</strong><small style="margin-top:7px">Generated</small><strong>${escapeHtml(nowDate)}</strong></div></header>
      <h2 class="doc-title">${escapeHtml(heading)}</h2><p class="doc-subtitle">A project record for clear expectations and a traceable workflow.</p>
      ${content}
      <footer class="doc-footer">Prepared with ClientProof · Stored and generated locally in the current browser. This document reflects the information entered by the preparer and should be reviewed by the parties before use.</footer>
    </article></div>`;
  }

  function renderRevisionModal(revision = null) {
    const editing = Boolean(revision);
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="modal-backdrop">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="revisionModalTitle">
          <div class="modal-head"><div><h2 id="revisionModalTitle">${editing ? 'Edit revision request' : 'Add revision request'}</h2><p>Record the request and its current status.</p></div><button class="modal-close" data-action="close-modal" type="button" aria-label="Close">×</button></div>
          <form id="revisionForm" class="modal-form" novalidate>
            <input type="hidden" name="revisionId" value="${escapeHtml(revision?.id || '')}">
            <div class="form-field"><label for="revisionDate">Request date <span class="required-mark">*</span></label><input id="revisionDate" name="revisionDate" type="date" required value="${escapeHtml(revision?.date || new Date().toISOString().slice(0,10))}"></div>
            <div class="form-field"><label for="revisionDescription">Request description <span class="required-mark">*</span></label><textarea id="revisionDescription" name="revisionDescription" required maxlength="2000" placeholder="Describe the requested change clearly.">${escapeHtml(revision?.description || '')}</textarea></div>
            <div class="form-field"><label for="revisionState">Status</label><select id="revisionState" name="revisionState">${REVISION_STATUSES.map(status => `<option value="${status}" ${revision?.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
            <div class="form-actions"><button class="btn btn-secondary" data-action="close-modal" type="button">Cancel</button><button class="btn btn-primary" type="submit">${editing ? 'Save request' : 'Add request'}</button></div>
          </form>
        </section>
      </div>`;
    const dateInput = document.getElementById('revisionDate');
    if (dateInput) dateInput.focus({ preventScroll: true });
  }

  function openProjectEdit() {
    const project = getProject();
    if (!project) return;
    window.__editingProject = project.id;
    activeView = 'create';
    render();
    root.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleProjectSubmit(form) {
    if (saving || form.dataset.busy === 'true') return;
    saving = true;
    form.dataset.busy = 'true';
    const button = document.getElementById('saveProjectButton');
    if (button) button.disabled = true;
    try {
      const data = new FormData(form);
      const name = String(data.get('projectName') || '').trim();
      const client = String(data.get('clientName') || '').trim();
      const contact = String(data.get('clientContact') || '').trim();
      const deadline = String(data.get('deadline') || '').trim();
      const description = String(data.get('description') || '').trim();
      const deliverables = [...form.querySelectorAll('input[name="deliverable"]')].map(input => input.value.trim()).filter(Boolean);
      const includedRaw = String(data.get('includedRevisions') || '').trim();
      const feeRaw = String(data.get('projectFee') || '').trim();
      const included = Number(includedRaw);
      const fee = feeRaw === '' ? null : Number(feeRaw);

      if (!name || !client || !description) throw new Error('Complete all required project fields.');
      if (!deadline) throw new Error('Enter a project deadline.');
      if (!validDateOnly(deadline)) throw new Error('Enter a valid project deadline.');
      if (!deliverables.length) throw new Error('Add at least one agreed deliverable.');
      if (!includedRaw) throw new Error('Enter the included revision count.');
      if (!Number.isInteger(included) || included < 0 || included > 1000) throw new Error('Included revisions must be a whole number from 0 to 1,000.');
      if (feeRaw !== '' && (!Number.isFinite(fee) || fee < 0 || fee > 1000000000)) throw new Error('Enter a valid non-negative project fee.');
      if (name.length > 120 || client.length > 120 || contact.length > 160 || description.length > 2000) throw new Error('One or more fields exceed the allowed length.');

      const editId = window.__editingProject;
      if (editId) {
        const project = state.projects.find(item => item.id === editId);
        if (!project) throw new Error('The project could not be found.');
        Object.assign(project, { name, client, contact, deadline, description, deliverables, includedRevisions: included, fee });
        addActivity(project, 'Project details updated', 'Project scope, terms or details were edited.');
        selectedProjectId = project.id;
        delete window.__editingProject;
        persist();
        toast('Project details updated.');
        activeView = 'workspace';
      } else {
        const project = {
          id: uid(), name, client, contact, deadline, description, deliverables,
          includedRevisions: included, fee, status: 'Draft', revisions: [], activity: [],
          createdAt: nowIso(), updatedAt: nowIso()
        };
        addActivity(project, 'Project created', 'Initial project scope and revision terms saved.');
        state.projects.push(project);
        selectedProjectId = project.id;
        persist();
        toast('Project created successfully.');
        activeView = 'workspace';
      }
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (error) {
      toast(error.message || 'Could not save the project.', 'error');
      form.dataset.busy = 'false';
      if (button) button.disabled = false;
    } finally {
      saving = false;
    }
  }

  function handleRevisionSubmit(form) {
    const project = getProject();
    if (!project) return;
    if (saving || form.dataset.busy === 'true') return;
    saving = true;
    form.dataset.busy = 'true';
    try {
      const data = new FormData(form);
      const id = String(data.get('revisionId') || '').trim();
      const date = String(data.get('revisionDate') || '').trim();
      const description = String(data.get('revisionDescription') || '').trim();
      const status = String(data.get('revisionState') || 'Pending');
      if (!validDateOnly(date)) throw new Error('Enter a valid revision request date.');
      if (!description) throw new Error('Enter a description for the revision request.');
      if (!REVISION_STATUSES.includes(status)) throw new Error('Select a valid revision status.');
      if (description.length > 2000) throw new Error('The revision description is too long.');

      if (id) {
        const revision = project.revisions.find(item => item.id === id);
        if (!revision) throw new Error('The revision request could not be found.');
        Object.assign(revision, { date, description, status, updatedAt: nowIso() });
        addActivity(project, 'Revision request edited', `Request dated ${formatDate(date)} was updated.`);
        toast('Revision request updated.');
      } else {
        project.revisions.push({ id: uid(), date, description, status, createdAt: nowIso(), updatedAt: nowIso() });
        addActivity(project, 'Revision request added', `Request dated ${formatDate(date)} was added as ${status}.`);
        toast('Revision request added.');
      }
      persist();
      modalRoot.innerHTML = '';
      render();
    } catch (error) {
      toast(error.message || 'Could not save the revision request.', 'error');
      form.dataset.busy = 'false';
    } finally {
      saving = false;
    }
  }

  function validateBackup(parsed, strict = true) {
    const fail = message => ({ ok: false, message });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('Backup must be a JSON object.');
    if (parsed.version !== 1 || !Array.isArray(parsed.projects)) return fail('This file is not a supported ClientProof backup.');
    const projects = [];
    const seen = new Set();
    for (const raw of parsed.projects) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('A project entry is invalid.');
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : uid();
      if (seen.has(id)) return fail('The backup contains duplicate project IDs.');
      seen.add(id);
      const required = ['name', 'client', 'description'];
      if (required.some(key => typeof raw[key] !== 'string' || !raw[key].trim())) return fail('A project is missing its name, client or description.');
      if (!validDateOnly(raw.deadline)) return fail('A project has an invalid deadline.');
      if (!Array.isArray(raw.deliverables) || !raw.deliverables.length || raw.deliverables.some(item => typeof item !== 'string' || !item.trim())) return fail('A project has invalid deliverables.');
      const included = Number(raw.includedRevisions);
      if (!Number.isInteger(included) || included < 0 || included > 1000) return fail('A project has an invalid revision allowance.');
      if (!PROJECT_STATUSES.includes(raw.status)) return fail('A project has an invalid status.');
      if (raw.fee !== null && raw.fee !== undefined && (typeof raw.fee !== 'number' || !Number.isFinite(raw.fee) || raw.fee < 0)) return fail('A project has an invalid fee.');
      if (!Array.isArray(raw.revisions || [])) return fail('A project has invalid revision records.');
      const revisions = [];
      for (const item of (raw.revisions || [])) {
        if (!item || typeof item !== 'object' || !validDateOnly(item.date) || typeof item.description !== 'string' || !item.description.trim() || !REVISION_STATUSES.includes(item.status)) return fail('A revision record is invalid.');
        revisions.push({
          id: typeof item.id === 'string' && item.id ? item.id : uid(),
          date: item.date,
          description: item.description.trim().slice(0, 2000),
          status: item.status,
          createdAt: validTimestamp(item.createdAt) ? item.createdAt : nowIso(),
          updatedAt: validTimestamp(item.updatedAt) ? item.updatedAt : validTimestamp(item.createdAt) ? item.createdAt : nowIso()
        });
      }
      const activity = Array.isArray(raw.activity) ? raw.activity.filter(item => item && typeof item.action === 'string' && typeof item.details === 'string').map(item => ({
        id: typeof item.id === 'string' && item.id ? item.id : uid(),
        date: validTimestamp(item.date) ? item.date : nowIso(),
        action: item.action.slice(0, 120), details: item.details.slice(0, 500)
      })) : [];
      projects.push({
        id, name: raw.name.trim().slice(0, 120), client: raw.client.trim().slice(0, 120),
        contact: typeof raw.contact === 'string' ? raw.contact.slice(0, 160) : '',
        deadline: raw.deadline, description: raw.description.trim().slice(0, 2000),
        deliverables: raw.deliverables.map(item => item.trim().slice(0,180)).filter(Boolean),
        includedRevisions: included, fee: raw.fee === null || raw.fee === undefined ? null : Number(raw.fee),
        status: raw.status, prevStatus: PROJECT_STATUSES.includes(raw.prevStatus) ? raw.prevStatus : undefined, revisions,
        activity,
        createdAt: validTimestamp(raw.createdAt) ? raw.createdAt : nowIso(),
        updatedAt: validTimestamp(raw.updatedAt) ? raw.updatedAt : validTimestamp(raw.createdAt) ? raw.createdAt : nowIso()
      });
    }
    const businessName = parsed.profile && typeof parsed.profile.businessName === 'string' ? parsed.profile.businessName.slice(0, 120) : '';
    return { ok: true, data: { version: 1, projects, profile: { businessName } } };
  }

  function validTimestamp(value) {
    return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
  }

  async function exportBackup() {
    const payload = { ...state, exportedAt: nowIso(), app: 'ClientProof' };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    try { await finishFile(blob, `clientproof-backup-${new Date().toISOString().slice(0,10)}.json`, 'application/json'); }
    catch (error) { toast('Could not export the backup.', 'error'); }
  }

  async function importBackup(file) {
    try {
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) throw new Error('Backup file is larger than 5 MB.');
      const textContent = await file.text();
      let parsed;
      try { parsed = JSON.parse(textContent); } catch { throw new Error('The selected file is not valid JSON.'); }
      const validated = validateBackup(parsed);
      if (!validated.ok) throw new Error(validated.message);
      const count = validated.data.projects.length;
      if (!window.confirm(`Import ${count} project${count === 1 ? '' : 's'}? This replaces the current local ClientProof records.`)) return;
      state = validated.data;
      selectedProjectId = null;
      persist();
      activeView = 'dashboard';
      render();
      toast(`Imported ${count} project${count === 1 ? '' : 's'} successfully.`);
    } catch (error) {
      toast(error.message || 'Could not import this backup.', 'error');
    } finally {
      importFile.value = '';
    }
  }

  function handleClick(event) {
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) {
      setView(viewButton.dataset.view);
      return;
    }
    const link = event.target.closest('[data-view-link]');
    if (link) {
      event.preventDefault();
      setView(link.dataset.viewLink);
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    const id = actionButton.dataset.id;
    switch (action) {
      case 'new-project':
        window.__editingProject = null;
        setView('create');
        break;
      case 'back-dashboard':
        delete window.__editingProject;
        setView('dashboard');
        break;
      case 'back-workspace':
        setView('workspace');
        break;
      case 'view-all':
        ensureSelectedProject();
        setView('workspace');
        break;
      case 'open-project':
        selectedProjectId = id;
        delete window.__editingProject;
        setView('workspace');
        break;
      case 'edit-project':
        openProjectEdit();
        break;
      case 'go-documents':
        setView('documents');
        break;
      case 'add-deliverable': {
        const list = document.getElementById('deliverableList');
        if (!list) break;
        const row = document.createElement('div');
        row.className = 'deliverable-row';
        const index = list.children.length + 1;
        row.innerHTML = `<input type="text" name="deliverable" aria-label="Deliverable ${index}" maxlength="180" placeholder="Describe another deliverable"><button class="remove-item" data-action="remove-deliverable" type="button" aria-label="Remove deliverable">×</button>`;
        list.appendChild(row);
        row.querySelector('input').focus();
        break;
      }
      case 'remove-deliverable': {
        const list = document.getElementById('deliverableList');
        const row = actionButton.closest('.deliverable-row');
        if (list && row) {
          if (list.children.length === 1) row.querySelector('input').value = '';
          else row.remove();
        }
        break;
      }
      case 'add-revision':
        renderRevisionModal();
        break;
      case 'edit-revision': {
        const project = getProject();
        const revision = project?.revisions.find(item => item.id === id);
        if (revision) renderRevisionModal(revision);
        break;
      }
      case 'delete-revision': {
        const project = getProject();
        const revision = project?.revisions.find(item => item.id === id);
        if (project && revision && window.confirm('Delete this revision request? This cannot be undone.')) {
          project.revisions = project.revisions.filter(item => item.id !== id);
          addActivity(project, 'Revision request deleted', `Request dated ${formatDate(revision.date)} was removed.`);
          persist(); render(); toast('Revision request deleted.');
        }
        break;
      }
      case 'delete-project': {
        const project = getProject();
        if (project && window.confirm(`Delete “${project.name}” and all its revision records? This cannot be undone.`)) {
          state.projects = state.projects.filter(item => item.id !== project.id);
          selectedProjectId = null;
          persist(); setView('dashboard'); toast('Project deleted.');
        }
        break;
      }
      case 'toggle-archive': {
        const project = getProject();
        if (project) {
          const next = project.status === 'Archived' ? (PROJECT_STATUSES.includes(project.prevStatus) && project.prevStatus !== 'Archived' ? project.prevStatus : 'Draft') : 'Archived';
          if (next === 'Archived') project.prevStatus = project.status;
          if (project.status === 'Archived' && !window.confirm('Unarchive this project and restore its previous status?')) break;
          project.status = next;
          addActivity(project, next === 'Archived' ? 'Project archived' : 'Project unarchived', `Project status changed to ${next}.`);
          persist(); render(); toast(next === 'Archived' ? 'Project archived.' : `Project restored to ${next}.`);
        }
        break;
      }
      case 'choose-doc-type':
        if (['scope', 'revisions', 'approval'].includes(actionButton.dataset.type)) { docType = actionButton.dataset.type; render(); }
        break;
      case 'save-business-name': {
        const input = document.getElementById('businessName');
        if (input) {
          state.profile.businessName = input.value.trim().slice(0,120);
          persist(); toast('Document name saved on this device.');
        }
        break;
      }
      case 'print-document':
        savePdf(actionButton);
        break;
      case 'share-file':
        shareLast();
        break;
      case 'export-data':
        exportBackup();
        break;
      case 'import-data':
        importFile.click();
        break;
      case 'clear-data':
        if (window.confirm('Clear every ClientProof project and local document name from this browser? Export a backup first if you may need these records later.')) {
          state = emptyState(); selectedProjectId = null; delete window.__editingProject;
          persist(); setView('dashboard'); toast('All local ClientProof data cleared.');
        }
        break;
      case 'close-modal':
        modalRoot.innerHTML = '';
        break;
      case 'modal-backdrop':
        if (event.target === actionButton) modalRoot.innerHTML = '';
        break;
      default:
        break;
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (target.dataset.action === 'project-status') {
      const project = getProject();
      const next = target.value;
      if (project && PROJECT_STATUSES.includes(next) && project.status !== next) {
        const previous = project.status;
        project.status = next;
        addActivity(project, 'Project status changed', `${previous} → ${next}.`);
        persist(); render(); toast(`Project status changed to ${next}.`);
      }
    } else if (target.dataset.action === 'revision-status') {
      const project = getProject();
      const revision = project?.revisions.find(item => item.id === target.dataset.id);
      const next = target.value;
      if (project && revision && REVISION_STATUSES.includes(next) && revision.status !== next) {
        const previous = revision.status;
        revision.status = next; revision.updatedAt = nowIso();
        addActivity(project, 'Revision status updated', `${formatDate(revision.date)}: ${previous} → ${next}.`);
        persist(); render(); toast(`Revision marked ${next.toLowerCase()}.`);
      }
    } else if (target.id === 'documentProject') {
      selectedProjectId = target.value;
      render();
    } else if (target.id === 'businessName') {
      // Save via the explicit button to avoid accidental profile changes while typing.
    }
  }

  function handleSubmit(event) {
    if (event.target.id === 'projectForm') {
      event.preventDefault();
      handleProjectSubmit(event.target);
    } else if (event.target.id === 'revisionForm') {
      event.preventDefault();
      handleRevisionSubmit(event.target);
    }
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modalRoot.innerHTML) modalRoot.innerHTML = '';
  });
  importFile.addEventListener('change', event => importBackup(event.target.files?.[0]));


  // ---------- Android / native helpers ----------
  const Cap = window.Capacitor;
  const native = Boolean(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  const plug = name => (Cap && Cap.Plugins && Cap.Plugins[name]) || null;
  let pdfBusy = false;
  let lastFile = null;

  function haptic() {
    try { const h = plug('Haptics'); if (h) h.impact({ style: 'LIGHT' }); } catch (e) { /* optional */ }
  }
  function fileSafe(text) {
    return String(text).replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'record';
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function shareLast() {
    const share = plug('Share');
    if (!share || !lastFile) return;
    try { await share.share({ title: lastFile.name, url: lastFile.uri, dialogTitle: 'Open or share' }); }
    catch (error) { /* user dismissed the share sheet */ }
  }

  async function finishFile(blob, name, mime) {
    if (!native) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = name;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast(`${name} downloaded.`);
      return;
    }
    const fs = plug('Filesystem');
    if (!fs) throw new Error('Filesystem plugin missing');
    const data = await blobToBase64(blob);
    let uri; let saved = false;
    try {
      const result = await fs.writeFile({ path: `ClientProof/${name}`, data, directory: 'DOCUMENTS', recursive: true });
      uri = result.uri; saved = true;
    } catch (error) {
      const result = await fs.writeFile({ path: name, data, directory: 'CACHE' });
      uri = result.uri;
    }
    lastFile = { uri, name, mime };
    const kb = Math.max(1, Math.round(blob.size / 1024));
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="fileTitle">
      <div class="file-done"><div class="file-check">✓</div><h2 id="fileTitle">${saved ? 'Saved to your device' : 'File ready'}</h2>
      <p class="subtitle">${escapeHtml(name)} · ${kb} KB</p>
      <p class="subtitle">${saved ? 'Location: Documents/ClientProof' : 'Choose where to save or send it from the share menu.'}</p></div>
      <div class="form-actions"><button class="btn btn-secondary" data-action="close-modal" type="button">Done</button><button class="btn btn-primary" data-action="share-file" type="button">Open / Share</button></div></section></div>`;
    if (!saved) shareLast();
  }

  async function buildPdf(project, type) {
    if (!window.html2canvas || !window.jspdf) throw new Error('PDF libraries missing');
    const stage = document.createElement('div');
    stage.className = 'pdf-stage';
    stage.innerHTML = renderDocumentMarkup(project, type);
    document.body.appendChild(stage);
    try {
      const page = stage.querySelector('.document-page');
      const scale = 2;
      const canvas = await window.html2canvas(page, { scale, backgroundColor: '#ffffff', logging: false });
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
      const PW = 210, PH = 297, M = 12;
      const pxPerMm = canvas.width / PW;
      const pageH = Math.floor((PH - M * 2) * pxPerMm);
      const origin = page.getBoundingClientRect().top;
      const blocks = [...page.querySelectorAll('.doc-section, .doc-info-grid, tr, li')].map(el => {
        const r = el.getBoundingClientRect();
        return [(r.top - origin) * scale, (r.bottom - origin) * scale];
      });
      let y = 0; let first = true;
      while (y < canvas.height - 2) {
        let end = Math.min(y + pageH, canvas.height);
        if (end < canvas.height) {
          const cuts = blocks.filter(([top, bottom]) => top > y + pageH * 0.35 && top < end && bottom > end).map(b => b[0]);
          if (cuts.length) end = Math.max(...cuts);
        }
        const h = Math.ceil(end - y);
        const slice = document.createElement('canvas');
        slice.width = canvas.width; slice.height = h;
        const ctx = slice.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, slice.width, h);
        ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage();
        first = false;
        pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, M, PW, h / pxPerMm, undefined, 'FAST');
        y += h;
      }
      return pdf.output('blob');
    } finally { stage.remove(); }
  }

  async function savePdf(button) {
    const project = getProject();
    if (!project || pdfBusy) return;
    pdfBusy = true;
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Preparing PDF…';
    try {
      await new Promise(resolve => window.setTimeout(resolve, 60));
      const blob = await buildPdf(project, docType);
      await finishFile(blob, `ClientProof_${fileSafe(project.name)}_${docType}_${new Date().toISOString().slice(0, 10)}.pdf`, 'application/pdf');
    } catch (error) {
      toast('Could not create the PDF. Please try again.', 'error');
    } finally {
      pdfBusy = false; button.disabled = false; button.innerHTML = label;
    }
  }

  // Android back button: close sheet -> previous screen -> press twice to exit
  let lastBack = 0;
  const appPlugin = plug('App');
  if (appPlugin) {
    appPlugin.addListener('backButton', () => {
      if (modalRoot.innerHTML) { modalRoot.innerHTML = ''; return; }
      if (navStack.length) { setView(navStack.pop(), true); return; }
      if (activeView !== 'dashboard') { setView('dashboard', true); return; }
      const now = Date.now();
      if (now - lastBack < 2000) appPlugin.exitApp();
      else { lastBack = now; toast('Press back again to exit'); }
    });
  }
  // Hide bottom nav while the keyboard is open
  if (window.visualViewport) {
    const base = window.innerHeight;
    window.visualViewport.addEventListener('resize', () => document.body.classList.toggle('kb-open', window.visualViewport.height < base - 150));
  }
  document.addEventListener('focusin', event => {
    if (event.target.matches('input, textarea, select')) window.setTimeout(() => event.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  });

  root.classList.add('view-enter');
  render();
})();
