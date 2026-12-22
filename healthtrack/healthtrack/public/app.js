(function () {
  'use strict';

  const PATIENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

  const state = {
    activePatientId: 'PAT-1001',
    patients: [],
    symptoms: [],
    dailyTrend: [],
    summary: null,
    lastCreatedId: null,
    submitting: false,
    resizeTimer: null
  };

  // DOM References
  const el = {
    patientSwitchForm: document.getElementById('patient-switch-form'),
    patientIdSearch: document.getElementById('patient-id-search'),
    knownPatientsList: document.getElementById('known-patients-list'),
    quickPatientPills: document.getElementById('quick-patient-pills'),
    activePatientHeading: document.getElementById('active-patient-heading'),
    connectionStatus: document.getElementById('connection-status'),
    connectionStatusText: document.getElementById('connection-status-text'),

    globalAlert: document.getElementById('global-alert'),
    globalAlertIcon: document.getElementById('global-alert-icon'),
    globalAlertTitle: document.getElementById('global-alert-title'),
    globalAlertMessage: document.getElementById('global-alert-message'),
    globalAlertDismiss: document.getElementById('global-alert-dismiss'),

    kpiTotalLogs: document.getElementById('kpi-total-logs'),
    kpiTotalSub: document.getElementById('kpi-total-sub'),
    kpiAvgSeverity: document.getElementById('kpi-avg-severity'),
    kpiAvgSub: document.getElementById('kpi-avg-sub'),
    kpiPeakSeverity: document.getElementById('kpi-peak-severity'),
    kpiPeakSub: document.getElementById('kpi-peak-sub'),
    kpiTrendBadge: document.getElementById('kpi-trend-badge'),
    kpiTrendSub: document.getElementById('kpi-trend-sub'),

    symptomForm: document.getElementById('symptom-form'),
    formFeedback: document.getElementById('form-feedback'),
    formFeedbackIcon: document.getElementById('form-feedback-icon'),
    formFeedbackTitle: document.getElementById('form-feedback-title'),
    formFeedbackMessage: document.getElementById('form-feedback-message'),
    formFeedbackDismiss: document.getElementById('form-feedback-dismiss'),

    inputPatientId: document.getElementById('input-patient-id'),
    inputDescription: document.getElementById('input-description'),
    descriptionCounter: document.getElementById('description-counter'),
    inputSeverityRange: document.getElementById('input-severity-range'),
    severityButtons: document.getElementById('severity-buttons'),
    severityReadout: document.getElementById('severity-readout'),
    inputTimestamp: document.getElementById('input-timestamp'),
    setNowBtn: document.getElementById('set-now-btn'),

    errorPatientId: document.getElementById('error-patient-id'),
    errorDescription: document.getElementById('error-description'),
    errorSeverity: document.getElementById('error-severity'),
    errorTimestamp: document.getElementById('error-timestamp'),

    submitBtn: document.getElementById('submit-btn'),
    submitSpinner: document.getElementById('submit-spinner'),
    submitBtnLabel: document.getElementById('submit-btn-label'),

    trendChartContainer: document.getElementById('trend-chart-container'),
    chartTooltip: document.getElementById('chart-tooltip'),
    insightSummaryText: document.getElementById('insight-summary-text'),
    topSymptomsList: document.getElementById('top-symptoms-list'),

    tableSearch: document.getElementById('table-search'),
    severityFilter: document.getElementById('severity-filter'),
    tableSubtitle: document.getElementById('table-subtitle'),
    tableBody: document.getElementById('symptom-table-body'),
    tableScrollContainer: document.getElementById('table-scroll-container'),

    exportCsvBtn: document.getElementById('export-csv-btn'),
    printReportBtn: document.getElementById('print-report-btn'),
    printGeneratedAt: document.getElementById('print-generated-at')
  };

  function getSeverityMeta(severity) {
    const val = Number(severity);
    if (val <= 3) return { tier: 'mild', label: 'Mild', className: 'sev-mild', fillClass: 'fill-mild' };
    if (val <= 6) return { tier: 'moderate', label: 'Moderate', className: 'sev-moderate', fillClass: 'fill-moderate' };
    if (val <= 8) return { tier: 'high', label: 'High', className: 'sev-high', fillClass: 'fill-high' };
    return { tier: 'severe', label: 'Severe', className: 'sev-severe', fillClass: 'fill-severe' };
  }

  function formatDateParts(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return { dateStr: isoString, timeStr: '' };
    }
    const dateStr = date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
    const timeStr = date.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    return { dateStr, timeStr };
  }

  function setConnectionStatus(online) {
    if (online) {
      el.connectionStatus.classList.remove('offline');
      el.connectionStatusText.textContent = 'Connected';
    } else {
      el.connectionStatus.classList.add('offline');
      el.connectionStatusText.textContent = 'Connection error';
    }
  }

  function showBanner(type, target, title, message) {
    const isGlobal = target === 'global';
    const box = isGlobal ? el.globalAlert : el.formFeedback;
    const icon = isGlobal ? el.globalAlertIcon : el.formFeedbackIcon;
    const titleEl = isGlobal ? el.globalAlertTitle : el.formFeedbackTitle;
    const msgEl = isGlobal ? el.globalAlertMessage : el.formFeedbackMessage;

    box.classList.remove('hidden', 'alert-error', 'alert-success', 'alert-info');
    if (type === 'error') {
      box.classList.add('alert-error');
      icon.textContent = '!';
    } else if (type === 'success') {
      box.classList.add('alert-success');
      icon.textContent = '✓';
    } else {
      box.classList.add('alert-info');
      icon.textContent = 'i';
    }
    titleEl.textContent = title;
    msgEl.textContent = message;
  }

  function hideBanner(target) {
    const box = target === 'global' ? el.globalAlert : el.formFeedback;
    box.classList.add('hidden');
  }

  function clearFieldErrors() {
    el.errorPatientId.textContent = '';
    el.errorDescription.textContent = '';
    el.errorSeverity.textContent = '';
    el.errorTimestamp.textContent = '';

    el.inputPatientId.classList.remove('invalid');
    el.inputDescription.classList.remove('invalid');
    el.inputTimestamp.classList.remove('invalid');
  }

  function setFieldError(field, message) {
    if (field === 'patientId') {
      el.errorPatientId.textContent = message;
      el.inputPatientId.classList.add('invalid');
    } else if (field === 'description') {
      el.errorDescription.textContent = message;
      el.inputDescription.classList.add('invalid');
    } else if (field === 'severity') {
      el.errorSeverity.textContent = message;
    } else if (field === 'timestamp') {
      el.errorTimestamp.textContent = message;
      el.inputTimestamp.classList.add('invalid');
    }
  }

  /**
   * Wrapper around fetch() that classifies network failures, non-JSON responses,
   * and HTTP error codes into clear user-facing error objects.
   */
  async function apiRequest(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        },
        ...options
      });
    } catch {
      setConnectionStatus(false);
      const err = new Error('Unable to reach the HealthTrack server. Check your network connection and ensure the server is running.');
      err.kind = 'network';
      throw err;
    }

    setConnectionStatus(true);

    let data = null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const err = new Error(
        (data && data.error) || `Server returned an unexpected error (HTTP ${response.status}).`
      );
      err.kind = 'http';
      err.status = response.status;
      err.fieldErrors = (data && data.errors) || null;
      throw err;
    }

    return data;
  }

  function buildSeverityButtons() {
    el.severityButtons.innerHTML = '';
    for (let i = 1; i <= 10; i += 1) {
      const meta = getSeverityMeta(i);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sev-btn';
      btn.dataset.value = String(i);
      btn.dataset.tier = meta.tier;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', `Severity ${i} out of 10 (${meta.label})`);
      btn.textContent = String(i);
      btn.addEventListener('click', () => setSeverity(i));
      el.severityButtons.appendChild(btn);
    }
  }

  function setSeverity(value) {
    const num = Math.max(1, Math.min(10, Math.round(Number(value) || 5)));
    el.inputSeverityRange.value = String(num);

    const meta = getSeverityMeta(num);
    el.severityReadout.textContent = `${num} · ${meta.label}`;
    el.severityReadout.className = `severity-readout ${meta.className}`;

    const buttons = el.severityButtons.querySelectorAll('.sev-btn');
    for (const btn of buttons) {
      const isActive = Number(btn.dataset.value) === num;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    }

    el.errorSeverity.textContent = '';
  }

  function updateDescriptionCounter() {
    const len = el.inputDescription.value.length;
    el.descriptionCounter.textContent = `${len} / 500`;
  }

  function formatLocalDatetimeInput(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function renderPatientsList() {
    el.knownPatientsList.innerHTML = '';
    el.quickPatientPills.innerHTML = '';

    for (const p of state.patients) {
      const option = document.createElement('option');
      option.value = p.patientId;
      option.label = `${p.logCount} logs`;
      el.knownPatientsList.appendChild(option);
    }

    const pills = state.patients.slice(0, 6);
    for (const p of pills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `patient-pill${p.patientId === state.activePatientId ? ' active' : ''}`;
      btn.textContent = `${p.patientId} (${p.logCount})`;
      btn.addEventListener('click', () => switchPatient(p.patientId));
      el.quickPatientPills.appendChild(btn);
    }
  }

  function renderKPIsAndInsights() {
    const s = state.summary;
    if (!s || s.totalLogs === 0) {
      el.kpiTotalLogs.textContent = '0';
      el.kpiTotalSub.textContent = 'No symptoms recorded yet';
      el.kpiAvgSeverity.textContent = '—';
      el.kpiAvgSub.textContent = 'Log entries to compute average';
      el.kpiPeakSeverity.textContent = '—';
      el.kpiPeakSub.textContent = 'No entries yet';
      el.kpiTrendBadge.textContent = 'No data yet';
      el.kpiTrendBadge.className = 'trend-badge trend-neutral';
      el.kpiTrendSub.textContent = 'Needs 4+ entries in 30 days';

      el.insightSummaryText.textContent =
        `No symptom logs found for ${state.activePatientId}. Submit the first entry using the form to start tracking trends and insights.`;
      el.topSymptomsList.innerHTML = '';
      return;
    }

    el.kpiTotalLogs.textContent = String(s.totalLogs);
    el.kpiTotalSub.textContent = `${s.daysLoggedInLast30} active day${s.daysLoggedInLast30 === 1 ? '' : 's'} in last 30d`;

    if (s.last30DaysAverage !== null) {
      el.kpiAvgSeverity.textContent = s.last30DaysAverage.toFixed(1);
      el.kpiAvgSub.textContent = `From ${s.last30DaysCount} log${s.last30DaysCount === 1 ? '' : 's'} (30d)`;
    } else {
      el.kpiAvgSeverity.textContent = '—';
      el.kpiAvgSub.textContent = `All-time avg: ${s.allTimeAverage.toFixed(1)} / 10`;
    }

    el.kpiPeakSeverity.textContent = String(s.peakSeverity);
    el.kpiPeakSub.textContent = s.peakSymptom || 'Peak recorded symptom';

    const deltaAbs = s.trendDelta !== null ? Math.abs(s.trendDelta).toFixed(1) : null;
    if (s.trendDirection === 'improving') {
      el.kpiTrendBadge.textContent = `↓ Improving (${deltaAbs} pts)`;
      el.kpiTrendBadge.className = 'trend-badge trend-improving';
      el.kpiTrendSub.textContent = 'Recent entries are milder';
    } else if (s.trendDirection === 'worsening') {
      el.kpiTrendBadge.textContent = `↑ Worsening (+${deltaAbs} pts)`;
      el.kpiTrendBadge.className = 'trend-badge trend-worsening';
      el.kpiTrendSub.textContent = 'Recent entries are more severe';
    } else if (s.trendDirection === 'stable') {
      el.kpiTrendBadge.textContent = '→ Stable';
      el.kpiTrendBadge.className = 'trend-badge trend-stable';
      el.kpiTrendSub.textContent = 'Severity consistent over 30d';
    } else {
      el.kpiTrendBadge.textContent = 'Collecting data';
      el.kpiTrendBadge.className = 'trend-badge trend-neutral';
      el.kpiTrendSub.textContent = `${s.last30DaysCount}/4 logs needed for trend`;
    }

    // Provider summary text
    const parts = [];
    parts.push(`${state.activePatientId} has ${s.totalLogs} logged symptom${s.totalLogs === 1 ? '' : 's'}`);
    if (s.last30DaysAverage !== null) {
      parts.push(`with a 30-day average severity of ${s.last30DaysAverage.toFixed(1)}/10`);
    }
    if (s.trendDirection === 'improving') {
      parts.push(`and an improving trend (average decreased by ${deltaAbs} points).`);
    } else if (s.trendDirection === 'worsening') {
      parts.push(`and a worsening trend (average increased by ${deltaAbs} points — consider clinical follow-up).`);
    } else if (s.trendDirection === 'stable') {
      parts.push('showing a stable severity pattern over the past 30 days.');
    } else {
      parts.push('over the recorded history.');
    }
    el.insightSummaryText.textContent = parts.join(' ');

    // Top recurring symptoms
    el.topSymptomsList.innerHTML = '';
    for (const item of s.topSymptoms) {
      const li = document.createElement('li');
      li.className = 'top-symptom-item';

      const name = document.createElement('span');
      name.className = 'top-symptom-name';
      name.textContent = item.description;

      const meta = document.createElement('span');
      meta.className = 'top-symptom-meta';

      const countSpan = document.createElement('span');
      countSpan.textContent = `${item.count}×`;

      const pillMeta = getSeverityMeta(item.averageSeverity);
      const pill = document.createElement('span');
      pill.className = `severity-pill ${pillMeta.className}`;
      pill.textContent = `avg ${item.averageSeverity.toFixed(1)}`;

      meta.append(countSpan, pill);
      li.append(name, meta);
      el.topSymptomsList.appendChild(li);
    }
  }

  function renderChart() {
    if (!window.HealthTrackChart) return;
    const avg = state.summary ? state.summary.last30DaysAverage : null;
    window.HealthTrackChart.renderTrendChart(
      el.trendChartContainer,
      el.chartTooltip,
      state.dailyTrend,
      avg
    );
  }

  function getFilteredSymptoms() {
    const query = el.tableSearch.value.trim().toLowerCase();
    const tierFilter = el.severityFilter.value;

    return state.symptoms.filter((log) => {
      if (query && !log.description.toLowerCase().includes(query)) {
        return false;
      }
      if (tierFilter !== 'all') {
        const meta = getSeverityMeta(log.severity);
        if (meta.tier !== tierFilter) return false;
      }
      return true;
    });
  }

  function renderTable() {
    const filtered = getFilteredSymptoms();
    const latestGlobalId =
      state.symptoms.length > 0 ? state.symptoms[state.symptoms.length - 1].id : null;

    if (state.symptoms.length === 0) {
      el.tableSubtitle.textContent = `No symptom logs recorded yet for ${state.activePatientId}.`;
      el.tableBody.innerHTML = '';
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'table-empty-cell';
      td.textContent = `No symptoms logged for ${state.activePatientId}. Use the "Log a Symptom" form to add the first entry.`;
      tr.appendChild(td);
      el.tableBody.appendChild(tr);
      return;
    }

    el.tableSubtitle.textContent =
      filtered.length === state.symptoms.length
        ? `Showing all ${state.symptoms.length} entries sorted ascending by timestamp (latest entry at bottom).`
        : `Showing ${filtered.length} of ${state.symptoms.length} entries sorted ascending by timestamp.`;

    if (filtered.length === 0) {
      el.tableBody.innerHTML = '';
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'table-empty-cell';
      td.textContent = 'No entries match your current filter.';
      tr.appendChild(td);
      el.tableBody.appendChild(tr);
      return;
    }

    el.tableBody.innerHTML = '';
    let newlyInsertedRow = null;

    filtered.forEach((log, idx) => {
      const tr = document.createElement('tr');
      const isLatest = log.id === latestGlobalId;
      if (isLatest) {
        tr.classList.add('row-latest');
      }
      if (log.id === state.lastCreatedId) {
        tr.classList.add('row-highlight');
        newlyInsertedRow = tr;
      }

      const tdIndex = document.createElement('td');
      tdIndex.className = 'col-index';
      tdIndex.textContent = String(idx + 1);

      const tdTime = document.createElement('td');
      tdTime.className = 'col-time';
      const { dateStr, timeStr } = formatDateParts(log.timestamp);
      const primaryTime = document.createElement('span');
      primaryTime.className = 'time-primary';
      primaryTime.textContent = dateStr;
      const secondaryTime = document.createElement('span');
      secondaryTime.className = 'time-secondary';
      secondaryTime.textContent = timeStr;
      tdTime.append(primaryTime, secondaryTime);
      tdTime.title = log.timestamp;

      const tdDesc = document.createElement('td');
      tdDesc.className = 'col-desc';
      const descWrap = document.createElement('div');
      descWrap.className = 'desc-cell-inner';
      const descText = document.createElement('span');
      descText.textContent = log.description;
      descWrap.appendChild(descText);
      if (isLatest) {
        const badge = document.createElement('span');
        badge.className = 'latest-tag';
        badge.textContent = 'Latest';
        descWrap.appendChild(badge);
      }
      tdDesc.appendChild(descWrap);

      const tdSeverity = document.createElement('td');
      tdSeverity.className = 'col-severity';
      const meta = getSeverityMeta(log.severity);
      const sevWrap = document.createElement('div');
      sevWrap.className = 'severity-cell';

      const pill = document.createElement('span');
      pill.className = `severity-pill ${meta.className}`;
      pill.textContent = `${log.severity}/10`;
      pill.title = meta.label;

      const track = document.createElement('div');
      track.className = 'severity-bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('div');
      fill.className = `severity-bar-fill ${meta.fillClass}`;
      fill.style.width = `${log.severity * 10}%`;
      track.appendChild(fill);

      sevWrap.append(pill, track);
      tdSeverity.appendChild(sevWrap);

      const tdActions = document.createElement('td');
      tdActions.className = 'col-actions no-print';
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn-delete';
      delBtn.textContent = 'Delete';
      delBtn.setAttribute('aria-label', `Delete symptom "${log.description}" logged on ${dateStr}`);
      delBtn.addEventListener('click', () => handleDeleteSymptom(log));
      tdActions.appendChild(delBtn);

      tr.append(tdIndex, tdTime, tdDesc, tdSeverity, tdActions);
      el.tableBody.appendChild(tr);
    });

    if (newlyInsertedRow) {
      newlyInsertedRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      state.lastCreatedId = null;
    }
  }

  async function loadPatients() {
    try {
      const data = await apiRequest('/api/patients');
      state.patients = data.patients || [];
      renderPatientsList();
    } catch {
      // Non-fatal; primary patient load surfaces connection errors
    }
  }

  async function loadPatientData(patientId) {
    try {
      const data = await apiRequest(`/api/symptoms?patientId=${encodeURIComponent(patientId)}`);
      state.activePatientId = data.patientId;
      state.symptoms = data.symptoms || [];
      state.dailyTrend = data.dailyTrend || [];
      state.summary = data.summary || null;

      el.activePatientHeading.textContent = state.activePatientId;
      el.patientIdSearch.value = state.activePatientId;
      el.inputPatientId.value = state.activePatientId;

      renderPatientsList();
      renderKPIsAndInsights();
      renderChart();
      renderTable();
      return true;
    } catch (err) {
      showBanner('error', 'global', 'Failed to load symptom logs', err.message);
      return false;
    }
  }

  async function switchPatient(rawId) {
    const trimmed = String(rawId || '').trim();
    if (!trimmed || !PATIENT_ID_PATTERN.test(trimmed)) {
      showBanner(
        'error',
        'global',
        'Invalid Patient ID',
        'Patient ID must be 1–64 characters using only letters, numbers, dots, underscores, or hyphens.'
      );
      return;
    }

    hideBanner('global');
    await loadPatientData(trimmed);
  }

  function validateFormClientSide() {
    clearFieldErrors();
    let valid = true;

    const patientId = el.inputPatientId.value.trim();
    if (!patientId) {
      setFieldError('patientId', 'Patient ID is required.');
      valid = false;
    } else if (!PATIENT_ID_PATTERN.test(patientId)) {
      setFieldError(
        'patientId',
        'Use only letters, numbers, dots, underscores, or hyphens (start with letter/number).'
      );
      valid = false;
    }

    const description = el.inputDescription.value.trim();
    if (!description) {
      setFieldError('description', 'Symptom description cannot be empty.');
      valid = false;
    } else if (description.length > 500) {
      setFieldError('description', 'Symptom description must be 500 characters or fewer.');
      valid = false;
    }

    const severity = Number(el.inputSeverityRange.value);
    if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
      setFieldError('severity', 'Severity must be a whole number between 1 and 10.');
      valid = false;
    }

    const rawTimestamp = el.inputTimestamp.value.trim();
    let isoTimestamp = null;
    if (rawTimestamp) {
      const parsed = new Date(rawTimestamp);
      if (Number.isNaN(parsed.getTime())) {
        setFieldError('timestamp', 'Please enter a valid date and time.');
        valid = false;
      } else if (parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        setFieldError('timestamp', 'Timestamp cannot be more than 24 hours in the future.');
        valid = false;
      } else {
        isoTimestamp = parsed.toISOString();
      }
    }

    return {
      valid,
      payload: {
        patientId,
        description,
        severity,
        ...(isoTimestamp ? { timestamp: isoTimestamp } : {})
      }
    };
  }

  function setSubmitting(isSubmitting) {
    state.submitting = isSubmitting;
    el.submitBtn.disabled = isSubmitting;
    el.submitSpinner.classList.toggle('hidden', !isSubmitting);
    el.submitBtnLabel.textContent = isSubmitting ? 'Logging entry…' : 'Log Symptom Entry';
  }

  async function handleFormSubmit(evt) {
    evt.preventDefault();
    if (state.submitting) return;

    hideBanner('form');
    const { valid, payload } = validateFormClientSide();
    if (!valid) {
      showBanner('error', 'form', 'Please check your input', 'Fix the highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiRequest('/api/symptoms', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      state.lastCreatedId = result.entry ? result.entry.id : null;
      el.inputDescription.value = '';
      el.inputTimestamp.value = '';
      updateDescriptionCounter();
      clearFieldErrors();

      showBanner(
        'success',
        'form',
        'Symptom logged',
        `Saved "${result.entry.description}" (severity ${result.entry.severity}/10) for ${result.entry.patientId}.`
      );

      await Promise.all([loadPatientData(result.entry.patientId), loadPatients()]);
    } catch (err) {
      if (err.fieldErrors) {
        for (const [field, msg] of Object.entries(err.fieldErrors)) {
          setFieldError(field, msg);
        }
      }
      const title = err.kind === 'network' ? 'Network error — could not save entry' : 'Submission failed';
      showBanner('error', 'form', title, err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteSymptom(log) {
    const confirmed = window.confirm(
      `Remove symptom entry "${log.description}" (severity ${log.severity}/10) for ${log.patientId}?`
    );
    if (!confirmed) return;

    try {
      await apiRequest(`/api/symptoms/${encodeURIComponent(log.id)}`, { method: 'DELETE' });
      showBanner('info', 'global', 'Entry deleted', `Removed "${log.description}" from ${log.patientId}.`);
      await Promise.all([loadPatientData(state.activePatientId), loadPatients()]);
    } catch (err) {
      showBanner('error', 'global', 'Could not delete entry', err.message);
    }
  }

  function escapeCsvCell(value) {
    let str = String(value ?? '');
    // Prevent CSV formula injection in spreadsheet tools
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function handleExportCsv() {
    if (state.symptoms.length === 0) {
      showBanner('info', 'global', 'Nothing to export', `No symptom entries exist for ${state.activePatientId}.`);
      return;
    }

    const header = ['id', 'patient_id', 'description', 'severity', 'timestamp'];
    const rows = state.symptoms.map((log) =>
      [log.id, log.patientId, log.description, log.severity, log.timestamp]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `healthtrack-${state.activePatientId}-symptoms.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handlePrintReport() {
    el.printGeneratedAt.textContent =
      `HealthTrack Provider Report · Patient: ${state.activePatientId} · Generated: ${new Date().toLocaleString()}`;
    window.print();
  }

  function bindEvents() {
    el.patientSwitchForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      switchPatient(el.patientIdSearch.value);
    });

    el.symptomForm.addEventListener('submit', handleFormSubmit);

    el.inputDescription.addEventListener('input', () => {
      updateDescriptionCounter();
      if (el.errorDescription.textContent) {
        el.errorDescription.textContent = '';
        el.inputDescription.classList.remove('invalid');
      }
    });

    el.inputPatientId.addEventListener('input', () => {
      if (el.errorPatientId.textContent) {
        el.errorPatientId.textContent = '';
        el.inputPatientId.classList.remove('invalid');
      }
    });

    el.inputSeverityRange.addEventListener('input', (evt) => setSeverity(evt.target.value));

    el.setNowBtn.addEventListener('click', () => {
      el.inputTimestamp.value = formatLocalDatetimeInput(new Date());
      el.errorTimestamp.textContent = '';
      el.inputTimestamp.classList.remove('invalid');
    });

    document.querySelectorAll('.chip[data-symptom]').forEach((chip) => {
      chip.addEventListener('click', () => {
        el.inputDescription.value = chip.dataset.symptom || '';
        updateDescriptionCounter();
        el.inputDescription.focus();
      });
    });

    el.globalAlertDismiss.addEventListener('click', () => hideBanner('global'));
    el.formFeedbackDismiss.addEventListener('click', () => hideBanner('form'));

    el.tableSearch.addEventListener('input', renderTable);
    el.severityFilter.addEventListener('change', renderTable);

    el.exportCsvBtn.addEventListener('click', handleExportCsv);
    el.printReportBtn.addEventListener('click', handlePrintReport);

    window.addEventListener('resize', () => {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(renderChart, 120);
    });
  }

  async function init() {
    buildSeverityButtons();
    setSeverity(5);
    updateDescriptionCounter();
    bindEvents();

    await loadPatients();
    const initialPatient =
      state.patients.length > 0 ? state.patients[0].patientId : state.activePatientId;
    await loadPatientData(initialPatient);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
