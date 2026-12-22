'use strict';

App.registerView('shifts', {
  title: 'Shifts',

  async render(container) {
    const shifts = await API.call('listShifts', { includeInactive: true });
    const cur = App.company.currencySymbol;

    const rows = shifts.map((s) => `
      <tr class="${s.is_active ? '' : 'opacity-50'}">
        <td class="fw-semibold">${UI.esc(s.name)} ${s.is_overnight ? '<span class="badge bg-dark ms-1">Overnight</span>' : ''}</td>
        <td>${UI.esc(UI.fmtTime12(s.start_time))} – ${UI.esc(UI.fmtTime12(s.end_time))}</td>
        <td>${s.break_minutes} min</td>
        <td>${s.grace_minutes} min</td>
        <td>${s.standard_hours != null ? `${s.standard_hours} h` : 'Global Rule'}</td>
        <td class="num">${Number(s.allowance_per_day || 0) > 0 ? `<span class="badge bg-success-subtle text-success">${UI.fmtMoney(s.allowance_per_day, cur)}/day</span>` : '-'}</td>
        <td>${UI.esc(UI.formatWeeklyOff(s.weekly_off_array))}</td>
        <td>${s.is_active ? '<span class="status-badge st-present">Active</span>' : '<span class="status-badge st-unpaid_leave">Inactive</span>'}</td>
        <td class="text-end text-nowrap">
          ${App.isAdmin() ? `
            <button class="btn btn-sm btn-outline-primary py-0 px-2 me-1" data-edit="${s.id}"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-danger py-0 px-2" data-del="${s.id}"><i class="bi bi-trash"></i></button>
          ` : '<span class="text-muted small">View Only</span>'}
        </td>
      </tr>
    `).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="small text-muted">Configure rotational shifts (A/B/C/General/Night), break minutes, grace time, shift/night allowance per day, and weekly offs.</div>
        ${App.isAdmin() ? '<button class="btn btn-sm btn-primary" id="btn-add-shift"><i class="bi bi-plus-lg me-1"></i> Add Shift</button>' : ''}
      </div>

      <div class="card-panel">
        <div class="table-responsive">
          <table class="table table-modern table-hover">
            <thead>
              <tr>
                <th>Shift Name</th>
                <th>Timings</th>
                <th>Fixed Break</th>
                <th>Grace Time</th>
                <th>Std Hours</th>
                <th class="num">Allowance</th>
                <th>Weekly Off</th>
                <th>Status</th>
                <th class="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="9" class="text-center text-muted py-4">No shifts defined.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-shift');
    if (addBtn) addBtn.addEventListener('click', () => this.openModal(null, container));

    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = shifts.find((x) => x.id === Number(btn.getAttribute('data-edit')));
        if (s) this.openModal(s, container);
      });
    });

    container.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this shift?')) return;
        try {
          await API.call('deleteShift', Number(btn.getAttribute('data-del')));
          UI.toast('Shift deleted.');
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    });
  },

  openModal(shift, container) {
    const s = shift || {
      name: '', start_time: '09:00', end_time: '18:00',
      break_minutes: 60, grace_minutes: 10, is_overnight: 0,
      weekly_off_array: [0], standard_hours: 8, allowance_per_day: 0, is_active: 1
    };
    const names = UI.dayNames();

    const bodyHtml = `
      <form id="shift-form" class="row g-3">
        <div class="col-md-6">
          <label class="form-label small fw-semibold">Shift Name *</label>
          <input class="form-control form-control-sm" name="name" value="${UI.esc(s.name)}" placeholder="e.g. Shift A (Morning)" required />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">Start Time *</label>
          <input type="time" class="form-control form-control-sm" name="start_time" value="${UI.esc(s.start_time)}" required />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">End Time *</label>
          <input type="time" class="form-control form-control-sm" name="end_time" value="${UI.esc(s.end_time)}" required />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">Fixed Break (mins)</label>
          <input type="number" min="0" class="form-control form-control-sm" name="break_minutes" value="${UI.esc(s.break_minutes)}" />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">Grace Time (mins)</label>
          <input type="number" min="0" class="form-control form-control-sm" name="grace_minutes" value="${UI.esc(s.grace_minutes)}" />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">Std Daily Hours</label>
          <input type="number" step="0.5" min="1" max="16" class="form-control form-control-sm" name="standard_hours" value="${s.standard_hours != null ? UI.esc(s.standard_hours) : ''}" placeholder="Global rule" />
        </div>
        <div class="col-md-3">
          <label class="form-label small fw-semibold">Shift Allowance (${UI.esc(App.company.currencySymbol)}/day)</label>
          <input type="number" step="1" min="0" class="form-control form-control-sm" name="allowance_per_day" value="${UI.esc(s.allowance_per_day || 0)}" />
          <div class="form-text" style="font-size:0.68rem;">Auto-paid per present day (e.g. Night shift ₹100).</div>
        </div>
        <div class="col-12">
          <label class="form-label small fw-semibold d-block">Weekly Off Days</label>
          <div class="d-flex flex-wrap gap-3">
            ${names.map((nm, idx) => `
              <div class="form-check">
                <input class="form-check-input shift-off-day" type="checkbox" value="${idx}" id="off-${idx}" ${s.weekly_off_array.includes(idx) ? 'checked' : ''} />
                <label class="form-check-label small" for="off-${idx}">${nm}</label>
              </div>
            `).join('')}
          </div>
        </div>
        <div class="col-md-6">
          <div class="form-check form-switch">
            <input class="form-check-input" type="checkbox" id="shift-overnight" ${s.is_overnight ? 'checked' : ''} />
            <label class="form-check-label small fw-semibold" for="shift-overnight">Overnight shift (end time is next calendar day)</label>
          </div>
        </div>
        <div class="col-md-6">
          <div class="form-check form-switch">
            <input class="form-check-input" type="checkbox" id="shift-active" ${s.is_active ? 'checked' : ''} />
            <label class="form-check-label small fw-semibold" for="shift-active">Active</label>
          </div>
        </div>
      </form>
    `;

    UI.showModal({
      title: shift ? `Edit Shift — ${s.name}` : 'Add Shift',
      bodyHtml,
      footerHtml: `
        <button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-sm btn-primary" id="shift-save-btn"><i class="bi bi-check-lg me-1"></i> Save Shift</button>
      `
    });

    document.getElementById('shift-save-btn').addEventListener('click', async () => {
      const form = document.getElementById('shift-form');
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const weeklyOff = [...form.querySelectorAll('.shift-off-day:checked')].map((el) => Number(el.value));
      try {
        await API.call('saveShift', {
          id: shift ? shift.id : undefined,
          name: fd.get('name'),
          start_time: fd.get('start_time'),
          end_time: fd.get('end_time'),
          break_minutes: fd.get('break_minutes'),
          grace_minutes: fd.get('grace_minutes'),
          standard_hours: fd.get('standard_hours'),
          allowance_per_day: fd.get('allowance_per_day'),
          weekly_off_days: weeklyOff,
          is_overnight: form.querySelector('#shift-overnight').checked,
          is_active: form.querySelector('#shift-active').checked
        });
        UI.hideModal();
        UI.toast(shift ? 'Shift updated.' : 'Shift created.');
        this.render(container);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });
  }
});
