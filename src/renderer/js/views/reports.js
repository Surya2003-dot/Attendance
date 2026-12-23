'use strict';

App.registerView('reports', {
  title: 'Reports & Exports',
  reportType: 'daily',
  date: UI.today(),
  month: UI.currentMonth(),
  boardingPlace: 'all',
  employeeId: '',
  lastReport: null,

  buildCompactTable(report) {
    const cur = (report.company && report.company.currencySymbol) || App.company.currencySymbol;
    const rows = Array.isArray(report.rows) ? report.rows : [];
    const money = (v) => UI.fmtMoney(Number(v || 0), cur);
    const hrs = (v) => UI.fmtHoursDec(Number(v || 0));
    const badgeFromStatus = (label) => {
      const key = String(label || '').toLowerCase().replace(/\s+/g, '_');
      if (['present', 'absent', 'late', 'missing_punch', 'holiday', 'paid_leave', 'unpaid_leave', 'weekly_off', 'future'].includes(key)) {
        return UI.statusBadge(key);
      }
      if (key === 'ready' || key === 'locked') return `<span class="status-badge st-present">${UI.esc(label)}</span>`;
      if (key === 'held' || key === 'no_bank_a/c') return `<span class="status-badge st-missing_punch">${UI.esc(label)}</span>`;
      return `<span class="status-badge st-holiday">${UI.esc(label || '-')}</span>`;
    };
    const empCell = (r, extra = '') => `
      <td>
        <div class="d-flex align-items-center gap-1 flex-wrap">
          <strong style="color:#0f285c;">${UI.esc(r.full_name)}</strong>
          <span class="badge bg-light text-dark border" style="font-size:0.68rem;">${UI.esc(r.emp_code)}</span>
        </div>
        ${extra ? `<div class="payroll-sub mt-1">${extra}</div>` : ''}
      </td>
    `;

    switch (report.type) {
      case 'daily':
        return {
          cols: [
            { label: 'Employee &amp; Shift', width: '28%' },
            { label: 'In / Out Times', width: '20%' },
            { label: 'Working Hours', width: '17%' },
            { label: 'Status', width: '15%' },
            { label: 'Notes', width: '20%' }
          ],
          body: rows.map((r) => `
            <tr class="${String(r.status_label).includes('MISSING') ? 'table-warning' : ''}">
              ${empCell(r, `${UI.esc(r.department || '-')} &bull; ${UI.esc(r.shift_name || '-')}`)}
              <td>
                <div class="payroll-sub"><strong>IN:</strong> ${UI.esc(r.first_in_fmt || '-')}</div>
                <div class="payroll-sub"><strong>OUT:</strong> ${UI.esc(r.last_out_fmt || '-')}</div>
              </td>
              <td>
                <div class="fw-bold text-dark">${UI.esc(r.worked_hours || '0m')}</div>
                ${(r.ot_hours && r.ot_hours !== '-') ? `<div class="payroll-sub text-primary">OT: ${UI.esc(r.ot_hours)}</div>` : ''}
                ${(r.late_minutes && r.late_minutes !== '-') ? `<div class="payroll-sub text-warning fw-semibold">Late: ${UI.esc(r.late_minutes)}</div>` : ''}
              </td>
              <td>${badgeFromStatus(r.status_label)}</td>
              <td class="payroll-sub">${UI.esc(r.notes || '-')}</td>
            </tr>
          `).join('')
        };

      case 'monthly':
        return {
          cols: [
            { label: 'Employee &amp; Dept', width: '27%' },
            { label: 'Present / Absent', width: '21%' },
            { label: 'Holidays &amp; Leave', width: '21%' },
            { label: 'Working Hours', width: '17%' },
            { label: 'Missing', width: '14%' }
          ],
          body: rows.map((r) => `
            <tr class="${Number(r.missing_punches || 0) > 0 ? 'table-warning' : ''}">
              ${empCell(r, UI.esc(r.department || '-'))}
              <td>
                <div class="fw-semibold" style="font-size:0.84rem;">
                  <span class="text-success">${r.present_days} Present</span> &bull;
                  <span class="${Number(r.absent_days) > 0 ? 'text-danger' : 'text-muted'}">${r.absent_days} Absent</span>
                </div>
                ${Number(r.late_days || 0) > 0 ? `<div class="payroll-sub text-warning">${r.late_days} Late day(s)</div>` : ''}
              </td>
              <td>
                <div class="payroll-sub">${r.holidays || 0} Holiday &bull; ${r.paid_leaves || 0} Paid Leave</div>
                ${Number(r.unpaid_leaves || 0) > 0 ? `<div class="payroll-sub text-danger">${r.unpaid_leaves} Unpaid Leave</div>` : ''}
              </td>
              <td>
                <div class="fw-bold text-dark">${UI.esc(r.worked_hours || '0m')}</div>
                ${(r.ot_hours && r.ot_hours !== '-') ? `<div class="payroll-sub text-primary">OT: ${UI.esc(r.ot_hours)}</div>` : '<div class="payroll-sub text-muted">OT: 0m</div>'}
              </td>
              <td>
                ${Number(r.missing_punches || 0) > 0
                  ? `<span class="badge bg-warning text-dark">${r.missing_punches} Missing</span>`
                  : '<span class="status-badge st-present">OK</span>'}
              </td>
            </tr>
          `).join('')
        };

      case 'late':
        return {
          cols: [
            { label: 'Date', width: '15%' },
            { label: 'Employee &amp; Dept', width: '30%' },
            { label: 'Shift / Actual IN', width: '25%' },
            { label: 'Late By', width: '15%', align: 'num' },
            { label: 'Worked', width: '15%', align: 'num' }
          ],
          body: rows.map((r) => `
            <tr>
              <td class="fw-semibold">${UI.esc(r.work_date)}</td>
              ${empCell(r, UI.esc(r.department || '-'))}
              <td>
                <div class="payroll-sub"><strong>Shift:</strong> ${UI.esc(r.shift_start || '-')}</div>
                <div class="payroll-sub"><strong>Actual IN:</strong> ${UI.esc(r.first_in_fmt || '-')}</div>
              </td>
              <td class="num fw-bold text-warning">${UI.esc(r.late_minutes)}</td>
              <td class="num fw-semibold">${UI.esc(r.worked_hours)}</td>
            </tr>
          `).join('')
        };

      case 'overtime':
        return {
          cols: [
            { label: 'Date', width: '14%' },
            { label: 'Employee &amp; Dept', width: '29%' },
            { label: 'In / Out Times', width: '21%' },
            { label: 'Worked / Regular', width: '20%', align: 'num' },
            { label: 'Overtime', width: '16%', align: 'num' }
          ],
          body: rows.map((r) => `
            <tr>
              <td class="fw-semibold">${UI.esc(r.work_date)}</td>
              ${empCell(r, UI.esc(r.department || '-'))}
              <td>
                <div class="payroll-sub"><strong>IN:</strong> ${UI.esc(r.first_in_fmt || '-')}</div>
                <div class="payroll-sub"><strong>OUT:</strong> ${UI.esc(r.last_out_fmt || '-')}</div>
              </td>
              <td class="num">
                <div class="fw-semibold">${UI.esc(r.worked_hours)}</div>
                <div class="payroll-sub">Regular: ${UI.esc(r.regular_hours)}</div>
              </td>
              <td class="num fw-bold text-primary">${UI.esc(r.ot_hours)}</td>
            </tr>
          `).join('')
        };

      case 'salary_register':
        return {
          cols: [
            { label: 'Employee &amp; Hours', width: '25%' },
            { label: 'Gross Salary', width: '21%', align: 'num' },
            { label: 'PF / ESI / PT', width: '17%', align: 'num' },
            { label: 'Adv / Ded', width: '12%', align: 'num' },
            { label: 'Net Salary', width: '15%', align: 'num' },
            { label: 'Status', width: '10%' }
          ],
          body: rows.map((r) => {
            const stat = Number(r.pf_employee || 0) + Number(r.esi_employee || 0) + Number(r.pt_amount || 0);
            const extra = Number(r.shift_allowance_pay || 0) + Number(r.attendance_bonus || 0);
            return `
              <tr class="${r.review_flag === 'HELD' ? 'table-warning' : ''}">
                ${empCell(r, `${UI.esc(r.salary_type)} &bull; Payable: <strong>${hrs(r.payable_hours)}</strong>`)}
                <td class="num">
                  <div class="fw-bold">${money(r.gross_pay)}</div>
                  <div class="payroll-sub">Reg/Hol: ${money(Number(r.regular_pay || 0) + Number(r.holiday_leave_pay || 0))}</div>
                  ${Number(r.overtime_pay || 0) > 0 ? `<div class="payroll-sub text-primary">+ OT: ${money(r.overtime_pay)}</div>` : ''}
                  ${extra > 0 ? `<div class="payroll-sub text-success">+ Allw/Bonus: ${money(extra)}</div>` : ''}
                </td>
                <td class="num">
                  <div class="fw-semibold ${stat > 0 ? 'text-danger' : 'text-muted'}">${stat > 0 ? `-${money(stat)}` : money(0)}</div>
                  ${stat > 0 ? `<div class="payroll-sub">PF ${money(r.pf_employee)} &bull; ESI ${money(r.esi_employee)} &bull; PT ${money(r.pt_amount)}</div>` : ''}
                </td>
                <td class="num fw-semibold ${Number(r.adv_other_ded || 0) > 0 ? 'text-danger' : 'text-muted'}">
                  ${Number(r.adv_other_ded || 0) > 0 ? `-${money(r.adv_other_ded)}` : money(0)}
                </td>
                <td class="num fw-bold text-success">${money(r.net_pay)}</td>
                <td>${badgeFromStatus(r.review_flag)}</td>
              </tr>
            `;
          }).join('')
        };

      case 'bank_transfer':
        return {
          cols: [
            { label: 'Beneficiary', width: '27%' },
            { label: 'Bank &amp; IFSC', width: '23%' },
            { label: 'Account Number', width: '21%' },
            { label: `Net Amount (${cur})`, width: '16%', align: 'num' },
            { label: 'Status', width: '13%' }
          ],
          body: rows.map((r) => `
            <tr class="${r.status === 'HELD' ? 'table-warning' : ''}">
              ${empCell(r, UI.esc(r.department || '-'))}
              <td>
                <div class="fw-semibold">${UI.esc(r.bank_name || '-')}</div>
                <div class="payroll-sub">IFSC: ${UI.esc(r.ifsc_code || '-')}</div>
              </td>
              <td class="fw-semibold ${r.account_number === 'MISSING' ? 'text-danger' : ''}">${UI.esc(r.account_number)}</td>
              <td class="num fw-bold text-success">${money(r.net_pay)}</td>
              <td>${badgeFromStatus(r.status)}</td>
            </tr>
          `).join('')
        };

      case 'statutory':
        return {
          cols: [
            { label: 'Employee &amp; IDs', width: '27%' },
            { label: 'Wages', width: '16%', align: 'num' },
            { label: 'PF (Emp + Emplr)', width: '16%', align: 'num' },
            { label: 'ESI (Emp + Emplr)', width: '16%', align: 'num' },
            { label: 'PT', width: '10%', align: 'num' },
            { label: 'Total', width: '15%', align: 'num' }
          ],
          body: rows.map((r) => {
            const pfSum = Number(r.pf_employee || 0) + Number(r.pf_employer || 0);
            const esiSum = Number(r.esi_employee || 0) + Number(r.esi_employer || 0);
            const total = pfSum + esiSum + Number(r.pt_amount || 0);
            return `
              <tr>
                ${empCell(r, `UAN: ${UI.esc(r.uan_number || '-')} &bull; ESIC: ${UI.esc(r.esic_number || '-')}`)}
                <td class="num">
                  <div class="fw-semibold">${money(r.gross_pay)}</div>
                  <div class="payroll-sub">Basic: ${money(r.basic_pay)}</div>
                </td>
                <td class="num">
                  <div class="fw-semibold">${money(pfSum)}</div>
                  <div class="payroll-sub">${money(r.pf_employee)} + ${money(r.pf_employer)}</div>
                </td>
                <td class="num">
                  <div class="fw-semibold">${money(esiSum)}</div>
                  <div class="payroll-sub">${money(r.esi_employee)} + ${money(r.esi_employer)}</div>
                </td>
                <td class="num fw-semibold">${money(r.pt_amount)}</td>
                <td class="num fw-bold text-primary">${money(total)}</td>
              </tr>
            `;
          }).join('')
        };

      default:
        return {
          cols: report.columns.map((c) => ({ label: UI.esc(c.label) })),
          body: rows.map((r) => `<tr>${report.columns.map((c) => `<td>${UI.esc(r[c.key] == null ? '' : r[c.key])}</td>`).join('')}</tr>`).join('')
        };
    }
  },

  async render(container) {
    const [employees, boardingPlaces] = await Promise.all([
      API.call('listEmployees', { includeInactive: true, boardingPlace: this.boardingPlace }),
      API.call('getBoardingPlaces')
    ]);
    if (!this.employeeId || !employees.some((e) => String(e.id) === this.employeeId)) {
      this.employeeId = employees[0] ? String(employees[0].id) : '';
    }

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
          <div class="col-md-2">
            <label class="form-label small fw-semibold mb-1">Boarding Point</label>
            <select class="form-select form-select-sm" id="rep-bp">
              <option value="all">All Boarding Points</option>
              ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
              <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
            </select>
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

    const params = () => (this.reportType === 'daily'
      ? { date: this.date, boardingPlace: this.boardingPlace }
      : { month: this.month, boardingPlace: this.boardingPlace });

    container.querySelector('#rep-type').addEventListener('change', (e) => {
      this.reportType = e.target.value;
      this.render(container);
    });
    container.querySelector('#rep-bp').addEventListener('change', (e) => {
      this.boardingPlace = e.target.value;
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
                  <div class="col-md-4"><strong>Payable Hours:</strong> ${UI.fmtHoursDec(item.payable_hours)}</div>
                </div>
                <div class="table-responsive">
                  <table class="table table-sm table-bordered small mb-3">
                    <thead class="table-dark"><tr><th>Component</th><th class="text-end">Amount</th></tr></thead>
                    <tbody>
                      <tr><td>Regular Pay (${UI.fmtHoursDec(item.regular_hours)})</td><td class="text-end">${UI.fmtMoney(item.regular_pay, cur)}</td></tr>
                      <tr><td>Overtime Pay (${UI.fmtHoursDec(item.overtime_hours)})</td><td class="text-end">${UI.fmtMoney(item.overtime_pay, cur)}</td></tr>
                      <tr><td>Paid Holiday / Leave (${UI.fmtHoursDec(item.paid_leave_holiday_hours)})</td><td class="text-end">${UI.fmtMoney(item.paid_leave_holiday_pay, cur)}</td></tr>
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
        const compact = this.buildCompactTable(report);
        const thead = compact.cols.map((c) => `<th class="${c.align || ''}" ${c.width ? `style="width:${c.width};"` : ''}>${c.label}</th>`).join('');
        const totals = report.totals
          ? `<div class="p-3 border-top bg-light text-end small">
              Gross: <strong>${UI.fmtMoney(report.totals.gross, report.company.currencySymbol)}</strong> &nbsp;|&nbsp;
              Deductions: <strong>${UI.fmtMoney(report.totals.deductions, report.company.currencySymbol)}</strong> &nbsp;|&nbsp;
              Total / Net: <strong class="text-success fs-6">${UI.fmtMoney(report.totals.net, report.company.currencySymbol)}</strong>
            </div>`
          : '';

        out.innerHTML = `
          <div class="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <h6 class="mb-0 fw-bold">${UI.esc(report.title)}</h6>
              <div class="small text-muted">${UI.esc(report.company.name)} &bull; ${report.rows.length} record(s) &bull; Compact view (Excel/PDF export includes all full columns)</div>
            </div>
          </div>
          <div class="table-responsive" style="overflow-x:hidden;">
            <table class="table table-modern table-hover payroll-table">
              <thead><tr>${thead}</tr></thead>
              <tbody>${compact.body || `<tr><td colspan="${compact.cols.length}" class="text-center text-muted py-4">No records found.</td></tr>`}</tbody>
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
