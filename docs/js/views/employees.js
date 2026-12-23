'use strict';

App.registerView('employees', {
  title: 'Employees',
  search: '',
  dept: 'all',
  boardingPlace: 'all',
  selectedIds: new Set(),

  formatOrdinal(day) {
    const n = Number(day);
    if (!Number.isInteger(n) || n < 1 || n > 31) return '';
    const v = n % 100;
    const suffix = (v >= 11 && v <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return `${n}${suffix}`;
  },

  computeWorkingDays(shift, settings) {
    if (settings.working_days_mode === 'fixed') {
      const fixed = Number(settings.fixed_working_days_per_month || 26);
      return fixed > 0 ? fixed : 26;
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const offDays = (shift && Array.isArray(shift.weekly_off_array)) ? shift.weekly_off_array : [0];
    let wd = 0;
    for (let d = 1; d <= totalDays; d++) {
      if (!offDays.includes(new Date(year, month, d).getDay())) wd += 1;
    }
    return Math.max(1, wd);
  },

  getStdHours(shift, settings) {
    if (shift && shift.standard_hours != null && shift.standard_hours !== '') {
      return Number(shift.standard_hours);
    }
    return Number(settings.standard_daily_hours || 8);
  },

  async render(container) {
    const [employees, shifts, deptItems, desigItems, boardingPlaceItems, unmapped, settings] = await Promise.all([
      API.call('listEmployees', { includeInactive: true, search: this.search, department: this.dept, boardingPlace: this.boardingPlace }),
      API.call('listShifts', { includeInactive: false }),
      API.call('listDepartments'),
      API.call('listDesignations'),
      API.call('listBoardingPlaces'),
      API.call('getUnmappedDeviceUsers'),
      API.call('getSettings')
    ]);
    const boardingPlaces = boardingPlaceItems.map((b) => b.name);
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));
    const cur = App.company.currencySymbol;
    const deptNames = deptItems.map((d) => d.name);

    const rows = employees.map((e) => {
      const shift = shiftMap.get(e.shift_id) || shifts[0] || null;
      const wd = this.computeWorkingDays(shift, settings);
      const stdH = this.getStdHours(shift, settings);
      const perHour = e.salary_type === 'hourly'
        ? Number(e.salary_rate || 0)
        : Number(e.salary_rate || 0) / (wd * stdH);
      const paydayText = e.salary_date ? `Payday: ${this.formatOrdinal(e.salary_date)}` : '';

      return `
      <tr class="${e.is_active ? '' : 'opacity-50'}" data-row-emp="${e.id}" style="cursor:pointer;" title="Click row to view full employee details &amp; history">
        ${App.isAdmin() ? `<td class="no-row-open"><input type="checkbox" class="form-check-input emp-select-cb" value="${e.id}" ${this.selectedIds.has(e.id) ? 'checked' : ''} /></td>` : ''}
        <td>
          <strong>${UI.esc(e.emp_code)}</strong>
          <div><span class="badge bg-light text-muted border" style="font-size:0.65rem;">${UI.esc(e.employment_type || 'Permanent')}</span></div>
        </td>
        <td>${e.device_user_id ? `<span class="badge bg-primary-subtle text-primary">${UI.esc(e.device_user_id)}</span>` : '<span class="text-muted">Unmapped</span>'}</td>
        <td>
          <button type="button" class="emp-name-link" data-profile="${e.id}" title="View full details &amp; history">${UI.esc(e.full_name)}</button>
          <div class="small text-muted">${UI.esc(e.designation)}${e.gender ? ` &bull; ${UI.esc(e.gender)}` : ''}</div>
          ${(e.boarding_place || e.bus_no) ? `<div class="small text-primary"><i class="bi bi-bus-front me-1"></i>${UI.esc(e.boarding_place || '-')}${e.bus_no ? ` (${UI.esc(e.bus_no)})` : ''}</div>` : ''}
        </td>
        <td>${UI.esc(e.department)}</td>
        <td>${UI.esc(e.shift_name || '-')}${e.shift_is_overnight ? ' <span class="badge bg-dark-subtle text-dark">Night</span>' : ''}</td>
        <td class="num">
          <div class="fw-semibold">${UI.fmtMoney(e.salary_rate, cur)}${e.salary_type === 'hourly' ? '/hr' : '/mo'}</div>
          <div class="small text-muted">
            ${e.salary_type === 'monthly' ? `&approx; ${UI.fmtMoney(perHour, cur)}/hr` : ''}
            ${e.salary_type === 'monthly' && paydayText ? ' &bull; ' : ''}
            ${paydayText ? UI.esc(paydayText) : ''}
          </div>
        </td>
        <td>${e.is_active ? '<span class="status-badge st-present">Active</span>' : '<span class="status-badge st-unpaid_leave">Inactive</span>'}</td>
        <td class="text-end text-nowrap no-row-open">
          ${App.isAdmin() ? `
            <button class="btn btn-sm btn-outline-primary py-0 px-2 me-1" data-edit="${e.id}"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-${e.is_active ? 'danger' : 'success'} py-0 px-2" data-toggle="${e.id}" data-active="${e.is_active ? 0 : 1}">
              <i class="bi bi-${e.is_active ? 'pause' : 'play'}"></i>
            </button>
          ` : '<span class="text-muted small">View Only</span>'}
        </td>
      </tr>
    `;
    }).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="d-flex gap-2 flex-wrap">
          <input type="text" class="form-control form-control-sm" id="emp-search" style="width:220px;" placeholder="Search name, ID, device ID..." value="${UI.esc(this.search)}" />
          <select class="form-select form-select-sm" id="emp-dept" style="width:160px;">
            <option value="all">All Departments</option>
            ${deptNames.map((d) => `<option value="${UI.esc(d)}" ${this.dept === d ? 'selected' : ''}>${UI.esc(d)}</option>`).join('')}
          </select>
          <select class="form-select form-select-sm" id="emp-bp" style="width:180px;">
            <option value="all">All Boarding Points</option>
            ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
            <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
          </select>
        </div>
        ${App.isAdmin() ? `
          <div class="d-flex gap-2 flex-wrap">
            <button class="btn btn-sm btn-outline-secondary" id="btn-import-emp-csv" title="Bulk import CSV"><i class="bi bi-upload me-1"></i> Import CSV</button>
            <button class="btn btn-sm btn-outline-secondary" id="btn-manage-depts"><i class="bi bi-diagram-3 me-1"></i> Departments</button>
            <button class="btn btn-sm btn-outline-secondary" id="btn-manage-desigs"><i class="bi bi-person-badge me-1"></i> Designations</button>
            <button class="btn btn-sm btn-outline-secondary" id="btn-manage-boarding"><i class="bi bi-bus-front me-1"></i> Boarding Places</button>
            <button class="btn btn-sm btn-outline-success" id="btn-go-salary-sheet" title="View monthly salary sheet"><i class="bi bi-cash-stack me-1"></i> Month Salary</button>
            <button class="btn btn-sm btn-primary" id="btn-add-emp"><i class="bi bi-plus-lg me-1"></i> Add Employee</button>
          </div>
        ` : ''}
      </div>

      ${(App.isAdmin() && this.selectedIds.size > 0) ? `
        <div class="alert alert-primary py-2 px-3 d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
          <div class="small fw-semibold"><i class="bi bi-check2-square me-1"></i> ${this.selectedIds.size} employee(s) selected — Bulk Shift Change:</div>
          <div class="d-flex gap-2 align-items-center">
            <select class="form-select form-select-sm" id="bulk-shift-sel" style="width:210px;">
              ${shifts.map((s) => `<option value="${s.id}">${UI.esc(s.name)} (${s.start_time}-${s.end_time})</option>`).join('')}
            </select>
            <button class="btn btn-sm btn-primary" id="btn-bulk-shift-apply">Assign Shift</button>
            <button class="btn btn-sm btn-outline-secondary" id="btn-bulk-clear">Clear</button>
          </div>
        </div>
      ` : ''}

      ${unmapped.length > 0 ? `
        <div class="alert alert-info py-2 small mb-3">
          <i class="bi bi-fingerprint me-1"></i>
          <strong>Unmapped device IDs detected:</strong>
          ${unmapped.map((u) => `<span class="badge bg-white text-dark border ms-1">ID ${UI.esc(u.device_user_id)} (${u.punch_count} punches)</span>`).join('')}
          — Fingerprints stay on the eSSL device; assign a matching <em>Device User ID</em> to link punches automatically.
        </div>
      ` : ''}

      <div class="card-panel">
        <div class="table-responsive">
          <table class="table table-modern table-hover">
            <thead>
              <tr>
                ${App.isAdmin() ? '<th style="width:32px;"><input type="checkbox" class="form-check-input" id="emp-select-all" /></th>' : ''}
                <th>Emp ID</th>
                <th>Device ID</th>
                <th>Employee</th>
                <th>Department</th>
                <th>Shift</th>
                <th class="num">Rate</th>
                <th>Status</th>
                <th class="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>${rows || `<tr><td colspan="${App.isAdmin() ? 9 : 8}" class="text-center text-muted py-4">No employees found.</td></tr>`}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#emp-search').addEventListener('change', (e) => {
      this.search = e.target.value;
      this.render(container);
    });
    container.querySelector('#emp-dept').addEventListener('change', (e) => {
      this.dept = e.target.value;
      this.render(container);
    });
    container.querySelector('#emp-bp').addEventListener('change', (e) => {
      this.boardingPlace = e.target.value;
      this.render(container);
    });

    const selectAll = container.querySelector('#emp-select-all');
    if (selectAll) {
      selectAll.addEventListener('change', (e) => {
        if (e.target.checked) employees.forEach((emp) => this.selectedIds.add(emp.id));
        else this.selectedIds.clear();
        this.render(container);
      });
    }
    container.querySelectorAll('.emp-select-cb').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const id = Number(e.target.value);
        if (e.target.checked) this.selectedIds.add(id);
        else this.selectedIds.delete(id);
        this.render(container);
      });
    });

    const bulkApply = container.querySelector('#btn-bulk-shift-apply');
    if (bulkApply) {
      bulkApply.addEventListener('click', async () => {
        const shiftId = container.querySelector('#bulk-shift-sel').value;
        try {
          const res = await API.call('bulkAssignShift', [...this.selectedIds], Number(shiftId));
          this.selectedIds.clear();
          UI.toast(`Updated shift for ${res.updated} employee(s).`);
          this.render(container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }
    const bulkClear = container.querySelector('#btn-bulk-clear');
    if (bulkClear) bulkClear.addEventListener('click', () => { this.selectedIds.clear(); this.render(container); });

    const csvBtn = container.querySelector('#btn-import-emp-csv');
    if (csvBtn) {
      csvBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('importEmployeesCsv');
          if (res.canceled) return;
          UI.toast(`Imported ${res.created} employee(s).${res.errors.length ? ` ${res.errors.length} error(s).` : ''}`, res.errors.length ? 'warning' : 'success');
          this.render(container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const deptBtn = container.querySelector('#btn-manage-depts');
    if (deptBtn) deptBtn.addEventListener('click', () => this.openMasterModal('department', container));
    const desigBtn = container.querySelector('#btn-manage-desigs');
    if (desigBtn) desigBtn.addEventListener('click', () => this.openMasterModal('designation', container));
    const bpBtn = container.querySelector('#btn-manage-boarding');
    if (bpBtn) bpBtn.addEventListener('click', () => this.openMasterModal('boarding_place', container));
    const salBtn = container.querySelector('#btn-go-salary-sheet');
    if (salBtn) salBtn.addEventListener('click', () => App.navigate('payroll'));
    const addBtn = container.querySelector('#btn-add-emp');
    if (addBtn) addBtn.addEventListener('click', () => this.openModal(null, shifts, deptItems, desigItems, settings, container, boardingPlaceItems, employees));

    const openSafeProfile = async (empId) => {
      try {
        await this.openProfileModal(empId, shifts, deptItems, desigItems, settings, container, boardingPlaceItems, employees);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    };

    container.querySelectorAll('tr[data-row-emp]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('.no-row-open, input, [data-edit], [data-toggle]')) return;
        openSafeProfile(Number(row.getAttribute('data-row-emp')));
      });
    });

    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const emp = employees.find((x) => x.id === Number(btn.getAttribute('data-edit')));
        if (emp) this.openModal(emp, shifts, deptItems, desigItems, settings, container, boardingPlaceItems, employees);
      });
    });

    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        try {
          await API.call('toggleEmployeeActive', Number(btn.getAttribute('data-toggle')), Number(btn.getAttribute('data-active')) === 1);
          UI.toast('Employee status updated.');
          this.render(container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
  },

  async openProfileModal(employeeId, shifts, deptItems, desigItems, settings, container, boardingPlaceItems = [], allEmployees = []) {
    const data = await API.call('getEmployeeProfile', employeeId);
    const { employee: e, stats, shiftHistory, attendanceHistory, leaves, gatePasses, payrollHistory, auditLogs } = data;
    const cur = App.company.currencySymbol;
    const paydayText = e.salary_date ? this.formatOrdinal(e.salary_date) : '-';

    const sourceBadge = (src) => {
      const map = {
        initial: ['bg-light text-dark border', 'Initial'],
        manual_edit: ['bg-primary-subtle text-primary', 'Manual Edit'],
        bulk_assign: ['bg-warning-subtle text-warning', 'Bulk Assign']
      };
      const [cls, lbl] = map[src] || ['bg-light text-dark border', src];
      return `<span class="badge ${cls}">${UI.esc(lbl)}</span>`;
    };

    const shiftRows = shiftHistory.map((h, idx) => `
      <tr>
        <td class="fw-semibold">${UI.esc(h.shift_name)}${idx === 0 ? ' <span class="badge bg-success-subtle text-success ms-1">Current</span>' : ''}</td>
        <td>${UI.esc(UI.fmtShiftRange(h.shift_timings))}</td>
        <td>${UI.esc(h.effective_from)}</td>
        <td>${sourceBadge(h.source)}</td>
        <td>${UI.esc(h.changed_by_name || 'System')}</td>
        <td>${UI.esc(h.changed_at)}</td>
        <td>${UI.esc(h.notes || '-')}</td>
      </tr>
    `).join('');

    const attRows = attendanceHistory.map((a) => `
      <tr>
        <td class="fw-semibold">${UI.esc(a.work_date)}</td>
        <td>${UI.esc(a.shift_name || '-')}</td>
        <td>${UI.esc(UI.fmtTimeShort(a.first_in))}</td>
        <td>${UI.esc(UI.fmtTimeShort(a.last_out))}</td>
        <td class="num">${UI.fmtHours(a.worked_minutes)}</td>
        <td class="num">${a.overtime_minutes > 0 ? UI.fmtHours(a.overtime_minutes) : '-'}</td>
        <td class="num">${a.late_minutes > 0 ? `${a.late_minutes}m` : '-'}</td>
        <td>${UI.statusBadge(a.status)}</td>
        <td class="small">${UI.esc(a.notes || '')}</td>
      </tr>
    `).join('');

    const leaveRows = leaves.map((l) => `
      <tr>
        <td>${UI.esc(l.start_date)} to ${UI.esc(l.end_date)}</td>
        <td><span class="badge bg-light text-dark border text-uppercase">${UI.esc(l.leave_type)}</span></td>
        <td>${UI.esc(l.reason || '-')}</td>
        <td>${UI.esc(l.approved_by_name || '-')}</td>
      </tr>
    `).join('');

    const gpRows = gatePasses.map((g) => `
      <tr>
        <td>${UI.esc(g.pass_date)}</td>
        <td><span class="badge bg-light text-dark border text-uppercase">${UI.esc(g.pass_type)}</span></td>
        <td>${UI.esc(UI.fmtTime12(g.out_time))}${g.in_time ? ` → ${UI.esc(UI.fmtTime12(g.in_time))}` : ' → Open'}</td>
        <td class="num">${g.minutes ? `${g.minutes}m` : '-'}</td>
        <td>${UI.esc(g.reason)}</td>
      </tr>
    `).join('');

    const payRows = payrollHistory.map((p) => `
      <tr>
        <td class="fw-semibold">${UI.esc(p.payroll_month)}</td>
        <td><span class="status-badge ${p.run_status === 'locked' ? 'st-present' : 'st-late'}">${UI.esc(p.run_status)}</span></td>
        <td class="num">${p.present_days} / ${p.working_days_in_month}</td>
        <td class="num">${UI.fmtHoursDec(p.payable_hours)}</td>
        <td class="num">${p.overtime_hours > 0 ? UI.fmtHoursDec(p.overtime_hours) : '-'}</td>
        <td class="num">${UI.fmtMoney(p.gross_pay, cur)}</td>
        <td class="num fw-bold">${UI.fmtMoney(p.net_pay, cur)}</td>
        <td class="text-end"><button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-view-payslip="${UI.esc(p.payroll_month)}">Payslip</button></td>
      </tr>
    `).join('');

    const auditRows = auditLogs.map((a) => `
      <tr>
        <td>${UI.esc(a.performed_at)}</td>
        <td>${UI.esc(a.work_date)}</td>
        <td><span class="badge bg-light text-dark border">${UI.esc(a.action)}</span></td>
        <td>${UI.esc(a.reason)}</td>
        <td>${UI.esc(a.performed_by_name || '-')}</td>
      </tr>
    `).join('');

    const bodyHtml = `
      <div class="emp-profile-tabs">
        <div class="p-3 rounded border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2" style="background:#f8fafc;">
          <div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <h5 class="mb-0 fw-bold" style="color:#0f285c;">${UI.esc(e.full_name)}</h5>
              <span class="badge bg-primary">${UI.esc(e.emp_code)}</span>
              <span class="badge bg-light text-dark border">${UI.esc(e.employment_type || 'Permanent')}</span>
              ${e.is_active ? '<span class="status-badge st-present">Active</span>' : '<span class="status-badge st-unpaid_leave">Inactive</span>'}
            </div>
            <div class="text-muted mt-1" style="font-size:0.93rem;">
              ${UI.esc(e.designation)} &bull; ${UI.esc(e.department)} &bull; Joined: <strong>${UI.esc(e.joining_date)}</strong> &bull;
              Device ID: <strong>${UI.esc(e.device_user_id || 'Unmapped')}</strong>
            </div>
          </div>
          <div class="text-end">
            <div class="fw-bold fs-5 text-primary">${UI.fmtMoney(e.salary_rate, cur)}${e.salary_type === 'hourly' ? '/hr' : '/mo'}</div>
            <div class="small text-muted">Shift: <strong>${UI.esc(e.shift_name || '-')}</strong>${e.shift_start ? ` (${UI.esc(UI.fmtTime12(e.shift_start))} – ${UI.esc(UI.fmtTime12(e.shift_end))})` : ''}</div>
          </div>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">Present</div><div class="fw-bold fs-5 text-success">${stats.present_days}</div></div></div>
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">Absent</div><div class="fw-bold fs-5 text-danger">${stats.absent_days}</div></div></div>
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">Late Days</div><div class="fw-bold fs-5 text-warning">${stats.late_days}</div></div></div>
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">Worked</div><div class="fw-bold fs-6 text-primary">${UI.fmtHoursDec(stats.total_worked_hours)}</div></div></div>
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">OT Total</div><div class="fw-bold fs-6 text-dark">${UI.fmtHoursDec(stats.total_ot_hours)}</div></div></div>
          <div class="col-4 col-md-2"><div class="p-2 rounded border text-center bg-white"><div class="small text-muted">Missing</div><div class="fw-bold fs-5 text-danger">${stats.missing_days}</div></div></div>
        </div>

        <ul class="nav nav-tabs mb-3" role="tablist">
          <li class="nav-item"><button class="nav-link active fw-semibold" data-bs-toggle="tab" data-bs-target="#prof-overview" type="button"><i class="bi bi-person-lines-fill me-1"></i>Overview</button></li>
          <li class="nav-item"><button class="nav-link fw-semibold" data-bs-toggle="tab" data-bs-target="#prof-shifts" type="button"><i class="bi bi-clock-history me-1"></i>Shift History (${shiftHistory.length})</button></li>
          <li class="nav-item"><button class="nav-link fw-semibold" data-bs-toggle="tab" data-bs-target="#prof-att" type="button"><i class="bi bi-calendar-check me-1"></i>Attendance (${attendanceHistory.length})</button></li>
          <li class="nav-item"><button class="nav-link fw-semibold" data-bs-toggle="tab" data-bs-target="#prof-hr" type="button"><i class="bi bi-journal-check me-1"></i>Leaves &amp; Gate Pass</button></li>
          <li class="nav-item"><button class="nav-link fw-semibold" data-bs-toggle="tab" data-bs-target="#prof-pay" type="button"><i class="bi bi-receipt me-1"></i>Payroll &amp; Audit</button></li>
        </ul>

        <div class="tab-content">
          <div class="tab-pane fade show active" id="prof-overview">
            <div class="row g-3">
              <div class="col-md-6">
                <table class="table table-modern">
                  <thead><tr><th colspan="2">Personal &amp; Job Details</th></tr></thead>
                  <tbody>
                    <tr><td class="fw-semibold" style="width:42%;">Gender</td><td>${UI.esc(e.gender || '-')}</td></tr>
                    <tr><td class="fw-semibold">Date of Birth</td><td>${UI.esc(e.dob || '-')}</td></tr>
                    <tr><td class="fw-semibold">Phone / Email</td><td>${UI.esc(e.phone || '-')} / ${UI.esc(e.email || '-')}</td></tr>
                    <tr><td class="fw-semibold">Address</td><td>${UI.esc(e.address || '-')}</td></tr>
                    <tr><td class="fw-semibold">Boarding Place / Bus</td><td>${UI.esc(e.boarding_place || '-')} ${e.bus_no ? `<span class="badge bg-primary-subtle text-primary ms-1">${UI.esc(e.bus_no)}</span>` : ''}</td></tr>
                    <tr><td class="fw-semibold">Emergency Contact</td><td>${UI.esc(e.emergency_contact_name || '-')} ${e.emergency_contact_phone ? `(${UI.esc(e.emergency_contact_phone)})` : ''}</td></tr>
                    <tr><td class="fw-semibold">Salary Date</td><td>${UI.esc(paydayText)}</td></tr>
                    <tr><td class="fw-semibold">Shift Allowance</td><td>${UI.fmtMoney(e.shift_allowance_per_day || 0, cur)} / day</td></tr>
                    ${e.exit_date ? `<tr><td class="fw-semibold text-danger">Exit Info</td><td class="text-danger">${UI.esc(e.exit_date)} — ${UI.esc(e.exit_reason || '')}</td></tr>` : ''}
                  </tbody>
                </table>
              </div>
              <div class="col-md-6">
                <table class="table table-modern">
                  <thead><tr><th colspan="2">Bank &amp; Statutory Details</th></tr></thead>
                  <tbody>
                    <tr><td class="fw-semibold" style="width:42%;">Bank Name</td><td>${UI.esc(e.bank_name || '-')}</td></tr>
                    <tr><td class="fw-semibold">Account Number</td><td>${UI.esc(e.account_number || '-')}</td></tr>
                    <tr><td class="fw-semibold">IFSC Code</td><td>${UI.esc(e.ifsc_code || '-')}</td></tr>
                    <tr><td class="fw-semibold">UAN (PF)</td><td>${UI.esc(e.uan_number || '-')}</td></tr>
                    <tr><td class="fw-semibold">ESIC Number</td><td>${UI.esc(e.esic_number || '-')}</td></tr>
                    <tr><td class="fw-semibold">PAN / Aadhaar (last 4)</td><td>${UI.esc(e.pan_number || '-')} / ${e.aadhaar_last4 ? `XXXX-${UI.esc(e.aadhaar_last4)}` : '-'}</td></tr>
                    <tr><td class="fw-semibold">Applicability</td><td>
                      <span class="badge ${e.pf_applicable ? 'bg-success-subtle text-success' : 'bg-light text-muted border'} me-1">PF: ${e.pf_applicable ? 'Yes' : 'No'}</span>
                      <span class="badge ${e.esi_applicable ? 'bg-success-subtle text-success' : 'bg-light text-muted border'} me-1">ESI: ${e.esi_applicable ? 'Yes' : 'No'}</span>
                      <span class="badge ${e.pt_applicable ? 'bg-success-subtle text-success' : 'bg-light text-muted border'}">PT: ${e.pt_applicable ? 'Yes' : 'No'}</span>
                    </td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="tab-pane fade" id="prof-shifts">
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>Shift</th><th>Timings</th><th>Effective From</th><th>Source</th><th>Changed By</th><th>Recorded At</th><th>Notes</th></tr></thead>
                <tbody>${shiftRows || '<tr><td colspan="7" class="text-center text-muted py-4">No shift history recorded yet.</td></tr>'}</tbody>
              </table>
            </div>
          </div>

          <div class="tab-pane fade" id="prof-att">
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>Date</th><th>Shift</th><th>First IN</th><th>Last OUT</th><th class="num">Worked</th><th class="num">OT</th><th class="num">Late</th><th>Status</th><th>Notes</th></tr></thead>
                <tbody>${attRows || '<tr><td colspan="9" class="text-center text-muted py-4">No attendance history yet.</td></tr>'}</tbody>
              </table>
            </div>
          </div>

          <div class="tab-pane fade" id="prof-hr">
            <h6 class="fw-bold mb-2">Leaves (${leaves.length})</h6>
            <div class="table-responsive mb-3">
              <table class="table table-modern">
                <thead><tr><th>Dates</th><th>Type</th><th>Reason</th><th>Approved By</th></tr></thead>
                <tbody>${leaveRows || '<tr><td colspan="4" class="text-center text-muted py-2">No leave entries.</td></tr>'}</tbody>
              </table>
            </div>
            <h6 class="fw-bold mb-2">Gate Passes (${gatePasses.length})</h6>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>Date</th><th>Category</th><th>Time</th><th class="num">Duration</th><th>Reason</th></tr></thead>
                <tbody>${gpRows || '<tr><td colspan="5" class="text-center text-muted py-2">No gate passes issued.</td></tr>'}</tbody>
              </table>
            </div>
          </div>

          <div class="tab-pane fade" id="prof-pay">
            <h6 class="fw-bold mb-2">Payroll History (${payrollHistory.length})</h6>
            <div class="table-responsive mb-3">
              <table class="table table-modern">
                <thead><tr><th>Month</th><th>Status</th><th class="num">P / WD</th><th class="num">Payable</th><th class="num">OT</th><th class="num">Gross</th><th class="num">Net Pay</th><th></th></tr></thead>
                <tbody>${payRows || '<tr><td colspan="8" class="text-center text-muted py-2">No payroll generated yet.</td></tr>'}</tbody>
              </table>
            </div>
            <h6 class="fw-bold mb-2">Attendance Correction Audit Log (${auditLogs.length})</h6>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>When</th><th>Work Date</th><th>Action</th><th>Reason</th><th>Performed By</th></tr></thead>
                <tbody>${auditRows || '<tr><td colspan="5" class="text-center text-muted py-2">No manual corrections recorded.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const footerHtml = `
      ${App.isAdmin() ? `<button class="btn btn-primary px-4" id="prof-edit-btn"><i class="bi bi-pencil me-1"></i> Edit Employee</button>` : ''}
      <button class="btn btn-secondary px-4" data-bs-dismiss="modal">Close</button>
    `;

    const modalEl = UI.showModal({
      title: `Employee Profile & History — ${e.emp_code}`,
      bodyHtml,
      footerHtml,
      size: 'modal-xl'
    });

    const editBtn = modalEl.querySelector('#prof-edit-btn');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        this.openModal(e, shifts, deptItems, desigItems, settings, container, boardingPlaceItems, allEmployees);
      });
    }

    modalEl.querySelectorAll('[data-view-payslip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const month = btn.getAttribute('data-view-payslip');
        if (App.views.payroll && typeof App.views.payroll.openPayslipModal === 'function') {
          App.views.payroll.openPayslipModal(month, e.id);
        }
      });
    });
  },

  async openMasterModal(kind, container) {
    const cfgMap = {
      department: {
        title: 'Manage Departments', label: 'Department', placeholder: 'e.g. Quality Control',
        listApi: 'listDepartments', addApi: 'addDepartment', delApi: 'deleteDepartment'
      },
      designation: {
        title: 'Manage Designations', label: 'Designation', placeholder: 'e.g. Machine Operator',
        listApi: 'listDesignations', addApi: 'addDesignation', delApi: 'deleteDesignation'
      },
      boarding_place: {
        title: 'Manage Boarding Places', label: 'Boarding Place', placeholder: 'e.g. Guindy / Tambaram / Own Transport',
        listApi: 'listBoardingPlaces', addApi: 'addBoardingPlace', delApi: 'deleteBoardingPlace'
      }
    };
    const cfg = cfgMap[kind] || cfgMap.department;
    const items = await API.call(cfg.listApi);

    const rowsHtml = items.map((item) => `
      <tr>
        <td class="fw-semibold">${UI.esc(item.name)}</td>
        <td class="num text-muted">${item.emp_count} employee(s)</td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2" data-del-master="${item.id}" ${item.emp_count > 0 ? 'disabled title="Assigned to employees"' : ''}>
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>
    `).join('');

    const bodyHtml = `
      <form id="master-add-form" class="input-group input-group-sm mb-3">
        <input type="text" class="form-control" id="master-new-name" placeholder="${UI.esc(cfg.placeholder)}" required />
        <button class="btn btn-primary" type="submit"><i class="bi bi-plus-lg me-1"></i> Add ${UI.esc(cfg.label)}</button>
      </form>
      <div class="table-responsive border rounded" style="max-height: 300px; overflow-y: auto;">
        <table class="table table-modern">
          <thead><tr><th>Name</th><th class="num">Assigned</th><th></th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="3" class="text-center text-muted py-3">None added yet.</td></tr>'}</tbody>
        </table>
      </div>
    `;

    const modalEl = UI.showModal({
      title: cfg.title,
      size: 'modal-md',
      bodyHtml,
      footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Done</button>`
    });

    modalEl.querySelector('#master-add-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const name = modalEl.querySelector('#master-new-name').value.trim();
      if (!name) return;
      try {
        await API.call(cfg.addApi, name);
        UI.toast(`${cfg.label} "${name}" added.`);
        await this.render(container);
        this.openMasterModal(kind, container);
      } catch (err) { UI.toast(err.message, 'danger'); }
    });

    modalEl.querySelectorAll('[data-del-master]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await API.call(cfg.delApi, Number(btn.getAttribute('data-del-master')));
          UI.toast(`${cfg.label} deleted.`);
          await this.render(container);
          this.openMasterModal(kind, container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
  },

  buildOptions(list, selectedValue) {
    const names = list.map((x) => x.name);
    if (selectedValue && !names.some((n) => n.toLowerCase() === String(selectedValue).toLowerCase())) {
      names.unshift(String(selectedValue));
    }
    return names.map((n) => (
      `<option value="${UI.esc(n)}" ${String(selectedValue || '').toLowerCase() === n.toLowerCase() ? 'selected' : ''}>${UI.esc(n)}</option>`
    )).join('');
  },

  openModal(emp, shifts, deptItems, desigItems, settings, container, boardingPlaceItems = [], allEmployees = []) {
    const e = emp || {
      emp_code: '', device_user_id: '', full_name: '', gender: '', dob: '',
      employment_type: 'Permanent',
      department: deptItems[0] ? deptItems[0].name : 'General',
      designation: desigItems[0] ? desigItems[0].name : 'Staff',
      phone: '', email: '', address: '', boarding_place: '', bus_no: '',
      emergency_contact_name: '', emergency_contact_phone: '',
      joining_date: UI.today(), salary_date: 5, exit_date: '', exit_reason: '',
      shift_id: shifts[0] ? shifts[0].id : '', salary_type: 'monthly', salary_rate: 0,
      bank_name: '', account_number: '', ifsc_code: '',
      uan_number: '', esic_number: '', pan_number: '', aadhaar_last4: '',
      pf_applicable: 1, esi_applicable: 1, pt_applicable: 1, is_active: 1
    };
    const busNos = [...new Set((allEmployees || []).map((x) => (x.bus_no || '').trim()).filter(Boolean))].sort();
    const cur = App.company.currencySymbol;
    const otMult = Number(settings.overtime_multiplier || 1.5);
    let lastMonthlyInput = e.salary_type === 'monthly' ? (Number(e.salary_rate) || 0) : 0;

    const bodyHtml = `
      <form id="emp-form" class="emp-modal-form">
        <ul class="nav nav-tabs mb-4" role="tablist">
          <li class="nav-item"><button class="nav-link active" data-bs-toggle="tab" data-bs-target="#tab-basic" type="button"><i class="bi bi-person-vcard me-2"></i>Basic &amp; Salary</button></li>
          <li class="nav-item"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#tab-bank" type="button"><i class="bi bi-bank me-2"></i>Bank, Address &amp; Bus</button></li>
          <li class="nav-item"><button class="nav-link" data-bs-toggle="tab" data-bs-target="#tab-stat" type="button"><i class="bi bi-shield-check me-2"></i>Statutory &amp; Exit</button></li>
        </ul>

        <div class="tab-content">
          <div class="tab-pane fade show active" id="tab-basic">
            <div class="row g-3">
              <div class="col-md-3">
                <label class="form-label">Employee ID *</label>
                <input class="form-control" name="emp_code" value="${UI.esc(e.emp_code)}" placeholder="EMP005" required />
              </div>
              <div class="col-md-3">
                <label class="form-label">eSSL Device ID</label>
                <input class="form-control" name="device_user_id" value="${UI.esc(e.device_user_id || '')}" placeholder="e.g. 105" />
              </div>
              <div class="col-md-3">
                <label class="form-label">Joining Date *</label>
                <input type="date" class="form-control" name="joining_date" value="${UI.esc(e.joining_date)}" required />
              </div>
              <div class="col-md-3">
                <label class="form-label">Salary Date (1–31)</label>
                <input type="number" min="1" max="31" class="form-control" name="salary_date" value="${e.salary_date != null ? UI.esc(e.salary_date) : ''}" placeholder="5" />
              </div>
              <div class="col-md-4">
                <label class="form-label">Full Name *</label>
                <input class="form-control" name="full_name" value="${UI.esc(e.full_name)}" required />
              </div>
              <div class="col-md-2">
                <label class="form-label">Gender</label>
                <select class="form-select" name="gender">
                  <option value="" ${!e.gender ? 'selected' : ''}>Select</option>
                  <option value="Male" ${e.gender === 'Male' ? 'selected' : ''}>Male</option>
                  <option value="Female" ${e.gender === 'Female' ? 'selected' : ''}>Female</option>
                  <option value="Other" ${e.gender === 'Other' ? 'selected' : ''}>Other</option>
                </select>
              </div>
              <div class="col-md-3">
                <label class="form-label">Date of Birth</label>
                <input type="date" class="form-control" name="dob" value="${UI.esc(e.dob || '')}" />
              </div>
              <div class="col-md-3">
                <label class="form-label">Category</label>
                <select class="form-select" name="employment_type">
                  ${['Permanent', 'Contract', 'Trainee', 'Daily Wage', 'Staff'].map((t) => `<option value="${t}" ${(e.employment_type || 'Permanent') === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label">Department *</label>
                <div class="input-group">
                  <select class="form-select" name="department" id="emp-dept-select" required>${this.buildOptions(deptItems, e.department)}</select>
                  <button type="button" class="btn btn-outline-primary" id="btn-quick-add-dept" title="Add department"><i class="bi bi-plus-lg"></i></button>
                </div>
                <div class="input-group mt-2 d-none" id="quick-dept-box">
                  <input type="text" class="form-control" id="quick-dept-input" placeholder="New department name" />
                  <button type="button" class="btn btn-success" id="quick-dept-save"><i class="bi bi-check-lg"></i></button>
                  <button type="button" class="btn btn-outline-secondary" id="quick-dept-cancel"><i class="bi bi-x-lg"></i></button>
                </div>
              </div>
              <div class="col-md-4">
                <label class="form-label">Designation *</label>
                <div class="input-group">
                  <select class="form-select" name="designation" id="emp-desig-select" required>${this.buildOptions(desigItems, e.designation)}</select>
                  <button type="button" class="btn btn-outline-primary" id="btn-quick-add-desig" title="Add designation"><i class="bi bi-plus-lg"></i></button>
                </div>
                <div class="input-group mt-2 d-none" id="quick-desig-box">
                  <input type="text" class="form-control" id="quick-desig-input" placeholder="New designation name" />
                  <button type="button" class="btn btn-success" id="quick-desig-save"><i class="bi bi-check-lg"></i></button>
                  <button type="button" class="btn btn-outline-secondary" id="quick-desig-cancel"><i class="bi bi-x-lg"></i></button>
                </div>
              </div>
              <div class="col-md-4">
                <label class="form-label">Assigned Shift</label>
                <select class="form-select" name="shift_id" id="emp-shift-select">
                  ${shifts.map((s) => `<option value="${s.id}" ${Number(e.shift_id) === s.id ? 'selected' : ''}>${UI.esc(s.name)} (${s.start_time}-${s.end_time})</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label">Salary Type</label>
                <select class="form-select" name="salary_type" id="emp-salary-type">
                  <option value="monthly" ${e.salary_type === 'monthly' ? 'selected' : ''}>Monthly Salary</option>
                  <option value="hourly" ${e.salary_type === 'hourly' ? 'selected' : ''}>Hourly Rate</option>
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label" id="emp-rate-label">${e.salary_type === 'hourly' ? `Hourly Rate (${UI.esc(cur)}/hr) *` : `Monthly Salary (${UI.esc(cur)}) *`}</label>
                <input type="number" step="0.01" min="0" class="form-control" name="salary_rate" id="emp-salary-rate" value="${UI.esc(e.salary_rate)}" required />
              </div>
              <div class="col-md-4 d-flex align-items-end pb-2">
                <div class="form-check form-switch d-flex align-items-center gap-2 mb-0">
                  <input class="form-check-input mt-0" type="checkbox" name="is_active" id="emp-active" ${e.is_active ? 'checked' : ''} />
                  <label class="form-check-label fw-semibold" for="emp-active">Active Employee</label>
                </div>
              </div>
              <div class="col-12 mt-2">
                <div class="p-3 rounded border" id="emp-salary-calc-box" style="background:#f8fafc;"></div>
              </div>
            </div>
          </div>

          <div class="tab-pane fade" id="tab-bank">
            <div class="row g-3">
              <div class="col-md-4"><label class="form-label">Bank Name</label><input class="form-control" name="bank_name" value="${UI.esc(e.bank_name || '')}" placeholder="SBI / HDFC / ICICI" /></div>
              <div class="col-md-5"><label class="form-label">Account Number</label><input class="form-control" name="account_number" value="${UI.esc(e.account_number || '')}" placeholder="Enter bank account number" /></div>
              <div class="col-md-3"><label class="form-label">IFSC Code</label><input class="form-control text-uppercase" name="ifsc_code" value="${UI.esc(e.ifsc_code || '')}" placeholder="SBIN0001234" /></div>
              <div class="col-md-4"><label class="form-label">Phone Number</label><input class="form-control" name="phone" value="${UI.esc(e.phone || '')}" placeholder="10-digit mobile" /></div>
              <div class="col-md-8"><label class="form-label">Email Address</label><input type="email" class="form-control" name="email" value="${UI.esc(e.email || '')}" placeholder="employee@company.com" /></div>
              <div class="col-12"><label class="form-label">Residential Address</label><input class="form-control" name="address" value="${UI.esc(e.address || '')}" placeholder="Door no, street, area, city, pincode" /></div>
              <div class="col-md-6">
                <label class="form-label"><i class="bi bi-geo-alt me-1 text-primary"></i>Boarding Place (Stop)</label>
                <div class="input-group">
                  <select class="form-select" name="boarding_place" id="emp-bp-select">
                    <option value="" ${!e.boarding_place ? 'selected' : ''}>Select Boarding Place</option>
                    ${this.buildOptions(boardingPlaceItems, e.boarding_place)}
                  </select>
                  <button type="button" class="btn btn-outline-primary" id="btn-quick-add-bp" title="Add boarding place"><i class="bi bi-plus-lg"></i></button>
                </div>
                <div class="input-group mt-2 d-none" id="quick-bp-box">
                  <input type="text" class="form-control" id="quick-bp-input" placeholder="New boarding place name" />
                  <button type="button" class="btn btn-success" id="quick-bp-save"><i class="bi bi-check-lg"></i></button>
                  <button type="button" class="btn btn-outline-secondary" id="quick-bp-cancel"><i class="bi bi-x-lg"></i></button>
                </div>
              </div>
              <div class="col-md-6">
                <label class="form-label"><i class="bi bi-bus-front me-1 text-primary"></i>Bus No / Route</label>
                <input class="form-control" name="bus_no" list="dl-bus-nos" value="${UI.esc(e.bus_no || '')}" placeholder="e.g. Bus 1 / Route A" />
                <datalist id="dl-bus-nos">${busNos.map((b) => `<option value="${UI.esc(b)}"></option>`).join('')}</datalist>
              </div>
              <div class="col-md-6"><label class="form-label">Emergency Contact Name</label><input class="form-control" name="emergency_contact_name" value="${UI.esc(e.emergency_contact_name || '')}" placeholder="Family / guardian name" /></div>
              <div class="col-md-6"><label class="form-label">Emergency Contact Phone</label><input class="form-control" name="emergency_contact_phone" value="${UI.esc(e.emergency_contact_phone || '')}" placeholder="10-digit mobile" /></div>
            </div>
          </div>

          <div class="tab-pane fade" id="tab-stat">
            <div class="row g-3">
              <div class="col-md-4"><label class="form-label">UAN Number (PF)</label><input class="form-control" name="uan_number" value="${UI.esc(e.uan_number || '')}" placeholder="12-digit UAN" /></div>
              <div class="col-md-4"><label class="form-label">ESIC Number</label><input class="form-control" name="esic_number" value="${UI.esc(e.esic_number || '')}" placeholder="17-digit ESIC" /></div>
              <div class="col-md-2"><label class="form-label">PAN</label><input class="form-control text-uppercase" name="pan_number" value="${UI.esc(e.pan_number || '')}" placeholder="ABCDE1234F" /></div>
              <div class="col-md-2"><label class="form-label">Aadhaar Last 4</label><input class="form-control" maxlength="4" name="aadhaar_last4" value="${UI.esc(e.aadhaar_last4 || '')}" placeholder="1234" /></div>
              <div class="col-12 mt-3">
                <div class="p-3 rounded border bg-light d-flex gap-5 flex-wrap">
                  <div class="form-check form-switch d-flex align-items-center gap-2 mb-0"><input class="form-check-input mt-0" type="checkbox" id="emp-pf" ${e.pf_applicable !== 0 ? 'checked' : ''} /><label class="form-check-label fw-semibold" for="emp-pf">PF Applicable</label></div>
                  <div class="form-check form-switch d-flex align-items-center gap-2 mb-0"><input class="form-check-input mt-0" type="checkbox" id="emp-esi" ${e.esi_applicable !== 0 ? 'checked' : ''} /><label class="form-check-label fw-semibold" for="emp-esi">ESI Applicable</label></div>
                  <div class="form-check form-switch d-flex align-items-center gap-2 mb-0"><input class="form-check-input mt-0" type="checkbox" id="emp-pt" ${e.pt_applicable !== 0 ? 'checked' : ''} /><label class="form-check-label fw-semibold" for="emp-pt">PT Applicable</label></div>
                </div>
              </div>
              <div class="col-12 mt-4 border-top pt-3 fw-bold text-muted">Resignation / Exit Record (optional)</div>
              <div class="col-md-4"><label class="form-label">Exit Date</label><input type="date" class="form-control" name="exit_date" value="${UI.esc(e.exit_date || '')}" /></div>
              <div class="col-md-8"><label class="form-label">Exit Reason</label><input class="form-control" name="exit_reason" value="${UI.esc(e.exit_reason || '')}" placeholder="Resigned / Contract completed" /></div>
            </div>
          </div>
        </div>
      </form>
    `;

    UI.showModal({
      title: emp ? `Edit Employee — ${e.emp_code}` : 'Add Employee',
      bodyHtml,
      footerHtml: `
        <button class="btn btn-secondary px-4" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-primary px-4 fw-semibold" id="emp-save-btn"><i class="bi bi-check-lg me-1"></i> Save Employee</button>
      `,
      size: 'modal-xl'
    });

    const bindInlineAdd = (kind) => {
      const cfgMap = {
        department: {
          label: 'Department', addApi: 'addDepartment', list: deptItems,
          toggleId: 'btn-quick-add-dept', boxId: 'quick-dept-box', inputId: 'quick-dept-input',
          saveId: 'quick-dept-save', cancelId: 'quick-dept-cancel', selectId: 'emp-dept-select'
        },
        designation: {
          label: 'Designation', addApi: 'addDesignation', list: desigItems,
          toggleId: 'btn-quick-add-desig', boxId: 'quick-desig-box', inputId: 'quick-desig-input',
          saveId: 'quick-desig-save', cancelId: 'quick-desig-cancel', selectId: 'emp-desig-select'
        },
        boarding_place: {
          label: 'Boarding Place', addApi: 'addBoardingPlace', list: boardingPlaceItems,
          toggleId: 'btn-quick-add-bp', boxId: 'quick-bp-box', inputId: 'quick-bp-input',
          saveId: 'quick-bp-save', cancelId: 'quick-bp-cancel', selectId: 'emp-bp-select'
        }
      };
      const cfg = cfgMap[kind];
      const toggleBtn = document.getElementById(cfg.toggleId);
      const box = document.getElementById(cfg.boxId);
      const input = document.getElementById(cfg.inputId);
      const saveBtn = document.getElementById(cfg.saveId);
      const cancelBtn = document.getElementById(cfg.cancelId);
      const selectEl = document.getElementById(cfg.selectId);

      const closeBox = () => {
        box.classList.add('d-none');
        input.value = '';
      };

      const doSave = async () => {
        const name = input.value.trim();
        if (!name) {
          input.focus();
          return;
        }
        saveBtn.disabled = true;
        try {
          const added = await API.call(cfg.addApi, name);
          const opt = document.createElement('option');
          opt.value = added.name;
          opt.textContent = added.name;
          opt.selected = true;
          selectEl.appendChild(opt);
          cfg.list.push(added);
          UI.toast(`${cfg.label} "${added.name}" added.`);
          closeBox();
        } catch (err) {
          UI.toast(err.message, 'danger');
        } finally {
          saveBtn.disabled = false;
        }
      };

      toggleBtn.addEventListener('click', () => {
        box.classList.toggle('d-none');
        if (!box.classList.contains('d-none')) input.focus();
      });
      saveBtn.addEventListener('click', doSave);
      cancelBtn.addEventListener('click', closeBox);
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); doSave(); }
        if (ev.key === 'Escape') { ev.preventDefault(); closeBox(); }
      });
    };

    bindInlineAdd('department');
    bindInlineAdd('designation');
    bindInlineAdd('boarding_place');

    const shiftSel = document.getElementById('emp-shift-select');
    const typeSel = document.getElementById('emp-salary-type');
    const rateInput = document.getElementById('emp-salary-rate');
    const rateLabel = document.getElementById('emp-rate-label');
    const calcBox = document.getElementById('emp-salary-calc-box');

    const getCalcCtx = () => {
      const shift = shifts.find((s) => s.id === Number(shiftSel.value)) || shifts[0] || null;
      const workingDays = this.computeWorkingDays(shift, settings);
      const stdHours = this.getStdHours(shift, settings);
      return { workingDays, stdHours, totalHours: workingDays * stdHours };
    };

    const updateCalcPreview = () => {
      const { workingDays, stdHours, totalHours } = getCalcCtx();
      const mode = typeSel.value;
      const rateVal = Math.max(0, Number(rateInput.value || 0));

      if (mode === 'monthly') {
        lastMonthlyInput = rateVal;
        rateLabel.textContent = `Monthly Salary (${cur}) *`;
        const perHour = totalHours > 0 ? rateVal / totalHours : 0;
        calcBox.innerHTML = `
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div style="font-size:0.96rem;">
              <i class="bi bi-calculator text-primary me-1"></i>
              <strong>Auto Breakdown</strong> <span class="text-muted">(${workingDays}d &times; ${stdHours}h = ${totalHours}h/mo)</span>
              <div class="mt-1">
                Per Hour: <strong class="text-primary">${UI.fmtMoney(perHour, cur)}/hr</strong> &bull;
                Per Day: <strong>${UI.fmtMoney(perHour * stdHours, cur)}</strong> &bull;
                OT (${otMult}&times;): <strong>${UI.fmtMoney(perHour * otMult, cur)}/hr</strong>
              </div>
            </div>
            ${perHour > 0 ? `<button type="button" class="btn btn-outline-primary" id="btn-convert-to-hourly">Switch to Hourly (${UI.fmtMoney(perHour, cur)}/hr)</button>` : ''}
          </div>
        `;
        const convBtn = document.getElementById('btn-convert-to-hourly');
        if (convBtn) convBtn.addEventListener('click', () => { typeSel.value = 'hourly'; rateInput.value = perHour.toFixed(2); updateCalcPreview(); });
      } else {
        rateLabel.textContent = `Hourly Rate (${cur}/hr) *`;
        calcBox.innerHTML = `
          <div class="row g-2 align-items-center">
            <div class="col-md-7" style="font-size:0.96rem;">
              <i class="bi bi-calculator text-primary me-1"></i><strong>Hourly Breakdown</strong>
              <div class="mt-1">
                Per Hour: <strong class="text-primary">${UI.fmtMoney(rateVal, cur)}/hr</strong> &bull;
                Per Day: <strong>${UI.fmtMoney(rateVal * stdHours, cur)}</strong> &bull;
                OT (${otMult}&times;): <strong>${UI.fmtMoney(rateVal * otMult, cur)}/hr</strong> &bull;
                Est. Mo: <strong>${UI.fmtMoney(rateVal * totalHours, cur)}</strong>
              </div>
            </div>
            <div class="col-md-5">
              <div class="input-group">
                <span class="input-group-text">Total/Mo (${UI.esc(cur)})</span>
                <input type="number" step="1" min="0" class="form-control" id="emp-monthly-helper" placeholder="e.g. 21600" value="${lastMonthlyInput > 0 ? UI.esc(lastMonthlyInput) : ''}" />
              </div>
            </div>
          </div>
        `;
        const helper = document.getElementById('emp-monthly-helper');
        if (helper) {
          helper.addEventListener('input', () => {
            const total = Math.max(0, Number(helper.value || 0));
            lastMonthlyInput = total;
            if (total > 0 && totalHours > 0) {
              const hr = total / totalHours;
              rateInput.value = hr.toFixed(2);
              const infoDiv = calcBox.querySelector('.col-md-7 .mt-1');
              if (infoDiv) infoDiv.innerHTML = `Per Hour: <strong class="text-primary">${UI.fmtMoney(hr, cur)}/hr</strong> &bull; Per Day: <strong>${UI.fmtMoney(hr * stdHours, cur)}</strong> &bull; OT (${otMult}&times;): <strong>${UI.fmtMoney(hr * otMult, cur)}/hr</strong> &bull; Est. Mo: <strong>${UI.fmtMoney(total, cur)}</strong>`;
            }
          });
        }
      }
    };

    typeSel.addEventListener('change', () => {
      const { totalHours } = getCalcCtx();
      const cv = Number(rateInput.value || 0);
      if (typeSel.value === 'hourly' && cv > 0 && lastMonthlyInput === cv && totalHours > 0) rateInput.value = (cv / totalHours).toFixed(2);
      else if (typeSel.value === 'monthly' && lastMonthlyInput > 0) rateInput.value = lastMonthlyInput.toFixed(2);
      updateCalcPreview();
    });
    shiftSel.addEventListener('change', updateCalcPreview);
    rateInput.addEventListener('input', updateCalcPreview);
    updateCalcPreview();

    document.getElementById('emp-save-btn').addEventListener('click', async () => {
      const form = document.getElementById('emp-form');
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const payload = {
        ...Object.fromEntries(fd.entries()),
        id: emp ? emp.id : undefined,
        pf_applicable: form.querySelector('#emp-pf').checked,
        esi_applicable: form.querySelector('#emp-esi').checked,
        pt_applicable: form.querySelector('#emp-pt').checked,
        is_active: form.querySelector('#emp-active').checked
      };
      try {
        await API.call('saveEmployee', payload);
        UI.hideModal();
        UI.toast(emp ? 'Employee updated.' : 'Employee added.');
        this.render(container);
      } catch (err) { UI.toast(err.message, 'danger'); }
    });
  }
});
