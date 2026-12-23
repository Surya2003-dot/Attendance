'use strict';

App.registerView('payroll', {
  title: 'Payroll & Monthly Salary',
  month: UI.currentMonth(),
  search: '',
  dept: 'all',
  boardingPlace: 'all',

  async render(container) {
    const [data, employees, depts, boardingPlaces] = await Promise.all([
      API.call('getPayrollRun', this.month),
      API.call('listEmployees', { includeInactive: false }),
      API.call('getDepartments'),
      API.call('getBoardingPlaces')
    ]);
    const liveEmpMap = new Map(employees.map((e) => [Number(e.id), e]));
    const { run, items, adjustments } = data;
    const isLocked = run && run.status === 'locked';
    const cur = App.company.currencySymbol;
    const otMult = (run && run.rules_snapshot && run.rules_snapshot.overtime_multiplier)
      ? Number(run.rules_snapshot.overtime_multiplier)
      : 1.5;

    const q = this.search.trim().toLowerCase();
    const filteredItems = items.filter((item) => {
      const emp = item.emp_snapshot || {};
      const live = liveEmpMap.get(Number(item.employee_id)) || {};
      const bp = String(emp.boarding_place || live.boarding_place || '').trim();
      if (this.dept && this.dept !== 'all' && emp.department !== this.dept) return false;
      if (this.boardingPlace && this.boardingPlace !== 'all') {
        if (this.boardingPlace === '__none__' && bp !== '') return false;
        if (this.boardingPlace !== '__none__' && bp.toLowerCase() !== this.boardingPlace.toLowerCase()) return false;
      }
      if (q) {
        const bus = emp.bus_no || live.bus_no || '';
        const hay = `${emp.emp_code || ''} ${emp.full_name || ''} ${emp.department || ''} ${emp.designation || ''} ${bp} ${bus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const itemRows = filteredItems.map((item) => {
      const emp = item.emp_snapshot || {};
      const live = liveEmpMap.get(Number(item.employee_id)) || {};
      const bpDisplay = emp.boarding_place || live.boarding_place || '';
      const busDisplay = emp.bus_no || live.bus_no || '';
      const statDed = Number(item.pf_employee || 0) + Number(item.esi_employee || 0) + Number(item.pt_amount || 0);
      const otherDed = Number(item.advances_total || 0) + Number(item.deductions_total || 0);
      const totalDed = statDed + otherDed;
      const shiftAllw = Number(item.shift_allowance_pay || 0);
      const attBonus = Number(item.attendance_bonus || 0);
      const manualAdd = Number(item.additions_total || 0);
      const extraEarn = shiftAllw + attBonus + manualAdd;
      const paidHolLvDays = Number(item.paid_holiday_days || 0) + Number(item.paid_leave_days || 0);
      const workedHrs = Number(item.regular_hours || 0) + Number(item.overtime_hours || 0);
      const baseAndHolPay = Number(item.regular_pay || 0) + Number(item.paid_leave_holiday_pay || 0);
      const salaryTypeLabel = emp.salary_type === 'hourly' ? 'Hourly' : 'Monthly';

      const attParts = [];
      if (paidHolLvDays > 0) attParts.push(`${paidHolLvDays} Paid Hol/Leave`);
      if (item.late_days > 0) attParts.push(`${item.late_days} Late`);
      if (item.unpaid_leave_days > 0) attParts.push(`${item.unpaid_leave_days} Unpaid Leave`);

      return `
        <tr class="${item.held_for_review ? 'table-warning' : ''}" data-daywise="${item.employee_id}" style="cursor:pointer;" title="Click row to see full attendance history and salary calculation">
          <td>
            <div class="d-flex align-items-center gap-1 flex-wrap">
              <strong style="color:#0f285c;">${UI.esc(emp.full_name)}</strong>
              <span class="badge bg-light text-dark border" style="font-size:0.68rem;">${UI.esc(emp.emp_code)}</span>
            </div>
            <div class="payroll-sub mt-1">
              ${UI.esc(emp.department || '-')} &bull; ${salaryTypeLabel}
            </div>
            <div class="payroll-sub">
              Rate: <strong>${UI.fmtMoney(item.hourly_rate, cur)}/hr</strong>
            </div>
            ${(bpDisplay || busDisplay) ? `<div class="payroll-sub text-primary"><i class="bi bi-bus-front me-1"></i>${UI.esc(bpDisplay || '-')}${busDisplay ? ` (${UI.esc(busDisplay)})` : ''}</div>` : ''}
          </td>
          <td>
            <div class="fw-semibold" style="font-size:0.84rem;">
              <span class="text-success">${item.present_days} Present</span>
              <span class="text-muted mx-1">&bull;</span>
              <span class="${item.absent_days > 0 ? 'text-danger' : 'text-muted'}">${item.absent_days} Absent</span>
            </div>
            ${attParts.length ? `<div class="payroll-sub mt-1">${attParts.map((p) => UI.esc(p)).join(' &bull; ')}</div>` : ''}
            ${item.missing_punch_days > 0 ? `<div class="mt-1"><span class="badge bg-warning text-dark" style="font-size:0.7rem;"><i class="bi bi-exclamation-triangle me-1"></i>${item.missing_punch_days} Missing Punch</span></div>` : ''}
          </td>
          <td>
            <div class="fw-bold text-dark">${UI.fmtHoursDec(item.payable_hours)} <span class="fw-normal text-muted" style="font-size:0.75rem;">payable</span></div>
            <div class="payroll-sub mt-1">Worked: ${UI.fmtHoursDec(workedHrs)}</div>
            <div class="payroll-sub">
              ${item.overtime_hours > 0 ? `<span class="text-primary fw-semibold">OT: ${UI.fmtHoursDec(item.overtime_hours)}</span>` : '<span class="text-muted">OT: 0m</span>'}
              ${item.paid_leave_holiday_hours > 0 ? ` &bull; Hol/Lv: ${UI.fmtHoursDec(item.paid_leave_holiday_hours)}` : ''}
            </div>
          </td>
          <td class="num">
            <div class="fw-bold">${UI.fmtMoney(item.gross_pay, cur)}</div>
            <div class="payroll-sub mt-1">Base/Hol: ${UI.fmtMoney(baseAndHolPay, cur)}</div>
            ${item.overtime_pay > 0 ? `<div class="payroll-sub text-primary">+ OT Pay: ${UI.fmtMoney(item.overtime_pay, cur)}</div>` : ''}
            ${extraEarn > 0 ? `<div class="payroll-sub text-success">+ Allw/Bonus: ${UI.fmtMoney(extraEarn, cur)}</div>` : ''}
          </td>
          <td class="num">
            <div class="fw-semibold ${totalDed > 0 ? 'text-danger' : 'text-muted'}">${totalDed > 0 ? `-${UI.fmtMoney(totalDed, cur)}` : UI.fmtMoney(0, cur)}</div>
            ${statDed > 0 ? `<div class="payroll-sub mt-1">PF/ESI/PT: ${UI.fmtMoney(statDed, cur)}</div>` : ''}
            ${otherDed > 0 ? `<div class="payroll-sub">Adv/Ded: ${UI.fmtMoney(otherDed, cur)}</div>` : ''}
          </td>
          <td class="num">
            <div class="fw-bold text-success" style="font-size:0.96rem;">${UI.fmtMoney(item.net_pay, cur)}</div>
            <div class="mt-1">
              ${item.held_for_review
                ? `<span class="status-badge st-missing_punch" style="font-size:0.65rem;" title="${UI.esc(item.notes)}">Held (${item.missing_punch_days})</span>`
                : `<span class="status-badge ${isLocked ? 'st-present' : 'st-holiday'}" style="font-size:0.65rem;">${isLocked ? 'Locked' : 'Ready'}</span>`}
            </div>
          </td>
          <td class="text-center">
            <div class="d-grid gap-1">
              <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" style="font-size:0.76rem;" data-history="${item.employee_id}" title="View daily attendance &amp; formula">
                <i class="bi bi-calendar3 me-1"></i>Details
              </button>
              <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" style="font-size:0.76rem;" data-payslip="${item.employee_id}" title="View &amp; print A4 payslip">
                <i class="bi bi-receipt me-1"></i>Payslip
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    const adjRows = adjustments.map((a) => `
      <tr>
        <td><strong>${UI.esc(a.emp_code)}</strong> — ${UI.esc(a.full_name)}</td>
        <td><span class="badge bg-${a.adj_type === 'addition' ? 'success' : 'danger'}-subtle text-${a.adj_type === 'addition' ? 'success' : 'danger'} text-uppercase">${UI.esc(a.adj_type)}</span></td>
        <td>${UI.esc(a.title)}</td>
        <td class="num text-nowrap fw-semibold">${UI.fmtMoney(a.amount, cur)}</td>
        <td class="small text-muted">${UI.esc(a.notes || '-')}</td>
        <td class="text-end">
          ${(App.isAdmin() && !isLocked) ? `<button class="btn btn-sm btn-outline-danger py-0 px-2" data-del-adj="${a.id}"><i class="bi bi-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <label class="small fw-semibold">Month:</label>
          <input type="month" class="form-control form-control-sm" id="pay-month" value="${UI.esc(this.month)}" style="width:160px;" />
          <input type="text" class="form-control form-control-sm" id="pay-search" value="${UI.esc(this.search)}" placeholder="Search employee..." style="width:170px;" />
          <select class="form-select form-select-sm" id="pay-dept" style="width:155px;">
            <option value="all">All Departments</option>
            ${depts.map((d) => `<option value="${UI.esc(d)}" ${this.dept === d ? 'selected' : ''}>${UI.esc(d)}</option>`).join('')}
          </select>
          <select class="form-select form-select-sm" id="pay-bp" style="width:175px;">
            <option value="all">All Boarding Points</option>
            ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
            <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
          </select>
          ${run
            ? `<span class="status-badge ${isLocked ? 'st-present' : 'st-late'}"><i class="bi bi-${isLocked ? 'lock-fill' : 'unlock'} me-1"></i>${isLocked ? 'Locked (Final)' : 'Draft'}</span>`
            : '<span class="badge bg-light text-muted border">Not Calculated</span>'}
        </div>
        <div class="d-flex gap-2 flex-wrap">
          ${run ? `
            <button class="btn btn-sm btn-outline-success" id="btn-pay-excel"><i class="bi bi-file-earmark-excel me-1"></i> Excel</button>
            <button class="btn btn-sm btn-outline-danger" id="btn-pay-pdf"><i class="bi bi-file-earmark-pdf me-1"></i> PDF</button>
          ` : ''}
          ${(App.isAdmin() && !isLocked) ? `
            <button class="btn btn-sm btn-primary" id="btn-gen-payroll"><i class="bi bi-calculator me-1"></i> ${run ? 'Recalculate Salary' : 'Calculate Month Salary'}</button>
            <button class="btn btn-sm btn-outline-primary" id="btn-add-adj"><i class="bi bi-plus-circle me-1"></i> Advance / Bonus</button>
            ${run ? '<button class="btn btn-sm btn-dark" id="btn-lock-payroll"><i class="bi bi-lock-fill me-1"></i> Lock Month</button>' : ''}
          ` : ''}
        </div>
      </div>

      ${isLocked ? `
        <div class="alert alert-success py-2 small mb-3">
          <i class="bi bi-shield-lock-fill me-2"></i>
          Payroll for <strong>${UI.esc(this.month)}</strong> is <strong>LOCKED (Final)</strong> as of ${UI.esc(run.locked_at)} by ${UI.esc(run.locked_by_name || 'Admin')}.
          Later edits to attendance, employees, leaves, or rules will <strong>not</strong> change this month's amounts.
        </div>
      ` : ''}

      ${(run && run.held_count > 0) ? `
        <div class="alert alert-warning py-2 small mb-3">
          <i class="bi bi-exclamation-triangle-fill me-2"></i>
          <strong>${run.held_count} employee(s) marked "Held"</strong> because they have a missing or open punch (for example, punched IN without punching OUT yet).
          Click <strong>Details</strong> on a row to inspect those days, and fix them in <em>Attendance</em> before locking payroll.
        </div>
      ` : ''}

      <div class="payroll-guide-box mb-3">
        <strong><i class="bi bi-info-circle me-1"></i> How Salary Is Calculated:</strong>
        <span class="ms-1">
          <strong>Net Salary</strong> = <strong>Gross Salary</strong> (Base/Holiday Pay + Overtime at <strong>${otMult}&times;</strong> + Allowances/Bonus)
          &minus; <strong>Deductions</strong> (PF, ESI, Professional Tax, Advances &amp; Other Deductions).
        </span>
        <div class="small text-muted mt-1">
          &bull; <strong>Monthly staff:</strong> Hourly Rate = Monthly Salary &divide; (Working Days &times; Daily Hours).
          &bull; <strong>Hourly staff:</strong> Direct Hourly Rate &times; Payable Hours.
          &bull; <strong>Paid Holidays &amp; Paid Leave</strong> count as full standard hours.
          &bull; <strong>Late arrival</strong> has no separate fine (worked hours already reduce pay).
          &bull; Click any employee row or <strong>Details</strong> to see every day's IN/OUT times &amp; formula.
        </div>
      </div>

      ${run ? `
        <div class="row g-3 mb-3">
          <div class="col-md-3"><div class="stat-card"><div><div class="stat-label">Employees</div><div class="stat-value">${filteredItems.length}<span class="fs-6 text-muted fw-normal"> / ${run.total_employees}</span></div><div class="small text-muted mt-1">Listed for ${UI.esc(this.month)}</div></div><div class="stat-icon bg-light text-dark"><i class="bi bi-people"></i></div></div></div>
          <div class="col-md-3"><div class="stat-card"><div><div class="stat-label">Gross Salary</div><div class="stat-value text-primary" style="font-size:1.3rem;">${UI.fmtMoney(run.total_gross, cur)}</div><div class="small text-muted mt-1">Hours + OT + Bonus</div></div><div class="stat-icon bg-primary-subtle text-primary"><i class="bi bi-wallet2"></i></div></div></div>
          <div class="col-md-3"><div class="stat-card"><div><div class="stat-label">Total Deductions</div><div class="stat-value text-danger" style="font-size:1.3rem;">${UI.fmtMoney(run.total_deductions, cur)}</div><div class="small text-muted mt-1">PF, ESI, PT &amp; Advances</div></div><div class="stat-icon bg-danger-subtle text-danger"><i class="bi bi-dash-circle"></i></div></div></div>
          <div class="col-md-3"><div class="stat-card"><div><div class="stat-label">Net Salary to Pay</div><div class="stat-value text-success" style="font-size:1.3rem;">${UI.fmtMoney(run.total_net, cur)}</div><div class="small text-muted mt-1">Gross minus Deductions</div></div><div class="stat-icon bg-success-subtle text-success"><i class="bi bi-cash-coin"></i></div></div></div>
        </div>
      ` : ''}

      <div class="card-panel mb-3">
        <div class="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <h6 class="mb-0 fw-bold">Monthly Salary Sheet — ${UI.esc(this.month)}</h6>
            <div class="small text-muted">Showing <strong>${filteredItems.length}</strong> employee(s). Click any row to open the full date-by-date attendance &amp; salary breakdown.</div>
          </div>
        </div>
        <div class="table-responsive" style="overflow-x:hidden;">
          <table class="table table-modern table-hover payroll-table">
            <thead>
              <tr>
                <th style="width:21%;">Employee &amp; Rate</th>
                <th style="width:17%;">Attendance</th>
                <th style="width:16%;">Working Hours</th>
                <th class="num" style="width:15%;">Gross Salary</th>
                <th class="num" style="width:12%;">Deductions</th>
                <th class="num" style="width:11%;">Net Salary</th>
                <th class="text-center" style="width:8%;">Actions</th>
              </tr>
            </thead>
            <tbody>${itemRows || '<tr><td colspan="7" class="text-center text-muted py-4">No salary calculated for this month yet. Click <strong>Calculate Month Salary</strong> above to generate it from working hours.</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="card-panel">
        <div class="p-3 border-bottom">
          <h6 class="mb-0 fw-bold">Advances, Bonuses &amp; Other Deductions (${adjustments.length})</h6>
          <div class="small text-muted">One-time amounts added to or deducted from this month's salary only.</div>
        </div>
        <div class="table-responsive">
          <table class="table table-modern">
            <thead><tr><th>Employee</th><th>Type</th><th>Title</th><th class="num">Amount</th><th>Notes</th><th></th></tr></thead>
            <tbody>${adjRows || '<tr><td colspan="6" class="text-center text-muted py-3">No adjustments recorded for this month.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#pay-month').addEventListener('change', (e) => {
      this.month = e.target.value || UI.currentMonth();
      this.render(container);
    });
    container.querySelector('#pay-search').addEventListener('change', (e) => {
      this.search = e.target.value;
      this.render(container);
    });
    container.querySelector('#pay-dept').addEventListener('change', (e) => {
      this.dept = e.target.value;
      this.render(container);
    });
    container.querySelector('#pay-bp').addEventListener('change', (e) => {
      this.boardingPlace = e.target.value;
      this.render(container);
    });

    const exBtn = container.querySelector('#btn-pay-excel');
    if (exBtn) {
      exBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('exportReportExcel', 'salary_register', { month: this.month, boardingPlace: this.boardingPlace });
          if (!res.canceled) UI.toast(`Exported Excel: ${res.path}`);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }
    const pdfBtn = container.querySelector('#btn-pay-pdf');
    if (pdfBtn) {
      pdfBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('exportReportPdf', 'salary_register', { month: this.month, boardingPlace: this.boardingPlace });
          if (!res.canceled) UI.toast(`Exported PDF: ${res.path}`);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const genBtn = container.querySelector('#btn-gen-payroll');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        try {
          await API.call('generatePayroll', this.month);
          UI.toast(`Salary calculated from working hours for ${this.month}.`);
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }

    const lockBtn = container.querySelector('#btn-lock-payroll');
    if (lockBtn) {
      lockBtn.addEventListener('click', async () => {
        if (!confirm(`Lock payroll for ${this.month}? Once locked, later attendance or rule changes cannot alter this month's payroll.`)) return;
        try {
          await API.call('lockPayroll', this.month);
          UI.toast(`Payroll for ${this.month} is now LOCKED.`);
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }

    const adjBtn = container.querySelector('#btn-add-adj');
    if (adjBtn) {
      adjBtn.addEventListener('click', () => {
        UI.showModal({
          title: `Add Advance / Bonus / Deduction — ${this.month}`,
          size: 'modal-md',
          bodyHtml: `
            <form id="adj-form" class="row g-3">
              <div class="col-12">
                <label class="form-label small fw-semibold">Employee *</label>
                <select class="form-select form-select-sm" name="employee_id" required>
                  ${employees.map((e) => `<option value="${e.id}">${UI.esc(e.emp_code)} — ${UI.esc(e.full_name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold">Type *</label>
                <select class="form-select form-select-sm" name="adj_type">
                  <option value="advance">Advance (Deducted)</option>
                  <option value="deduction">Other Deduction</option>
                  <option value="addition">Bonus / Addition</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold">Amount (${UI.esc(cur)}) *</label>
                <input type="number" step="0.01" min="0.01" class="form-control form-control-sm" name="amount" required />
              </div>
              <div class="col-12"><label class="form-label small fw-semibold">Title *</label><input class="form-control form-control-sm" name="title" placeholder="e.g. Festival Bonus / Mid-month Advance" required /></div>
              <div class="col-12"><label class="form-label small fw-semibold">Notes</label><input class="form-control form-control-sm" name="notes" /></div>
            </form>
          `,
          footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-sm btn-primary" id="adj-save">Save Adjustment</button>`
        });

        document.getElementById('adj-save').addEventListener('click', async () => {
          const form = document.getElementById('adj-form');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            await API.call('addAdjustment', {
              payroll_month: this.month,
              employee_id: fd.get('employee_id'),
              adj_type: fd.get('adj_type'),
              title: fd.get('title'),
              amount: fd.get('amount'),
              notes: fd.get('notes')
            });
            UI.hideModal();
            UI.toast('Adjustment saved.');
            this.render(container);
          } catch (err) {
            UI.toast(err.message, 'danger');
          }
        });
      });
    }

    container.querySelectorAll('[data-del-adj]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await API.call('deleteAdjustment', Number(btn.getAttribute('data-del-adj')));
          UI.toast('Adjustment deleted.');
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    });

    container.querySelectorAll('tr[data-daywise]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-payslip], [data-history]')) return;
        const empId = Number(row.getAttribute('data-daywise'));
        const item = items.find((i) => Number(i.employee_id) === empId);
        if (item) this.openDayWiseModal(run, item);
      });
    });

    container.querySelectorAll('[data-history]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const empId = Number(btn.getAttribute('data-history'));
        const item = items.find((i) => Number(i.employee_id) === empId);
        if (item) this.openDayWiseModal(run, item);
      });
    });

    container.querySelectorAll('[data-payslip]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.openPayslipModal(this.month, Number(btn.getAttribute('data-payslip')));
      });
    });
  },

  openDayWiseModal(run, item) {
    const emp = item.emp_snapshot || {};
    const cur = App.company.currencySymbol;
    const days = Array.isArray(item.daily_breakdown) ? item.daily_breakdown : [];
    const otMult = (run && run.rules_snapshot && run.rules_snapshot.overtime_multiplier)
      ? Number(run.rules_snapshot.overtime_multiplier)
      : 1.5;
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const getDayName = (dateStr) => {
      const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return '-';
      const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
      return dayLabels[dt.getDay()];
    };

    const rowStyle = (status) => {
      if (status === 'missing_punch') return ' style="background:#fff7ed;"';
      if (status === 'absent') return ' style="background:#fef2f2;"';
      if (status === 'holiday' || status === 'paid_leave') return ' style="background:#f0f9ff;"';
      if (status === 'weekly_off') return ' style="background:#f8fafc;color:#64748b;"';
      return '';
    };

    const dayRows = days.map((d) => {
      const dayName = getDayName(d.date);
      const isOff = d.status === 'weekly_off';
      const inTime = d.first_in ? UI.fmtTimeShort(d.first_in) : '-';
      const outTime = d.last_out ? UI.fmtTimeShort(d.last_out) : '-';
      return `
        <tr>
          <td class="text-nowrap fw-semibold"${rowStyle(d.status)}>${UI.esc(d.date)}</td>
          <td class="text-nowrap ${dayName === 'Sun' ? 'fw-bold text-primary' : ''}"${rowStyle(d.status)}>${UI.esc(dayName)}</td>
          <td class="text-nowrap"${rowStyle(d.status)}>${UI.statusBadge(d.status)}</td>
          <td class="text-nowrap"${rowStyle(d.status)}>${UI.esc(inTime)}</td>
          <td class="text-nowrap"${rowStyle(d.status)}>${UI.esc(outTime)}</td>
          <td class="num text-nowrap"${rowStyle(d.status)}>${Number(d.worked_hours || 0) > 0 ? UI.fmtHoursDec(d.worked_hours) : '-'}</td>
          <td class="num text-nowrap ${Number(d.overtime_hours || 0) > 0 ? 'text-primary fw-bold' : ''}"${rowStyle(d.status)}>${Number(d.overtime_hours || 0) > 0 ? UI.fmtHoursDec(d.overtime_hours) : '-'}</td>
          <td class="num text-nowrap fw-semibold"${rowStyle(d.status)}>${Number(d.credit_hours || 0) > 0 ? UI.fmtHoursDec(d.credit_hours) : '-'}</td>
          <td class="num text-nowrap ${Number(d.late_minutes || 0) > 0 ? 'text-warning fw-bold' : ''}"${rowStyle(d.status)}>${Number(d.late_minutes || 0) > 0 ? `${d.late_minutes}m` : '-'}</td>
          <td class="small"${rowStyle(d.status)}>${isOff && !d.notes ? 'Weekly Off' : UI.esc(d.notes || '')}</td>
        </tr>
      `;
    }).join('');

    const totalStatDed = Number(item.pf_employee || 0) + Number(item.esi_employee || 0) + Number(item.pt_amount || 0);
    const totalOtherDed = Number(item.advances_total || 0) + Number(item.deductions_total || 0);
    const totalExtra = Number(item.shift_allowance_pay || 0) + Number(item.attendance_bonus || 0) + Number(item.additions_total || 0);
    const rateFormula = emp.salary_type === 'hourly'
      ? `Direct Hourly Rate: ${UI.fmtMoney(emp.salary_rate, cur)}/hr`
      : `${UI.fmtMoney(emp.salary_rate, cur)} ÷ (${item.working_days_in_month} working days × ${item.standard_daily_hours}h/day) = ${UI.fmtMoney(item.hourly_rate, cur)}/hr`;

    const bodyHtml = `
      <div class="p-3 rounded border mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2" style="background:#f8fafc;">
        <div>
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <h5 class="mb-0 fw-bold" style="color:#0f285c;">${UI.esc(emp.full_name)}</h5>
            <span class="badge bg-primary">${UI.esc(emp.emp_code)}</span>
            <span class="status-badge ${run.status === 'locked' ? 'st-present' : 'st-late'}">${run.status === 'locked' ? 'Locked' : 'Draft'}</span>
          </div>
          <div class="text-muted mt-1" style="font-size:0.9rem;">
            ${UI.esc(emp.designation || '-')} &bull; ${UI.esc(emp.department || '-')} &bull;
            Shift: <strong>${UI.esc(emp.shift_name || '-')}</strong> &bull;
            Month: <strong>${UI.esc(run.payroll_month)}</strong>
          </div>
        </div>
        <div class="text-end">
          <div class="fw-bold fs-5 text-success">Net Salary: ${UI.fmtMoney(item.net_pay, cur)}</div>
          <div class="small text-muted">Rate: ${UI.fmtMoney(item.hourly_rate, cur)}/hr &bull; Payable: <strong>${UI.fmtHoursDec(item.payable_hours)}</strong></div>
        </div>
      </div>

      <div class="row g-3 mb-3">
        <div class="col-md-7">
          <div class="p-2 px-3 rounded border h-100 small" style="background:#eff6ff;border-color:#bfdbfe !important;">
            <div class="fw-bold mb-1" style="color:#0f285c;"><i class="bi bi-calculator me-1"></i> Step-by-Step Earnings</div>
            <div class="text-muted mb-2">${UI.esc(rateFormula)}</div>
            <div class="d-flex justify-content-between py-1 border-bottom border-primary-subtle">
              <span>Regular Hours (${UI.fmtHoursDec(item.regular_hours)} &times; ${UI.fmtMoney(item.hourly_rate, cur)})</span>
              <strong>${UI.fmtMoney(item.regular_pay, cur)}</strong>
            </div>
            <div class="d-flex justify-content-between py-1 border-bottom border-primary-subtle">
              <span>Overtime (${UI.fmtHoursDec(item.overtime_hours)} &times; ${UI.fmtMoney(item.hourly_rate, cur)} &times; ${otMult})</span>
              <strong>${UI.fmtMoney(item.overtime_pay, cur)}</strong>
            </div>
            <div class="d-flex justify-content-between py-1 border-bottom border-primary-subtle">
              <span>Paid Holidays &amp; Paid Leave (${UI.fmtHoursDec(item.paid_leave_holiday_hours)})</span>
              <strong>${UI.fmtMoney(item.paid_leave_holiday_pay, cur)}</strong>
            </div>
            ${totalExtra > 0 ? `
              <div class="d-flex justify-content-between py-1 border-bottom border-primary-subtle text-success">
                <span>Allowances, Bonus &amp; Additions</span>
                <strong>+${UI.fmtMoney(totalExtra, cur)}</strong>
              </div>
            ` : ''}
            <div class="d-flex justify-content-between pt-2 fw-bold" style="color:#0f285c;">
              <span>Gross Salary</span>
              <span>${UI.fmtMoney(item.gross_pay, cur)}</span>
            </div>
          </div>
        </div>
        <div class="col-md-5">
          <div class="p-2 px-3 rounded border h-100 small" style="background:#fef2f2;border-color:#fecaca !important;">
            <div class="fw-bold mb-2 text-danger"><i class="bi bi-dash-circle me-1"></i> Deductions &amp; Net Pay</div>
            ${Number(item.pf_employee || 0) > 0 ? `<div class="d-flex justify-content-between py-1 border-bottom border-danger-subtle"><span>PF (Employee)</span><strong>-${UI.fmtMoney(item.pf_employee, cur)}</strong></div>` : ''}
            ${Number(item.esi_employee || 0) > 0 ? `<div class="d-flex justify-content-between py-1 border-bottom border-danger-subtle"><span>ESI (Employee)</span><strong>-${UI.fmtMoney(item.esi_employee, cur)}</strong></div>` : ''}
            ${Number(item.pt_amount || 0) > 0 ? `<div class="d-flex justify-content-between py-1 border-bottom border-danger-subtle"><span>Professional Tax (PT)</span><strong>-${UI.fmtMoney(item.pt_amount, cur)}</strong></div>` : ''}
            ${totalOtherDed > 0 ? `<div class="d-flex justify-content-between py-1 border-bottom border-danger-subtle"><span>Advances &amp; Other Deductions</span><strong>-${UI.fmtMoney(totalOtherDed, cur)}</strong></div>` : ''}
            ${(totalStatDed + totalOtherDed) === 0 ? '<div class="text-muted py-1">No deductions this month.</div>' : ''}
            <div class="d-flex justify-content-between py-1 mt-1 border-top border-danger-subtle fw-semibold text-danger">
              <span>Total Deductions</span>
              <span>-${UI.fmtMoney(totalStatDed + totalOtherDed, cur)}</span>
            </div>
            <div class="d-flex justify-content-between pt-2 mt-1 border-top fw-bold text-success fs-6">
              <span>Net Salary</span>
              <span>${UI.fmtMoney(item.net_pay, cur)}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="row g-2 mb-3 text-center">
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Present</div><div class="fw-bold fs-5 text-success">${item.present_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Absent</div><div class="fw-bold fs-5 text-danger">${item.absent_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Late</div><div class="fw-bold fs-5 text-warning">${item.late_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Holidays</div><div class="fw-bold fs-5 text-info">${item.paid_holiday_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Paid Leave</div><div class="fw-bold fs-5 text-primary">${item.paid_leave_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Unpaid</div><div class="fw-bold fs-5 text-secondary">${item.unpaid_leave_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Week Off</div><div class="fw-bold fs-5 text-muted">${item.weekly_off_days}</div></div></div>
        <div class="col"><div class="p-2 rounded border bg-white"><div class="small text-muted">Missing</div><div class="fw-bold fs-5 text-danger">${item.missing_punch_days}</div></div></div>
      </div>

      <div class="table-responsive border rounded" style="max-height:42vh;overflow-y:auto;">
        <table class="table table-modern">
          <thead style="position:sticky;top:0;z-index:2;">
            <tr>
              <th>Date</th><th>Day</th><th>Status</th><th>First IN</th><th>Last OUT</th>
              <th class="num">Worked</th><th class="num">OT</th><th class="num">Payable</th><th class="num">Late</th><th>Notes</th>
            </tr>
          </thead>
          <tbody>${dayRows || '<tr><td colspan="10" class="text-center text-muted py-4">No daily breakdown records found.</td></tr>'}</tbody>
        </table>
      </div>
    `;

    const modalEl = UI.showModal({
      title: `Monthly Attendance & Salary Breakdown — ${emp.emp_code} (${run.payroll_month})`,
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-primary px-4" id="dw-open-payslip"><i class="bi bi-receipt me-1"></i> View Payslip</button>
        <button type="button" class="btn btn-secondary px-4" data-bs-dismiss="modal">Close</button>
      `,
      size: 'modal-xl'
    });

    const psBtn = modalEl.querySelector('#dw-open-payslip');
    if (psBtn) {
      psBtn.addEventListener('click', () => this.openPayslipModal(run.payroll_month, item.employee_id));
    }
  },

  async openPayslipModal(month, employeeId) {
    const p = await API.call('getPayslip', month, employeeId);
    const { company, run, item, adjustments } = p;
    const emp = item.emp_snapshot || {};
    const cur = company.currencySymbol;
    const adjAdd = adjustments.filter((a) => a.adj_type === 'addition');
    const adjDed = adjustments.filter((a) => a.adj_type !== 'addition');

    const bodyHtml = `
      <div class="payslip-preview">
        <div class="d-flex justify-content-between border-bottom pb-2 mb-3">
          <div>
            <h5 class="fw-bold mb-0" style="color:#0f285c;">${UI.esc(company.name)}</h5>
            <div class="small text-muted">${UI.esc(company.website)} &bull; ${UI.esc(company.email)}</div>
          </div>
          <div class="text-end">
            <div class="fw-bold">PAYSLIP — ${UI.esc(run.payroll_month)}</div>
            <span class="status-badge ${run.status === 'locked' ? 'st-present' : 'st-late'}">${UI.esc(run.status)}</span>
          </div>
        </div>
        ${item.held_for_review ? `<div class="alert alert-danger py-2 small"><strong>HELD FOR REVIEW:</strong> ${item.missing_punch_days} missing punch day(s). Verify attendance before paying.</div>` : ''}
        <div class="row g-2 small mb-3">
          <div class="col-6"><strong>Employee:</strong> ${UI.esc(emp.emp_code)} — ${UI.esc(emp.full_name)}</div>
          <div class="col-6"><strong>Dept / Role:</strong> ${UI.esc(emp.department)} / ${UI.esc(emp.designation)}</div>
          <div class="col-6"><strong>Pay Basis:</strong> ${UI.esc(emp.salary_type)} (${UI.fmtMoney(item.hourly_rate, cur)}/hr)</div>
          <div class="col-6"><strong>Working Days:</strong> ${item.working_days_in_month} (${item.standard_daily_hours}h/day)</div>
          <div class="col-6"><strong>Present / Absent / Late:</strong> ${item.present_days} / ${item.absent_days} / ${item.late_days}</div>
          <div class="col-6"><strong>Payable Hours:</strong> ${UI.fmtHoursDec(item.payable_hours)}</div>
        </div>
        <div class="row g-3">
          <div class="col-6">
            <table class="table table-sm table-bordered small mb-0">
              <thead class="table-dark"><tr><th>Earnings</th><th class="text-end">Amount</th></tr></thead>
              <tbody>
                <tr><td>Basic Salary</td><td class="text-end">${UI.fmtMoney(item.basic_pay != null ? item.basic_pay : item.regular_pay, cur)}</td></tr>
                <tr><td>HRA / Allowances</td><td class="text-end">${UI.fmtMoney(item.hra_allowance_pay || 0, cur)}</td></tr>
                ${Number(item.overtime_pay || 0) > 0 ? `<tr><td>Overtime (${UI.fmtHoursDec(item.overtime_hours)})</td><td class="text-end">${UI.fmtMoney(item.overtime_pay, cur)}</td></tr>` : ''}
                ${Number(item.shift_allowance_pay || 0) > 0 ? `<tr><td>Shift Allowance (${item.shift_allowance_days}d)</td><td class="text-end">${UI.fmtMoney(item.shift_allowance_pay, cur)}</td></tr>` : ''}
                ${Number(item.attendance_bonus || 0) > 0 ? `<tr><td>Attendance Bonus</td><td class="text-end">${UI.fmtMoney(item.attendance_bonus, cur)}</td></tr>` : ''}
                ${adjAdd.map((a) => `<tr><td>${UI.esc(a.title)}</td><td class="text-end">${UI.fmtMoney(a.amount, cur)}</td></tr>`).join('')}
                <tr class="fw-bold table-light"><td>Gross Earnings</td><td class="text-end">${UI.fmtMoney(item.gross_pay, cur)}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="col-6">
            <table class="table table-sm table-bordered small mb-0">
              <thead class="table-dark"><tr><th>Deductions</th><th class="text-end">Amount</th></tr></thead>
              <tbody>
                ${Number(item.pf_employee || 0) > 0 ? `<tr><td>PF (Employee)</td><td class="text-end">${UI.fmtMoney(item.pf_employee, cur)}</td></tr>` : ''}
                ${Number(item.esi_employee || 0) > 0 ? `<tr><td>ESI (Employee)</td><td class="text-end">${UI.fmtMoney(item.esi_employee, cur)}</td></tr>` : ''}
                ${Number(item.pt_amount || 0) > 0 ? `<tr><td>Professional Tax (PT)</td><td class="text-end">${UI.fmtMoney(item.pt_amount, cur)}</td></tr>` : ''}
                ${adjDed.map((a) => `<tr><td>${UI.esc(a.title)} (${UI.esc(a.adj_type)})</td><td class="text-end">${UI.fmtMoney(a.amount, cur)}</td></tr>`).join('')}
                ${(Number(item.pf_employee || 0) + Number(item.esi_employee || 0) + Number(item.pt_amount || 0) + adjDed.length) === 0 ? '<tr><td>None</td><td class="text-end">0.00</td></tr>' : ''}
                <tr class="fw-bold table-light"><td>Total Deductions</td><td class="text-end">${UI.fmtMoney(Number(item.advances_total || 0) + Number(item.deductions_total || 0) + Number(item.pf_employee || 0) + Number(item.esi_employee || 0) + Number(item.pt_amount || 0), cur)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="mt-3 p-2 px-3 rounded d-flex justify-content-between align-items-center" style="background:#eff6ff;border:1.5px solid #0f285c;">
          <strong style="color:#0f285c;">NET SALARY PAYABLE</strong>
          <strong class="fs-5" style="color:#0f285c;">${UI.fmtMoney(item.net_pay, cur)}</strong>
        </div>
      </div>
    `;

    const footerHtml = `
      <button class="btn btn-sm btn-outline-danger" id="ps-pdf"><i class="bi bi-file-earmark-pdf me-1"></i> Export PDF (A4)</button>
      <button class="btn btn-sm btn-outline-primary" id="ps-print"><i class="bi bi-printer me-1"></i> Print A4</button>
      <button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Close</button>
    `;

    UI.showModal({ title: `Payslip — ${emp.emp_code}`, bodyHtml, footerHtml, size: 'modal-lg' });

    document.getElementById('ps-pdf').addEventListener('click', async () => {
      try {
        const res = await API.call('exportPayslipPdf', month, employeeId);
        if (!res.canceled) UI.toast(`Payslip PDF saved: ${res.path}`);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });
    document.getElementById('ps-print').addEventListener('click', async () => {
      try {
        await API.call('printPayslip', month, employeeId);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });
  }
});
