'use strict';

App.registerView('holidays', {
  title: 'Holidays, Leave & Gate Pass',
  year: new Date().getFullYear(),
  month: UI.currentMonth(),
  boardingPlace: 'all',

  leaveBadge(type) {
    const map = {
      paid: ['st-paid_leave', 'Paid Leave'],
      sick: ['st-holiday', 'Sick Leave'],
      casual: ['st-paid_leave', 'Casual Leave'],
      comp_off: ['st-present', 'Comp-Off'],
      unpaid: ['st-unpaid_leave', 'Unpaid']
    };
    const [cls, lbl] = map[type] || ['st-paid_leave', type];
    return `<span class="status-badge ${cls}">${UI.esc(lbl)}</span>`;
  },

  async render(container) {
    const [holidays, leaves, gatePasses, employees, boardingPlaces] = await Promise.all([
      API.call('listHolidays', this.year),
      API.call('listLeaves', { month: this.month, boardingPlace: this.boardingPlace }),
      API.call('listGatePasses', { month: this.month, boardingPlace: this.boardingPlace }),
      API.call('listEmployees', { includeInactive: false }),
      API.call('getBoardingPlaces')
    ]);

    const holidayRows = holidays.map((h) => `
      <tr>
        <td class="fw-semibold">${UI.esc(h.holiday_date)}</td>
        <td>${UI.esc(h.name)}</td>
        <td>${h.is_paid ? '<span class="status-badge st-holiday">Paid</span>' : '<span class="status-badge st-unpaid_leave">Unpaid</span>'}</td>
        <td class="text-muted small">${UI.esc(h.description || '-')}</td>
        <td class="text-end">
          ${App.isAdmin() ? `<button class="btn btn-sm btn-outline-danger py-0 px-2" data-del-hol="${h.id}"><i class="bi bi-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');

    const leaveRows = leaves.map((l) => `
      <tr>
        <td><strong>${UI.esc(l.emp_code)}</strong> — ${UI.esc(l.full_name)}</td>
        <td>${UI.esc(l.start_date)} to ${UI.esc(l.end_date)}</td>
        <td>${this.leaveBadge(l.leave_type)}</td>
        <td class="small text-muted">${UI.esc(l.reason || '-')}</td>
        <td class="text-end">
          ${App.isAdmin() ? `<button class="btn btn-sm btn-outline-danger py-0 px-2" data-del-leave="${l.id}"><i class="bi bi-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');

    const gpRows = gatePasses.map((g) => `
      <tr>
        <td><strong>${UI.esc(g.pass_date)}</strong></td>
        <td><strong>${UI.esc(g.emp_code)}</strong> — ${UI.esc(g.full_name)}</td>
        <td><span class="badge bg-light text-dark border text-uppercase">${UI.esc(g.pass_type)}</span></td>
        <td>${UI.esc(UI.fmtTime12(g.out_time))}${g.in_time ? ` → ${UI.esc(UI.fmtTime12(g.in_time))}` : ' → Open'}</td>
        <td class="num">${g.minutes ? `${g.minutes}m` : '-'}</td>
        <td class="small text-muted">${UI.esc(g.reason)}</td>
        <td class="text-end">
          ${App.isAdmin() ? `<button class="btn btn-sm btn-outline-danger py-0 px-2" data-del-gp="${g.id}"><i class="bi bi-trash"></i></button>` : ''}
        </td>
      </tr>
    `).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <span class="small fw-semibold text-muted">Filter Leaves &amp; Gate Passes:</span>
          <select class="form-select form-select-sm" id="hol-bp" style="width:190px;">
            <option value="all">All Boarding Points</option>
            ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
            <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
          </select>
        </div>
      </div>

      <div class="row g-3 mb-3">
        <div class="col-lg-5">
          <div class="card-panel h-100">
            <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
              <div class="d-flex align-items-center gap-2">
                <h6 class="mb-0 fw-bold">Holidays</h6>
                <input type="number" class="form-control form-control-sm" id="hol-year" style="width:86px;" value="${this.year}" />
              </div>
              ${App.isAdmin() ? '<button class="btn btn-sm btn-primary" id="btn-add-hol"><i class="bi bi-plus-lg me-1"></i> Add</button>' : ''}
            </div>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>Date</th><th>Name</th><th>Type</th><th>Notes</th><th></th></tr></thead>
                <tbody>${holidayRows || '<tr><td colspan="5" class="text-center text-muted py-4">No holidays added for this year.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-lg-7">
          <div class="card-panel h-100">
            <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
              <div class="d-flex align-items-center gap-2">
                <h6 class="mb-0 fw-bold">Employee Leave</h6>
                <input type="month" class="form-control form-control-sm" id="leave-month" value="${UI.esc(this.month)}" />
              </div>
              ${App.isAdmin() ? '<button class="btn btn-sm btn-primary" id="btn-add-leave"><i class="bi bi-plus-lg me-1"></i> Add Leave</button>' : ''}
            </div>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>Employee</th><th>Dates</th><th>Type</th><th>Reason</th><th></th></tr></thead>
                <tbody>${leaveRows || '<tr><td colspan="5" class="text-center text-muted py-4">No leave entries in this month.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div class="card-panel">
        <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
          <div>
            <h6 class="mb-0 fw-bold"><i class="bi bi-door-open text-primary me-2"></i>Gate Passes / Short Leaves (${this.month})</h6>
            <div class="small text-muted">Track official outdoor duty, medical, or personal short-exit permissions from the plant floor.</div>
          </div>
          ${App.isAdmin() ? '<button class="btn btn-sm btn-outline-primary" id="btn-add-gp"><i class="bi bi-plus-lg me-1"></i> Issue Gate Pass</button>' : ''}
        </div>
        <div class="table-responsive">
          <table class="table table-modern">
            <thead><tr><th>Date</th><th>Employee</th><th>Category</th><th>Time</th><th class="num">Duration</th><th>Reason</th><th></th></tr></thead>
            <tbody>${gpRows || '<tr><td colspan="7" class="text-center text-muted py-3">No gate passes issued this month.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#hol-bp').addEventListener('change', (e) => {
      this.boardingPlace = e.target.value;
      this.render(container);
    });
    container.querySelector('#hol-year').addEventListener('change', (e) => {
      this.year = Number(e.target.value) || new Date().getFullYear();
      this.render(container);
    });
    container.querySelector('#leave-month').addEventListener('change', (e) => {
      this.month = e.target.value || UI.currentMonth();
      this.render(container);
    });

    const addHol = container.querySelector('#btn-add-hol');
    if (addHol) {
      addHol.addEventListener('click', () => {
        UI.showModal({
          title: 'Add Holiday',
          size: 'modal-md',
          bodyHtml: `
            <form id="hol-form" class="row g-3">
              <div class="col-12"><label class="form-label small fw-semibold">Date *</label><input type="date" class="form-control form-control-sm" name="holiday_date" required value="${UI.today()}" /></div>
              <div class="col-12"><label class="form-label small fw-semibold">Holiday Name *</label><input class="form-control form-control-sm" name="name" required placeholder="e.g. Republic Day" /></div>
              <div class="col-12"><label class="form-label small fw-semibold">Description</label><input class="form-control form-control-sm" name="description" /></div>
              <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="hol-paid" checked /><label class="form-check-label small" for="hol-paid">Paid holiday (counts as standard daily hours)</label></div></div>
            </form>
          `,
          footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-sm btn-primary" id="hol-save">Save</button>`
        });
        document.getElementById('hol-save').addEventListener('click', async () => {
          const form = document.getElementById('hol-form');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            await API.call('saveHoliday', {
              holiday_date: fd.get('holiday_date'),
              name: fd.get('name'),
              description: fd.get('description'),
              is_paid: form.querySelector('#hol-paid').checked
            });
            UI.hideModal();
            UI.toast('Holiday saved.');
            this.render(container);
          } catch (err) {
            UI.toast(err.message, 'danger');
          }
        });
      });
    }

    const addLeave = container.querySelector('#btn-add-leave');
    if (addLeave) {
      addLeave.addEventListener('click', () => {
        UI.showModal({
          title: 'Add Employee Leave',
          size: 'modal-md',
          bodyHtml: `
            <form id="leave-form" class="row g-3">
              <div class="col-12">
                <label class="form-label small fw-semibold">Employee *</label>
                <select class="form-select form-select-sm" name="employee_id" required>
                  ${employees.map((e) => `<option value="${e.id}">${UI.esc(e.emp_code)} — ${UI.esc(e.full_name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-6"><label class="form-label small fw-semibold">Start Date *</label><input type="date" class="form-control form-control-sm" name="start_date" value="${UI.today()}" required /></div>
              <div class="col-6"><label class="form-label small fw-semibold">End Date *</label><input type="date" class="form-control form-control-sm" name="end_date" value="${UI.today()}" required /></div>
              <div class="col-12">
                <label class="form-label small fw-semibold">Leave Type</label>
                <select class="form-select form-select-sm" name="leave_type">
                  <option value="paid">Paid Leave (Earned / Privilege)</option>
                  <option value="sick">Sick Leave (Paid)</option>
                  <option value="casual">Casual Leave (Paid)</option>
                  <option value="comp_off">Comp-Off (Paid — earned for Sunday/holiday work)</option>
                  <option value="unpaid">Unpaid Leave / LOP (0 hours)</option>
                </select>
              </div>
              <div class="col-12"><label class="form-label small fw-semibold">Reason</label><input class="form-control form-control-sm" name="reason" placeholder="Medical / Family / Comp-Off ref" /></div>
            </form>
          `,
          footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-sm btn-primary" id="leave-save">Save Leave</button>`
        });
        document.getElementById('leave-save').addEventListener('click', async () => {
          const form = document.getElementById('leave-form');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            await API.call('saveLeave', Object.fromEntries(fd.entries()));
            UI.hideModal();
            UI.toast('Leave recorded.');
            this.render(container);
          } catch (err) {
            UI.toast(err.message, 'danger');
          }
        });
      });
    }

    const addGp = container.querySelector('#btn-add-gp');
    if (addGp) {
      addGp.addEventListener('click', () => {
        UI.showModal({
          title: 'Issue Gate Pass',
          size: 'modal-md',
          bodyHtml: `
            <form id="gp-form" class="row g-3">
              <div class="col-12">
                <label class="form-label small fw-semibold">Employee *</label>
                <select class="form-select form-select-sm" name="employee_id" required>
                  ${employees.map((e) => `<option value="${e.id}">${UI.esc(e.emp_code)} — ${UI.esc(e.full_name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-6"><label class="form-label small fw-semibold">Date *</label><input type="date" class="form-control form-control-sm" name="pass_date" value="${UI.today()}" required /></div>
              <div class="col-6">
                <label class="form-label small fw-semibold">Category</label>
                <select class="form-select form-select-sm" name="pass_type">
                  <option value="official">Official Duty</option>
                  <option value="personal">Personal</option>
                  <option value="medical">Medical</option>
                </select>
              </div>
              <div class="col-6"><label class="form-label small fw-semibold">Out Time *</label><input type="time" class="form-control form-control-sm" name="out_time" value="14:00" required /></div>
              <div class="col-6"><label class="form-label small fw-semibold">Return Time</label><input type="time" class="form-control form-control-sm" name="in_time" value="15:30" /></div>
              <div class="col-12"><label class="form-label small fw-semibold">Reason *</label><input class="form-control form-control-sm" name="reason" placeholder="Bank visit / Client site / Clinic" required /></div>
            </form>
          `,
          footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-sm btn-primary" id="gp-save">Issue Pass</button>`
        });
        document.getElementById('gp-save').addEventListener('click', async () => {
          const form = document.getElementById('gp-form');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            await API.call('saveGatePass', Object.fromEntries(fd.entries()));
            UI.hideModal();
            UI.toast('Gate pass issued.');
            this.render(container);
          } catch (err) {
            UI.toast(err.message, 'danger');
          }
        });
      });
    }

    container.querySelectorAll('[data-del-hol]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try { await API.call('deleteHoliday', Number(btn.getAttribute('data-del-hol'))); UI.toast('Holiday deleted.'); this.render(container); }
        catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
    container.querySelectorAll('[data-del-leave]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try { await API.call('deleteLeave', Number(btn.getAttribute('data-del-leave'))); UI.toast('Leave deleted.'); this.render(container); }
        catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
    container.querySelectorAll('[data-del-gp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try { await API.call('deleteGatePass', Number(btn.getAttribute('data-del-gp'))); UI.toast('Gate pass removed.'); this.render(container); }
        catch (err) { UI.toast(err.message, 'danger'); }
      });
    });
  }
});
