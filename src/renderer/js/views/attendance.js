'use strict';

App.registerView('attendance', {
  title: 'Attendance',
  date: UI.today(),
  dept: 'all',
  boardingPlace: 'all',
  onlyMissing: false,

  async render(container) {
    const [rows, depts, boardingPlaces] = await Promise.all([
      API.call('getDailyAttendance', { date: this.date, department: this.dept, boardingPlace: this.boardingPlace, onlyMissing: this.onlyMissing }),
      API.call('getDepartments'),
      API.call('getBoardingPlaces')
    ]);

    const tableRows = rows.map((r) => {
      const pairsHtml = (r.pairs || []).map((p) => {
        if (p.missing_out) {
          return `<span class="pair-chip missing">${UI.esc(UI.fmtTimeShort(p.in))} → ?</span>`;
        }
        return `<span class="pair-chip ${p.is_manual ? 'manual' : ''}">${UI.esc(UI.fmtTimeShort(p.in))}–${UI.esc(UI.fmtTimeShort(p.out))}</span>`;
      }).join('');

      return `
        <tr>
          <td><strong>${UI.esc(r.emp_code)}</strong></td>
          <td>
            <div class="fw-semibold">${UI.esc(r.full_name)}</div>
            <div class="small text-muted">${UI.esc(r.department)} &bull; ${UI.esc(r.shift_name || '-')}${r.shift_is_overnight ? ' (Night)' : ''}</div>
            ${(r.boarding_place || r.bus_no) ? `<div class="small text-primary"><i class="bi bi-bus-front me-1"></i>${UI.esc(r.boarding_place || '-')}${r.bus_no ? ` (${UI.esc(r.bus_no)})` : ''}</div>` : ''}
          </td>
          <td class="text-nowrap">${UI.esc(UI.fmtTimeShort(r.first_in))}</td>
          <td class="text-nowrap">${UI.esc(UI.fmtTimeShort(r.last_out))}</td>
          <td style="max-width:260px;">${pairsHtml || '<span class="text-muted small">-</span>'}</td>
          <td class="num text-nowrap">${r.break_deducted_minutes ? `${r.break_deducted_minutes}m` : '-'}</td>
          <td class="num text-nowrap fw-semibold">${UI.fmtHours(r.worked_minutes)}</td>
          <td class="num text-nowrap ${r.overtime_minutes > 0 ? 'text-primary fw-bold' : 'text-muted'}">${r.overtime_minutes > 0 ? UI.fmtHours(r.overtime_minutes) : '-'}</td>
          <td class="num ${r.late_minutes > 0 ? 'text-warning fw-bold' : 'text-muted'}">${r.late_minutes > 0 ? `${r.late_minutes}m` : '-'}</td>
          <td>${UI.statusBadge(r.status)}${r.manual_override_flag ? ' <span class="badge bg-info-subtle text-info" title="Contains manual correction">M</span>' : ''}</td>
          <td class="text-end">
            <button class="btn btn-sm btn-outline-primary py-0 px-2" data-detail="${r.employee_id}" data-date="${UI.esc(r.work_date)}">
              <i class="bi bi-pencil-square me-1"></i>${App.isAdmin() ? 'Edit' : 'View'}
            </button>
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="d-flex gap-2 flex-wrap align-items-center">
          <input type="date" class="form-control form-control-sm" id="att-date" value="${UI.esc(this.date)}" />
          <select class="form-select form-select-sm" id="att-dept" style="width:165px;">
            <option value="all">All Departments</option>
            ${depts.map((d) => `<option value="${UI.esc(d)}" ${this.dept === d ? 'selected' : ''}>${UI.esc(d)}</option>`).join('')}
          </select>
          <select class="form-select form-select-sm" id="att-bp" style="width:180px;">
            <option value="all">All Boarding Points</option>
            ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
            <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
          </select>
          <div class="form-check ms-1">
            <input class="form-check-input" type="checkbox" id="att-missing" ${this.onlyMissing ? 'checked' : ''} />
            <label class="form-check-label small fw-semibold text-danger" for="att-missing">Missing Punch Only</label>
          </div>
        </div>
        <div class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-secondary" id="btn-audit-log"><i class="bi bi-journal-text me-1"></i> Audit Log</button>
          <button class="btn btn-sm btn-outline-primary" id="btn-att-refresh"><i class="bi bi-arrow-clockwise me-1"></i> Recalculate</button>
        </div>
      </div>

      <div class="card-panel">
        <div class="table-responsive">
          <table class="table table-modern table-hover">
            <thead>
              <tr>
                <th>Emp ID</th>
                <th>Employee / Shift</th>
                <th>First IN</th>
                <th>Last OUT</th>
                <th>IN–OUT Pairs</th>
                <th class="num">Break Ded.</th>
                <th class="num">Worked</th>
                <th class="num">OT</th>
                <th class="num">Late</th>
                <th>Status</th>
                <th class="text-end">Action</th>
              </tr>
            </thead>
            <tbody>${tableRows || '<tr><td colspan="11" class="text-center text-muted py-4">No attendance records for this date.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#att-date').addEventListener('change', (e) => {
      this.date = e.target.value || UI.today();
      this.render(container);
    });
    container.querySelector('#att-dept').addEventListener('change', (e) => {
      this.dept = e.target.value;
      this.render(container);
    });
    container.querySelector('#att-bp').addEventListener('change', (e) => {
      this.boardingPlace = e.target.value;
      this.render(container);
    });
    container.querySelector('#att-missing').addEventListener('change', (e) => {
      this.onlyMissing = e.target.checked;
      this.render(container);
    });
    container.querySelector('#btn-att-refresh').addEventListener('click', () => this.render(container));
    container.querySelector('#btn-audit-log').addEventListener('click', () => this.showAuditModal());

    container.querySelectorAll('[data-detail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openDetailModal(Number(btn.getAttribute('data-detail')), btn.getAttribute('data-date'), container);
      });
    });
  },

  async openDetailModal(employeeId, workDate, container) {
    const detail = await API.call('getAttendanceDetail', employeeId, workDate);
    const { employee, day, punches, audits, locked } = detail;

    const punchRows = punches.map((p) => `
      <tr>
        <td class="fw-semibold">${UI.esc(UI.fmtDateTime12(p.punch_time))}</td>
        <td><span class="badge bg-light text-dark border">${UI.esc(p.punch_type)}</span></td>
        <td><span class="badge bg-${p.source === 'manual' ? 'info' : 'secondary'}-subtle text-${p.source === 'manual' ? 'info' : 'secondary'}">${UI.esc(p.source)}</span></td>
        <td class="small text-muted">${UI.esc(p.raw_line || '')}</td>
        <td class="text-end">
          ${(App.isAdmin() && !locked) ? `<button class="btn btn-sm btn-outline-danger py-0 px-2" data-del-punch="${p.id}"><i class="bi bi-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');

    const auditRows = audits.map((a) => `
      <tr>
        <td class="small">${UI.esc(a.performed_at)}</td>
        <td><span class="badge bg-light text-dark border">${UI.esc(a.action)}</span></td>
        <td class="small">${UI.esc(a.reason)}</td>
        <td class="small text-muted">${UI.esc(a.performed_by_name || a.performed_by_username || 'System')}</td>
      </tr>
    `).join('');

    const bodyHtml = `
      ${locked ? '<div class="alert alert-warning py-2 small"><i class="bi bi-lock-fill me-1"></i> This month\'s payroll is <strong>LOCKED</strong>. Corrections are disabled.</div>' : ''}
      <div class="d-flex justify-content-between align-items-center mb-3 p-2 rounded bg-light border">
        <div>
          <strong>${UI.esc(employee.emp_code)} — ${UI.esc(employee.full_name)}</strong>
          <div class="small text-muted">Work Date: ${UI.esc(workDate)} &bull; Worked: <strong>${day ? UI.fmtHours(day.worked_minutes) : '0m'}</strong></div>
          <div class="small text-primary">Shift: <strong>${UI.esc(employee.shift_name || '-')}</strong>${employee.shift_start ? ` (${UI.esc(UI.fmtTime12(employee.shift_start))} – ${UI.esc(UI.fmtTime12(employee.shift_end))}${employee.shift_is_overnight ? ', overnight' : ''})` : ''}</div>
        </div>
        <div>${day ? UI.statusBadge(day.status) : ''}</div>
      </div>

      <h6 class="fw-bold small text-uppercase text-muted">Raw Punches (±1 day window for overnight shifts)</h6>
      <div class="table-responsive mb-2 border rounded">
        <table class="table table-modern">
          <thead><tr><th>Punch Time</th><th>Type</th><th>Source</th><th>Details</th><th></th></tr></thead>
          <tbody>${punchRows || '<tr><td colspan="5" class="text-center text-muted py-3">No punches recorded.</td></tr>'}</tbody>
        </table>
      </div>
      <div id="del-punch-confirm-box" class="alert alert-danger py-2 px-3 mb-3 d-none">
        <div class="small fw-semibold mb-2">Enter reason to delete this punch (required for audit log):</div>
        <div class="input-group input-group-sm">
          <input type="text" class="form-control" id="del-punch-reason" placeholder="e.g. Accidental double punch" />
          <button type="button" class="btn btn-danger" id="del-punch-confirm-btn">Confirm Delete</button>
          <button type="button" class="btn btn-outline-secondary" id="del-punch-cancel-btn">Cancel</button>
        </div>
      </div>

      ${(App.isAdmin() && !locked) ? `
        <form id="manual-punch-form" class="p-3 rounded bg-light border mb-3 row g-2">
          <div class="col-12 fw-bold small text-primary"><i class="bi bi-plus-circle me-1"></i> Add Manual Punch (logged in Audit Trail)</div>
          <div class="col-md-3">
            <label class="form-label small mb-1">Date *</label>
            <input type="date" class="form-control form-control-sm" name="punch_date" value="${UI.esc(workDate)}" required />
          </div>
          <div class="col-md-3">
            <label class="form-label small mb-1">Time *</label>
            <input type="time" class="form-control form-control-sm" name="punch_time_only" required />
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Type</label>
            <select class="form-select form-select-sm" name="punch_type">
              <option value="IN">IN</option>
              <option value="OUT">OUT</option>
              <option value="BREAK_OUT">BREAK_OUT</option>
              <option value="BREAK_IN">BREAK_IN</option>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label small mb-1">Reason</label>
            <input type="text" class="form-control form-control-sm" name="reason" placeholder="Forgot to punch OUT (optional)" />
          </div>
          <div class="col-12 text-end">
            <button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-check-lg me-1"></i> Add Correction</button>
          </div>
        </form>
      ` : ''}

      <h6 class="fw-bold small text-uppercase text-muted">Audit Log (${audits.length})</h6>
      <div class="table-responsive border rounded">
        <table class="table table-modern">
          <thead><tr><th>When</th><th>Action</th><th>Reason</th><th>By</th></tr></thead>
          <tbody>${auditRows || '<tr><td colspan="4" class="text-center text-muted py-2">No manual corrections recorded for this day.</td></tr>'}</tbody>
        </table>
      </div>
    `;

    const modalEl = UI.showModal({
      title: `Attendance Details — ${employee.full_name}`,
      bodyHtml,
      footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Close</button>`,
      size: 'modal-lg'
    });

    const form = modalEl.querySelector('#manual-punch-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          const punchDate = fd.get('punch_date');
          const punchTimeOnly = fd.get('punch_time_only');
          if (!punchDate || !punchTimeOnly) {
            UI.toast('Please enter both a date and a time.', 'warning');
            return;
          }
          const reason = String(fd.get('reason') || '').trim() || `Manual ${fd.get('punch_type')} punch added via Attendance screen`;
          await API.call('addManualPunch', {
            employeeId,
            workDate,
            punchTime: `${punchDate} ${punchTimeOnly}:00`,
            punchType: fd.get('punch_type'),
            reason
          });
          UI.toast('Manual punch added and audit logged.');
          await this.render(container);
          this.openDetailModal(employeeId, workDate, container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }

    let pendingDeleteId = null;
    const delBox = modalEl.querySelector('#del-punch-confirm-box');
    const delReasonInput = modalEl.querySelector('#del-punch-reason');

    modalEl.querySelectorAll('[data-del-punch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingDeleteId = Number(btn.getAttribute('data-del-punch'));
        delBox.classList.remove('d-none');
        delReasonInput.value = '';
        delReasonInput.focus();
      });
    });

    const delCancel = modalEl.querySelector('#del-punch-cancel-btn');
    if (delCancel) {
      delCancel.addEventListener('click', () => {
        pendingDeleteId = null;
        delBox.classList.add('d-none');
      });
    }

    const delConfirm = modalEl.querySelector('#del-punch-confirm-btn');
    if (delConfirm) {
      delConfirm.addEventListener('click', async () => {
        const reason = delReasonInput.value.trim();
        if (!reason) {
          UI.toast('Please enter a reason before deleting the punch.', 'warning');
          delReasonInput.focus();
          return;
        }
        try {
          await API.call('deletePunch', {
            punchId: pendingDeleteId,
            workDate,
            reason
          });
          UI.toast('Punch deleted and logged in audit trail.');
          await this.render(container);
          this.openDetailModal(employeeId, workDate, container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }
  },

  async showAuditModal() {
    const logs = await API.call('getAuditLogs', { month: this.date.slice(0, 7), limit: 150 });
    const rows = logs.map((l) => `
      <tr>
        <td class="small">${UI.esc(l.performed_at)}</td>
        <td><strong>${UI.esc(l.emp_code)}</strong> ${UI.esc(l.full_name)}</td>
        <td>${UI.esc(l.work_date)}</td>
        <td><span class="badge bg-light text-dark border">${UI.esc(l.action)}</span></td>
        <td class="small">${UI.esc(l.reason)}</td>
        <td class="small text-muted">${UI.esc(l.performed_by_name || '-')}</td>
      </tr>
    `).join('');

    UI.showModal({
      title: `Attendance Audit Log — ${this.date.slice(0, 7)}`,
      size: 'modal-xl',
      bodyHtml: `
        <div class="table-responsive border rounded">
          <table class="table table-modern">
            <thead><tr><th>Timestamp</th><th>Employee</th><th>Work Date</th><th>Action</th><th>Reason</th><th>Performed By</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="text-center text-muted py-4">No manual corrections in this month.</td></tr>'}</tbody>
          </table>
        </div>
      `,
      footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Close</button>`
    });
  }
});
