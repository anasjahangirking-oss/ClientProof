import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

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

  let storageIssue = '';
  let state = emptyState();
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
      const result = validateBackup(parsed);
      if (!result.ok) storageIssue = `Saved records could not be loaded: ${result.message}`;
      return result.ok ? result.data : emptyState();
    } catch (error) {
      storageIssue = 'Saved records could not be loaded. The original browser data has not been changed.';
      return emptyState();
    }
  }

  async function persist() {
    try {
      const serialized = JSON.stringify(state);
      if (Capacitor.isNativePlatform()) {
        await Preferences.set({ key: STORAGE_KEY, value: serialized });
        try {
          localStorage.setItem(STORAGE_KEY, serialized);
        } catch (error) {
          // Native preferences are the authoritative on-device copy.
        }
      } else {
        localStorage.setItem(STORAGE_KEY, serialized);
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  async function commitState(change) {
    const previous = JSON.stringify(state);
    let previousLocalValue = null;
    try {
      previousLocalValue = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      previousLocalValue = null;
    }
    try {
      change();
      if (await persist()) return true;
    } catch (error) {
      state = JSON.parse(previous);
      restoreLocalValue(previousLocalValue);
      throw error;
    }
    state = JSON.parse(previous);
    restoreLocalValue(previousLocalValue);
    toast(Capacitor.isNativePlatform()
      ? 'Could not save changes to this device. Check app storage and try again.'
      : 'Could not save changes to this browser. Check available storage.', 'error');
    return false;
  }

  function restoreLocalValue(value) {
    try {
      if (value === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, value);
    } catch (error) {
      storageIssue = 'The previous browser storage copy could not be restored.';
    }
  }

  async function initializeStorage() {
    if (!Capacitor.isNativePlatform()) {
      state = loadState();
      return;
    }
    try {
      const stored = await Preferences.get({ key: STORAGE_KEY });
      if (stored.value) {
        let parsed;
        try {
          parsed = JSON.parse(stored.value);
        } catch (error) {
          throw new Error('Saved on-device project data is unreadable. Exported backups may still be imported.');
        }
        const validated = validateBackup(parsed);
        if (!validated.ok) throw new Error(`Saved on-device project data is invalid: ${validated.message}`);
        state = validated.data;
        return;
      }

      state = loadState();
      if (!await persist()) {
        throw new Error('The previous browser data could not be migrated to on-device storage.');
      }
    } catch (error) {
      storageIssue = error.message || 'On-device storage is unavailable. Your project data could not be loaded.';
      state = emptyState();
    }
  }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `cp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowIso() { return new Date().toISOString(); }

  function localDateValue(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function validDateOnly(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setFullYear(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function formatDate(value, options = {}) {
    if (!value) return 'Not set';
    const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const date = new Date(value);
    if (dateOnly) {
      const [year, month, day] = value.split('-').map(Number);
      date.setFullYear(year, month - 1, day);
      date.setHours(0, 0, 0, 0);
    }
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
    const sorted = [...state.projects].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    selectedProjectId = sorted[0]?.id || null;
    return getProject();
  }

  function chronologicalRevisions(project) {
    return [...project.revisions].sort((a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      String(a.createdAt).localeCompare(String(b.createdAt)) ||
      String(a.id).localeCompare(String(b.id))
    );
  }

  function revisionAllowance(project) {
    const included = Number(project.includedRevisions);
    const overLimit = new Set();
    let used = 0;
    for (const revision of chronologicalRevisions(project)) {
      if (revision.status === 'Pending') continue;
      if (used >= included) overLimit.add(revision.id);
      used += 1;
    }
    return { used, remaining: Math.max(0, included - used), overLimit };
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

  function setView(view) {
    if (!['dashboard', 'create', 'workspace', 'documents'].includes(view)) return;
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
    const projects = [...state.projects].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const active = projects.filter(project => project.status === 'Active').length;
    const completed = projects.filter(project => project.status === 'Completed').length;
    const cards = projects.map(project => `
      <button type="button" class="project-card" data-action="open-project" data-id="${escapeHtml(project.id)}" data-search="${escapeHtml(`${project.name} ${project.client}`.toLowerCase())}" data-status="${escapeHtml(project.status)}" aria-label="Open ${escapeHtml(project.name)}">
        <div class="project-card-top">
          <div class="project-card-identity"><span class="project-avatar" aria-hidden="true">${escapeHtml(project.name.trim().charAt(0).toUpperCase() || 'P')}</span><div><h3>${escapeHtml(project.name)}</h3><div class="project-client">${escapeHtml(project.client)}</div></div></div>
          ${pill(project.status)}
        </div>
        <div class="project-card-meta"><span>Due <strong>${escapeHtml(formatDate(project.deadline))}</strong></span><span>${project.revisions.length} revision${project.revisions.length === 1 ? '' : 's'} <span class="project-open-arrow" aria-hidden="true">↗</span></span></div>
      </button>`).join('');

    return `
      <section class="dashboard-hero">
        <div class="hero-copy"><p class="eyebrow">CLIENTPROOF WORKSPACE</p><h1>Your work, well managed.</h1><p>A calm place to track scope, keep revisions clear, and finish every project with confidence.</p></div>
        <button class="btn btn-hero" data-action="new-project" type="button"><span aria-hidden="true">＋</span> Create project</button>
        <span class="hero-orb hero-orb-one" aria-hidden="true"></span><span class="hero-orb hero-orb-two" aria-hidden="true"></span>
      </section>
      <section class="stats-grid" aria-label="Project totals">
        <article class="stat-card"><div><div class="stat-label">Total projects</div><div class="stat-value">${projects.length}</div><div class="stat-note">All project records</div></div><span class="stat-icon">▦</span></article>
        <article class="stat-card"><div><div class="stat-label">Active projects</div><div class="stat-value">${active}</div><div class="stat-note">Currently in progress</div></div><span class="stat-icon">↗</span></article>
        <article class="stat-card"><div><div class="stat-label">Completed projects</div><div class="stat-value">${completed}</div><div class="stat-note">Marked as completed</div></div><span class="stat-icon">✓</span></article>
      </section>
      <div class="section-head project-section-head"><div><h2>Your projects</h2><p>Every engagement, all in one place.</p></div><span class="project-count">${projects.length} total</span></div>
      ${projects.length ? `<div class="project-toolbar">
        <label class="project-search"><span aria-hidden="true">⌕</span><input id="projectSearch" type="search" placeholder="Search projects or clients" autocomplete="off" aria-label="Search projects or clients"></label>
        <label class="project-filter-label"><span class="visually-hidden">Filter by project status</span><select id="projectStatusFilter" class="select-control"><option value="">All statuses</option>${PROJECT_STATUSES.map(status => `<option value="${status}">${status}</option>`).join('')}</select></label>
      </div><p class="filter-result-count" id="projectResultCount" aria-live="polite">${projects.length} project${projects.length === 1 ? '' : 's'}</p>
      <section class="project-list" id="projectList" aria-label="Projects">${cards}</section>
      <section class="empty-state filter-empty-state" id="projectFilterEmpty" hidden><div class="empty-illustration">⌕</div><h3>No matching projects</h3><p>Try a different search or status filter.</p><button class="btn btn-secondary btn-small" data-action="clear-project-filter" type="button">Clear filters</button></section>` : `
        <section class="empty-state"><div class="empty-illustration">＋</div><h3>Your first project starts here</h3><p>Create a project to record its scope, agreed deliverables and included revisions in one place.</p><button class="btn btn-primary" data-action="new-project" type="button">Create a project</button></section>`}
      <section class="settings-panel">
        <div class="section-head"><div><h2>Local data & backups</h2><p>Keep a portable copy of your project records.</p></div></div>
        <div class="panel">
          <div class="notice"><span class="notice-icon">ⓘ</span><div><strong>Your projects stay private on this device.</strong> ${Capacitor.isNativePlatform() ? 'The Android app saves to app-private device storage and keeps your records through app updates. Uninstalling or clearing app data removes them, so save a backup periodically.' : 'The web app saves to this browser. Clearing browser storage removes its records.'} ClientProof does not sync or share records with clients.</div></div>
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
    const allowance = revisionAllowance(project);
    const { used, remaining } = allowance;
    const sortedRevisions = chronologicalRevisions(project);
    const revisionCards = sortedRevisions.map((revision, index) => {
      const over = allowance.overLimit.has(revision.id);
      return `<article class="revision-card ${over ? 'over-limit' : ''}">
        <div class="revision-card-top"><div><h3>Request ${index + 1}</h3><p>${escapeHtml(revision.description)}</p><span class="revision-date">Requested ${escapeHtml(formatDate(revision.date))}</span></div>${pill(revision.status)}</div>
        ${over ? `<span class="over-limit-label">! Beyond included allowance</span>` : ''}
        ${revision.status === 'Pending' ? `<span class="pending-allowance-label">Not counted until accepted</span>` : ''}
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
            <p class="revision-note">Accepted or completed requests count toward the allowance. Pending requests are excluded until accepted; the oldest counted requests use the included slots first.</p>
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
      <div class="doc-toolbar"><button class="btn btn-secondary" data-action="back-workspace" type="button">Back to project</button><button class="btn btn-primary" data-action="save-document-pdf" type="button">↓ Save project PDF</button></div>
      <p class="mobile-pdf-hint">${Capacitor.isNativePlatform() ? 'Creates a PDF in your Documents/ClientProof folder and opens Android’s share sheet so you can save or send a copy.' : 'Downloads a print-ready PDF file to this device.'}</p>`;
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
      const ordered = chronologicalRevisions(project);
      const allowance = revisionAllowance(project);
      const rows = ordered.map((revision, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(formatDate(revision.date))}</td><td>${escapeHtml(revision.description)}</td><td>${escapeHtml(revision.status)}</td><td>${revision.status === 'Pending' ? 'Not counted — pending' : allowance.overLimit.has(revision.id) ? 'Beyond allowance' : 'Within allowance'}</td></tr>`).join('');
      const { used, remaining } = allowance;
      content = `${info}
        <section class="doc-section"><h3>Revision allowance summary</h3><p><strong>Included:</strong> ${Number(project.includedRevisions)} &nbsp; <strong>Used (accepted/completed):</strong> ${used} &nbsp; <strong>Remaining:</strong> ${remaining}</p><p>Pending requests do not count toward the allowance until accepted. The oldest accepted or completed requests use the included slots first.</p></section>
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
            <div class="form-field"><label for="revisionDate">Request date <span class="required-mark">*</span></label><input id="revisionDate" name="revisionDate" type="date" required value="${escapeHtml(revision?.date || localDateValue())}"></div>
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

  async function handleProjectSubmit(form) {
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
        if (!await commitState(() => {
          Object.assign(project, { name, client, contact, deadline, description, deliverables, includedRevisions: included, fee });
          addActivity(project, 'Project details updated', 'Project scope, terms or details were edited.');
        })) {
          form.dataset.busy = 'false';
          if (button) button.disabled = false;
          return;
        }
        selectedProjectId = project.id;
        delete window.__editingProject;
        toast('Project details updated.');
        activeView = 'workspace';
      } else {
        const project = {
          id: uid(), name, client, contact, deadline, description, deliverables,
          includedRevisions: included, fee, status: 'Draft', revisions: [], activity: [],
          createdAt: nowIso(), updatedAt: nowIso()
        };
        addActivity(project, 'Project created', 'Initial project scope and revision terms saved.');
        if (!await commitState(() => state.projects.push(project))) {
          form.dataset.busy = 'false';
          if (button) button.disabled = false;
          return;
        }
        selectedProjectId = project.id;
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

  async function handleRevisionSubmit(form) {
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
        if (!await commitState(() => {
          Object.assign(revision, { date, description, status, updatedAt: nowIso() });
          addActivity(project, 'Revision request edited', `Request dated ${formatDate(date)} was updated.`);
        })) {
          form.dataset.busy = 'false';
          return;
        }
        toast('Revision request updated.');
      } else {
        if (!await commitState(() => {
          project.revisions.push({ id: uid(), date, description, status, createdAt: nowIso(), updatedAt: nowIso() });
          addActivity(project, 'Revision request added', `Request dated ${formatDate(date)} was added as ${status}.`);
        })) {
          form.dataset.busy = 'false';
          return;
        }
        toast('Revision request added.');
      }
      modalRoot.innerHTML = '';
      render();
    } catch (error) {
      toast(error.message || 'Could not save the revision request.', 'error');
      form.dataset.busy = 'false';
    } finally {
      saving = false;
    }
  }

  function validateBackup(parsed) {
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
      if (raw.fee !== null && raw.fee !== undefined && (typeof raw.fee !== 'number' || !Number.isFinite(raw.fee) || raw.fee < 0 || raw.fee > 1000000000)) return fail('A project has an invalid fee.');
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
        status: raw.status, revisions,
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

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not prepare the file for saving.'));
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.readAsDataURL(blob);
    });
  }

  async function saveGeneratedFile(blob, filename, title, mimeType) {
    if (Capacitor.isNativePlatform()) {
      const base64 = await blobToBase64(blob);
      if (Capacitor.getPlatform() === 'android') {
        let permissions = await Filesystem.checkPermissions();
        if (permissions.publicStorage !== 'granted') {
          permissions = await Filesystem.requestPermissions();
        }
        if (permissions.publicStorage !== 'granted') {
          throw new Error('Allow file access to save exports in Documents/ClientProof.');
        }
      }
      const file = await Filesystem.writeFile({
        path: `ClientProof/${filename}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true
      });
      try {
        await Share.share({
          title,
          text: `${title} is saved in Documents/ClientProof on this device.`,
          files: [file.uri],
          dialogTitle: 'Save or share from ClientProof'
        });
        toast(`${title} saved in Documents/ClientProof.`);
      } catch {
        throw new Error(`${title} was saved in Documents/ClientProof, but the share sheet could not open.`);
      }
      return;
    }

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.type = mimeType;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(`${title} downloaded.`);
  }

  async function buildDocumentPdf() {
    const source = document.querySelector('#documentPreview .document-page');
    if (!source) throw new Error('Open a document preview before creating a PDF.');

    const stage = document.createElement('div');
    stage.setAttribute('aria-hidden', 'true');
    stage.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;z-index:-1;background:#fff';
    const page = source.cloneNode(true);
    page.style.width = '794px';
    page.style.minHeight = '0';
    page.style.height = 'auto';
    page.style.margin = '0';
    page.style.boxShadow = 'none';
    stage.appendChild(page);
    document.body.appendChild(stage);

    try {
      const canvas = await html2canvas(page, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: 794,
        windowHeight: Math.max(1122, page.scrollHeight)
      });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imageHeight = canvas.height * pageWidth / canvas.width;
      const image = canvas.toDataURL('image/jpeg', 0.94);
      for (let offset = 0, pageIndex = 0; offset < imageHeight; offset += pageHeight, pageIndex += 1) {
        if (pageIndex > 0) pdf.addPage();
        pdf.addImage(image, 'JPEG', 0, -offset, pageWidth, imageHeight, undefined, 'FAST');
      }
      return pdf.output('blob');
    } finally {
      stage.remove();
    }
  }

  async function exportDocumentPdf() {
    const project = getProject();
    if (!project) throw new Error('Select a project before creating its PDF.');
    const blob = await buildDocumentPdf();
    const date = localDateValue();
    const filename = `ClientProof-${project.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60) || 'Project'}-${date}.pdf`;
    await saveGeneratedFile(blob, filename, 'Project PDF', 'application/pdf');
  }

  async function exportBackup() {
    const payload = { ...state, exportedAt: nowIso(), app: 'ClientProof' };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    await saveGeneratedFile(blob, `clientproof-backup-${localDateValue()}.json`, 'ClientProof backup', 'application/json');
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
      if (!await commitState(() => { state = validated.data; })) return;
      selectedProjectId = null;
      activeView = 'dashboard';
      render();
      toast(`Imported ${count} project${count === 1 ? '' : 's'} successfully.`);
    } catch (error) {
      toast(error.message || 'Could not import this backup.', 'error');
    } finally {
      importFile.value = '';
    }
  }

  function applyProjectFilters() {
    const search = document.getElementById('projectSearch')?.value.trim().toLowerCase() || '';
    const status = document.getElementById('projectStatusFilter')?.value || '';
    const cards = [...document.querySelectorAll('#projectList .project-card')];
    let visible = 0;
    for (const card of cards) {
      const matches = card.dataset.search.includes(search) && (!status || card.dataset.status === status);
      card.hidden = !matches;
      if (matches) visible += 1;
    }
    const count = document.getElementById('projectResultCount');
    if (count) count.textContent = `${visible} project${visible === 1 ? '' : 's'}`;
    const empty = document.getElementById('projectFilterEmpty');
    if (empty) empty.hidden = visible > 0;
  }

  async function handleClick(event) {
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
      case 'clear-project-filter': {
        const search = document.getElementById('projectSearch');
        const filter = document.getElementById('projectStatusFilter');
        if (search) search.value = '';
        if (filter) filter.value = '';
        applyProjectFilters();
        search?.focus();
        break;
      }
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
          if (await commitState(() => {
            project.revisions = project.revisions.filter(item => item.id !== id);
            addActivity(project, 'Revision request deleted', `Request dated ${formatDate(revision.date)} was removed.`);
          })) {
            render();
            toast('Revision request deleted.');
          }
        }
        break;
      }
      case 'delete-project': {
        const project = getProject();
        if (project && window.confirm(`Delete “${project.name}” and all its revision records? This cannot be undone.`)) {
          if (await commitState(() => {
            state.projects = state.projects.filter(item => item.id !== project.id);
          })) {
            selectedProjectId = null;
            setView('dashboard');
            toast('Project deleted.');
          }
        }
        break;
      }
      case 'toggle-archive': {
        const project = getProject();
        if (project) {
          const next = project.status === 'Archived' ? 'Draft' : 'Archived';
          if (project.status === 'Archived' && !window.confirm('Unarchive this project and return it to Draft status?')) break;
          if (await commitState(() => {
            project.status = next;
            addActivity(project, next === 'Archived' ? 'Project archived' : 'Project unarchived', `Project status changed to ${next}.`);
          })) {
            render();
            toast(next === 'Archived' ? 'Project archived.' : 'Project unarchived as Draft.');
          }
        }
        break;
      }
      case 'choose-doc-type':
        if (['scope', 'revisions', 'approval'].includes(actionButton.dataset.type)) { docType = actionButton.dataset.type; render(); }
        break;
      case 'save-business-name': {
        const input = document.getElementById('businessName');
        if (input) {
          const businessName = input.value.trim().slice(0,120);
          if (await commitState(() => { state.profile.businessName = businessName; })) {
            render();
            toast('Document name saved on this device.');
          }
        }
        break;
      }
      case 'save-document-pdf':
        actionButton.disabled = true;
        try {
          await exportDocumentPdf();
        } catch (error) {
          toast(error.message || 'Could not create or save the PDF.', 'error');
        } finally {
          actionButton.disabled = false;
        }
        break;
      case 'export-data':
        try {
          await exportBackup();
        } catch (error) {
          toast(error.message || 'Could not export a backup.', 'error');
        }
        break;
      case 'import-data':
        importFile.click();
        break;
      case 'clear-data':
        if (window.confirm('Clear every ClientProof project and local document name from this browser? Export a backup first if you may need these records later.')) {
          if (await commitState(() => { state = emptyState(); })) {
            selectedProjectId = null;
            delete window.__editingProject;
            setView('dashboard');
            toast('All local ClientProof data cleared.');
          }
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

  async function handleChange(event) {
    const target = event.target;
    if (target.dataset.action === 'project-status') {
      const project = getProject();
      const next = target.value;
      if (project && PROJECT_STATUSES.includes(next) && project.status !== next) {
        const previous = project.status;
        if (await commitState(() => {
          project.status = next;
          addActivity(project, 'Project status changed', `${previous} → ${next}.`);
        })) {
          render();
          toast(`Project status changed to ${next}.`);
        } else render();
      }
    } else if (target.dataset.action === 'revision-status') {
      const project = getProject();
      const revision = project?.revisions.find(item => item.id === target.dataset.id);
      const next = target.value;
      if (project && revision && REVISION_STATUSES.includes(next) && revision.status !== next) {
        const previous = revision.status;
        if (await commitState(() => {
          revision.status = next;
          revision.updatedAt = nowIso();
          addActivity(project, 'Revision status updated', `${formatDate(revision.date)}: ${previous} → ${next}.`);
        })) {
          render();
          toast(`Revision marked ${next.toLowerCase()}.`);
        } else render();
      }
    } else if (target.id === 'documentProject') {
      selectedProjectId = target.value;
      render();
    } else if (target.id === 'projectStatusFilter') {
      applyProjectFilters();
    } else if (target.id === 'businessName') {
      // Save via the explicit button to avoid accidental profile changes while typing.
    }
  }

  function handleInput(event) {
    if (event.target.id === 'projectSearch') applyProjectFilters();
  }

  async function handleSubmit(event) {
    if (event.target.id === 'projectForm') {
      event.preventDefault();
      handleProjectSubmit(event.target);
    } else if (event.target.id === 'revisionForm') {
      event.preventDefault();
      handleRevisionSubmit(event.target);
    }
  }

  document.addEventListener('click', event => {
    handleClick(event).catch(error => toast(error.message || 'This action could not be completed.', 'error'));
  });
  document.addEventListener('input', handleInput);
  document.addEventListener('change', event => {
    handleChange(event).catch(error => toast(error.message || 'This change could not be saved.', 'error'));
  });
  document.addEventListener('submit', event => {
    handleSubmit(event).catch(error => toast(error.message || 'This form could not be saved.', 'error'));
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modalRoot.innerHTML) modalRoot.innerHTML = '';
  });
  importFile.addEventListener('change', event => importBackup(event.target.files?.[0]));

  initializeStorage().then(() => {
    render();
    if (storageIssue) toast(storageIssue, 'error');
  }).catch(error => {
    storageIssue = error.message || 'Could not initialize ClientProof storage.';
    state = emptyState();
    render();
    toast(storageIssue, 'error');
  });
})();
