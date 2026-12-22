'use strict';

App.registerView('reports', {
  title: 'Reports & Exports',
  reportType: 'daily',
  date: UI.today(),
  month: UI.currentMonth(),
  employeeId: '',
  lastReport: null,

  async render(container) {
    const employees = await API.call('listEmployees', { includeInactive: true });
    if (!this.employeeId && employees[0]) this.employeeId = String(employees[0].id);

    container.innerHTML = `
      <div class="card-panel p-3 mb-3">
        <div class="row g-2 align-items-end">
          <div class="col-md-3">
            <label class="form-label small fw-semibold mb-1">Report Type</label>
            <select class="form-select form-select-sm" id="rep-type">
              <option value="daily" ${this.reportType === 'daily' ? 'selected' : ''}>Daily Attendance Report</option>
              <option value="monthly" ${this.reportType === 'monthly' ? 'selected' : ''}>Monthly Attendance Summary</option>
              <option value="late" ${this.reportType === 'late' ? 'selected' : ''}>Late Arrival Report</option>
              <option value="overtime" ${this.reportType === 'overtime' ? 'selected' : ''}>Overtime Report</option>
              <option value="salary_register" ${this.reportType === 'salary_register' ? 'selected' : ''}>Salary Register</option>
              <option value="bank_transfer" ${this.reportType === 'bank_transfer' ? 'selected' : ''}>Bank Transfer / NEFT Sheet</option>
              <option value="statutory" ${this.reportType === 'statutory' ? 'selected' : ''}>Statutory Summary (PF / ESI / PT)</option>
              <option value="payslip" ${this.reportType === 'payslip' ? 'selected' : ''}>Individual Payslip</option>
            </select>
          </div>
          <div class="col-md-2 ${this.reportType === 'daily' ? '' : 'd-none'}" id="rep-date-wrap">
            <label class="form-label small fw-semibold mb-1">Date</label>
            <input type="date" class="form-control form-control-sm" id="rep-date" value="${UI.esc(this.date)}" />
          </div>
          <div class="col-md-2 ${this.reportType !== 'daily' ? '' : 'd-none'}" id="rep-month-wrap">
            <label class="form-label small fw-semibold mb-1">Month</label>
            <input type="month" class="form-control form-control-sm" id="rep-month" value="${UI.esc(this.month)}" />
          </div>
          <div class="col-md-3 ${this.reportType === 'payslip' ? '' : 'd-none'}" id="rep-emp-wrap">
            <label class="form-label small fw-semibold mb-1">Employee</label>
            <select class="form-select form-select-sm" id="rep-emp">
              ${employees.map((e) => `<option value="${e.id}" ${String(e.id) === this.employeeId ? 'selected' : ''}>${UI.esc(e.emp_code)} — ${UI.esc(e.full_name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md d-flex gap-2 justify-content-md-end flex-wrap">
            <button class="btn btn-sm btn-primary" id="btn-rep-run"><i class="bi bi-search me-1"></i> Generate</button>
            <button class="btn btn-sm btn-success ${this.reportType === 'payslip' ? 'd-none' : ''}" id="btn-rep-excel"><i class="bi bi-file-earmark-excel me-1"></i> Excel</button>
            <button class="btn btn-sm btn-danger" id="btn-rep-pdf"><i class="bi bi-file-earmark-pdf me-1"></i> PDF (A4)</button>
            <button class="btn btn-sm btn-outline-dark" id="btn-rep-print"><i class="bi bi-printer me-1"></i> Print A4</button>
          </div>
        </div>
      </div>

      <div class="card-panel" id="rep-output">
        <div class="p-5 text-center text-muted small">Click <strong>Generate</strong> to preview the report.</div>
      </div>
    `;

    const params = () => (this.reportType === 'daily' ? { date: this.date } : { month: this.month });

    container.querySelector('#rep-type').addEventListener('change', (e) => {
      this.reportType = e.target.value;
      this.render(container);
    });
    container.querySelector('#rep-date').addEventListener('change', (e) => { this.date = e.target.value; });
    container.querySelector('#rep-month').addEventListener('change', (e) => { this.month = e.target.value; });
    container.querySelector('#rep-emp').addEventListener('change', (e) => { this.employeeId = e.target.value; });

    const runPreview = async () => {
      const out = container.querySelector('#rep-output');
      out.innerHTML = '<div class="p-4 text-center text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Building report...</div>';
      try {
        if (this.reportType === 'payslip') {
          const p = await API.call('getPayslip', this.month, Number(this.employeeId));
          const { company, run, item, adjustments } = p;
          const emp = item.emp_snapshot || {};
          const cur = company.currencySymbol;
          out.innerHTML = `
            <div class="p-4">
              <div class="payslip-preview">
                <div class="d-flex justify-content-between border-bottom pb-2 mb-3">
                  <div>
                    <h4 class="fw-bold mb-0" style="color:#0f285c;">${UI.esc(company.name)}</h4>
                    <div class="small text-muted">${UI.esc(company.address)} &bull; ${UI.esc(company.website)} &bull; ${UI.esc(company.email)}</div>
                  </div>
                  <div class="text-end">
                    <div class="fw-bold fs-6">PAYSLIP — ${UI.esc(run.payroll_month)}</div>
                    <span class="status-badge ${run.status === 'locked' ? 'st-present' : 'st-late'}">${UI.esc(run.status)}</span>
                  </div>
                </div>
                <div class="row g-2 small mb-3">
                  <div class="col-md-4"><strong>Employee ID:</strong> ${UI.esc(emp.emp_code)}</div>
                  <div class="col-md-4"><strong>Name:</strong> ${UI.esc(emp.full_name)}</div>
                  <div class="col-md-4"><strong>Department:</strong> ${UI.esc(emp.department)}</div>
                  <div class="col-md-4"><strong>Pay Type:</strong> ${UI.esc(emp.salary_type)}</div>
                  <div class="col-md-4"><strong>Hourly Rate:</strong> ${UI.fmtMoney(item.hourly_rate, cur)}/hr</div>
                  <div class="col-md-4"><strong>Payable Hours:</strong> ${item.payable_hours} h</div>
                </div>
                <div class="table-responsive">
                  <table class="table table-sm table-bordered small mb-3">
                    <thead class="table-dark"><tr><th>Component</th><th class="text-end">Amount</th></tr></thead>
                    <tbody>
                      <tr><td>Regular Pay (${item.regular_hours}h)</td><td class="text-end">${UI.fmtMoney(item.regular_pay, cur)}</td></tr>
                      <tr><td>Overtime Pay (${item.overtime_hours}h)</td><td class="text-end">${UI.fmtMoney(item.overtime_pay, cur)}</td></tr>
                      <tr><td>Paid Holiday / Leave (${item.paid_leave_holiday_hours}h)</td><td class="text-end">${UI.fmtMoney(item.paid_leave_holiday_pay, cur)}</td></tr>
                      ${adjustments.map((a) => `<tr><td>${UI.esc(a.title)} (${UI.esc(a.adj_type)})</td><td class="text-end">${a.adj_type === 'addition' ? '+' : '-'}${UI.fmtMoney(a.amount, cur)}</td></tr>`).join('')}
                      <tr class="fw-bold table-primary"><td>Net Salary Payable</td><td class="text-end">${UI.fmtMoney(item.net_pay, cur)}</td></tr>
                    </tbody>
                  </table>
                </div>
                ${item.held_for_review ? `<div class="alert alert-danger py-2 small mb-0"><strong>HELD FOR REVIEW:</strong> ${item.missing_punch_days} day(s) have a missing punch.</div>` : ''}
              </div>
            </div>
          `;
          return;
        }

        const report = await API.call('getReport', this.reportType, params());
        this.lastReport = report;
        const thead = report.columns.map((c) => `<th>${UI.esc(c.label)}</th>`).join('');
        const tbody = report.rows.map((r) => `<tr>${report.columns.map((c) => `<td>${UI.esc(r[c.key] == null ? '' : r[c.key])}</td>`).join('')}</tr>`).join('');
        const totals = report.totals
          ? `<div class="p-3 border-top bg-light text-end small">
              Gross: <strong>${UI.fmtMoney(report.totals.gross, report.company.currencySymbol)}</strong> &nbsp;|&nbsp;
              Advances/Deductions: <strong>${UI.fmtMoney(report.totals.deductions, report.company.currencySymbol)}</strong> &nbsp;|&nbsp;
              Net Pay: <strong class="text-success fs-6">${UI.fmtMoney(report.totals.net, report.company.currencySymbol)}</strong>
            </div>`
          : '';

        out.innerHTML = `
          <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
            <div>
              <h6 class="mb-0 fw-bold">${UI.esc(report.title)}</h6>
              <div class="small text-muted">${UI.esc(report.company.name)} &bull; ${report.rows.length} record(s)</div>
            </div>
          </div>
          <div class="table-responsive">
            <table class="table table-modern table-hover">
              <thead><tr>${thead}</tr></thead>
              <tbody>${tbody || `<tr><td colspan="${report.columns.length}" class="text-center text-muted py-4">No records found.</td></tr>`}</tbody>
            </table>
          </div>
          ${totals}
        `;
      } catch (err) {
        out.innerHTML = `<div class="p-4"><div class="alert alert-warning mb-0 small">${UI.esc(err.message)}</div></div>`;
      }
    };

    container.querySelector('#btn-rep-run').addEventListener('click', runPreview);

    container.querySelector('#btn-rep-excel').addEventListener('click', async () => {
      try {
        const res = await API.call('exportReportExcel', this.reportType, params());
        if (!res.canceled) UI.toast(`Exported Excel: ${res.path}`);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });

    container.querySelector('#btn-rep-pdf').addEventListener('click', async () => {
      try {
        const res = this.reportType === 'payslip'
          ? await API.call('exportPayslipPdf', this.month, Number(this.employeeId))
          : await API.call('exportReportPdf', this.reportType, params());
        if (!res.canceled) UI.toast(`Exported PDF: ${res.path}`);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });

    container.querySelector('#btn-rep-print').addEventListener('click', async () => {
      try {
        if (this.reportType === 'payslip') {
          await API.call('printPayslip', this.month, Number(this.employeeId));
        } else {
          await API.call('printReport', this.reportType, params());
        }
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });

    if (this.reportType !== 'payslip') {
      runPreview();
    }
  }
});
