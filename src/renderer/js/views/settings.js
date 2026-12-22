'use strict';

App.registerView('settings', {
  title: 'Settings & Backup',

  async render(container) {
    const s = await API.call('getSettings');
    const users = App.isAdmin() ? await API.call('listUsers') : [];

    const userRows = users.map((u) => `
      <tr>
        <td class="fw-semibold">${UI.esc(u.username)}</td>
        <td>${UI.esc(u.full_name)}</td>
        <td><span class="badge bg-${u.role === 'admin' ? 'primary' : 'secondary'}-subtle text-${u.role === 'admin' ? 'primary' : 'secondary'} text-uppercase">${UI.esc(u.role)}</span></td>
        <td>${u.is_active ? '<span class="status-badge st-present">Active</span>' : '<span class="status-badge st-unpaid_leave">Inactive</span>'}</td>
        <td class="text-end"><button class="btn btn-sm btn-outline-primary py-0 px-2" data-edit-user="${u.id}"><i class="bi bi-pencil"></i></button></td>
      </tr>
    `).join('');

    const dis = App.isAdmin() ? '' : 'disabled';

    container.innerHTML = `
      <div class="row g-3">
        <div class="col-lg-6">
          <div class="card-panel p-3 mb-3">
            <h6 class="fw-bold mb-3"><i class="bi bi-building text-primary me-2"></i>Company Branding</h6>
            <form id="brand-form" class="row g-2">
              <div class="col-md-6"><label class="form-label small fw-semibold">Company Name</label><input class="form-control form-control-sm" name="company_name" value="${UI.esc(s.company_name)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Website</label><input class="form-control form-control-sm" name="company_website" value="${UI.esc(s.company_website)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Email</label><input class="form-control form-control-sm" name="company_email" value="${UI.esc(s.company_email)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Phone</label><input class="form-control form-control-sm" name="company_phone" value="${UI.esc(s.company_phone || '')}" ${dis} /></div>
              <div class="col-md-8"><label class="form-label small fw-semibold">Plant / Office Address</label><input class="form-control form-control-sm" name="company_address" value="${UI.esc(s.company_address)}" ${dis} /></div>
              <div class="col-md-4"><label class="form-label small fw-semibold">Currency Symbol</label><input class="form-control form-control-sm" name="currency_symbol" value="${UI.esc(s.currency_symbol)}" ${dis} /></div>
              ${App.isAdmin() ? '<div class="col-12 pt-2"><button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-save me-1"></i> Save Branding</button></div>' : ''}
            </form>
          </div>

          <div class="card-panel p-3 mb-3">
            <h6 class="fw-bold mb-3"><i class="bi bi-shield-check text-primary me-2"></i>Statutory Compliance (PF / ESI / PT) &amp; Bonus</h6>
            <form id="stat-form" class="row g-2">
              <div class="col-md-6"><label class="form-label small fw-semibold">Basic Salary % (of Base Pay)</label><input type="number" min="10" max="100" class="form-control form-control-sm" name="basic_salary_percent" value="${UI.esc(s.basic_salary_percent || 50)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Attendance Bonus Amount</label><input type="number" min="0" class="form-control form-control-sm" name="attendance_bonus_amount" value="${UI.esc(s.attendance_bonus_amount || 1000)}" ${dis} /></div>
              <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="stat-attbonus" ${s.attendance_bonus_enabled === '1' ? 'checked' : ''} ${dis} /><label class="form-check-label small" for="stat-attbonus">Award attendance bonus (0 absent, 0 unpaid leave, 0 missing punch)</label></div></div>

              <div class="col-12 mt-2 border-top pt-2"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="stat-pf" ${s.pf_enabled === '1' ? 'checked' : ''} ${dis} /><label class="form-check-label small fw-semibold" for="stat-pf">Enable Provident Fund (PF)</label></div></div>
              <div class="col-md-4"><label class="form-label small">Emp PF %</label><input type="number" step="0.1" class="form-control form-control-sm" name="pf_employee_percent" value="${UI.esc(s.pf_employee_percent || 12)}" ${dis} /></div>
              <div class="col-md-4"><label class="form-label small">Emplr PF %</label><input type="number" step="0.1" class="form-control form-control-sm" name="pf_employer_percent" value="${UI.esc(s.pf_employer_percent || 12)}" ${dis} /></div>
              <div class="col-md-4"><label class="form-label small">Wage Ceiling</label><input type="number" class="form-control form-control-sm" name="pf_wage_ceiling" value="${UI.esc(s.pf_wage_ceiling || 15000)}" ${dis} /></div>

              <div class="col-12 mt-2 border-top pt-2"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="stat-esi" ${s.esi_enabled === '1' ? 'checked' : ''} ${dis} /><label class="form-check-label small fw-semibold" for="stat-esi">Enable ESI</label></div></div>
              <div class="col-md-4"><label class="form-label small">Emp ESI %</label><input type="number" step="0.05" class="form-control form-control-sm" name="esi_employee_percent" value="${UI.esc(s.esi_employee_percent || 0.75)}" ${dis} /></div>
              <div class="col-md-4"><label class="form-label small">Emplr ESI %</label><input type="number" step="0.05" class="form-control form-control-sm" name="esi_employer_percent" value="${UI.esc(s.esi_employer_percent || 3.25)}" ${dis} /></div>
              <div class="col-md-4"><label class="form-label small">Gross Ceiling</label><input type="number" class="form-control form-control-sm" name="esi_wage_ceiling" value="${UI.esc(s.esi_wage_ceiling || 21000)}" ${dis} /></div>

              <div class="col-12 mt-2 border-top pt-2"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="stat-pt" ${s.pt_enabled === '1' ? 'checked' : ''} ${dis} /><label class="form-check-label small fw-semibold" for="stat-pt">Enable Professional Tax (PT)</label></div></div>
              <div class="col-md-6"><label class="form-label small">Min Monthly Gross</label><input type="number" class="form-control form-control-sm" name="pt_min_gross" value="${UI.esc(s.pt_min_gross || 15000)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small">PT Flat Amount</label><input type="number" class="form-control form-control-sm" name="pt_amount" value="${UI.esc(s.pt_amount || 200)}" ${dis} /></div>

              ${App.isAdmin() ? '<div class="col-12 pt-2"><button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-save me-1"></i> Save Statutory Rules</button></div>' : ''}
            </form>
          </div>
        </div>

        <div class="col-lg-6">
          <div class="card-panel p-3 mb-3">
            <h6 class="fw-bold mb-3"><i class="bi bi-sliders text-primary me-2"></i>Salary &amp; Attendance Rules (Editable)</h6>
            <form id="rules-form" class="row g-2">
              <div class="col-md-6"><label class="form-label small fw-semibold">Standard Daily Hours</label><input type="number" step="0.5" min="1" max="16" class="form-control form-control-sm" name="standard_daily_hours" value="${UI.esc(s.standard_daily_hours)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Overtime Multiplier</label><input type="number" step="0.1" min="1" max="5" class="form-control form-control-sm" name="overtime_multiplier" value="${UI.esc(s.overtime_multiplier)}" ${dis} /></div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Working Days Calculation</label>
                <select class="form-select form-select-sm" name="working_days_mode" ${dis}>
                  <option value="calendar_minus_weekly_off" ${s.working_days_mode === 'calendar_minus_weekly_off' ? 'selected' : ''}>Calendar Days minus Weekly Off</option>
                  <option value="fixed" ${s.working_days_mode === 'fixed' ? 'selected' : ''}>Fixed Days per Month</option>
                </select>
              </div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Fixed Working Days (if Fixed)</label><input type="number" min="1" max="31" class="form-control form-control-sm" name="fixed_working_days_per_month" value="${UI.esc(s.fixed_working_days_per_month)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Break Punch Detection Gap (m)</label><input type="number" min="5" max="180" class="form-control form-control-sm" name="break_detection_min_gap_minutes" value="${UI.esc(s.break_detection_min_gap_minutes)}" ${dis} /></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Duplicate Punch Debounce (s)</label><input type="number" min="0" max="600" class="form-control form-control-sm" name="min_duplicate_punch_seconds" value="${UI.esc(s.min_duplicate_punch_seconds)}" ${dis} /></div>
              <div class="col-12 mt-2"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="rule-break" ${s.deduct_fixed_break_if_not_punched !== '0' ? 'checked' : ''} ${dis} /><label class="form-check-label small" for="rule-break">Deduct fixed break only if employee did not punch out for it</label></div></div>
              <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="rule-hold" ${s.hold_missing_punch_days !== '0' ? 'checked' : ''} ${dis} /><label class="form-check-label small" for="rule-hold">Hold employees with missing punch days for review (never guess)</label></div></div>
              <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="rule-latepen" ${s.late_penalty_enabled === '1' ? 'checked' : ''} ${dis} /><label class="form-check-label small" for="rule-latepen">Enable separate late arrival penalty (default OFF — hours already reduce pay)</label></div></div>
              <div class="col-md-6"><label class="form-label small fw-semibold">Late Penalty / Minute</label><input type="number" step="0.1" min="0" class="form-control form-control-sm" name="late_penalty_per_minute" value="${UI.esc(s.late_penalty_per_minute)}" ${dis} /></div>
              ${App.isAdmin() ? '<div class="col-12 pt-2"><button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-save me-1"></i> Save Salary Rules</button></div>' : ''}
            </form>
          </div>

          <div class="card-panel p-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-database-fill-gear text-primary me-2"></i>Offline SQLite Backup &amp; Restore</h6>
            <p class="small text-muted mb-3">Your data lives locally in SQLite (WAL mode). Create regular backups to a USB drive or external folder.</p>
            <div class="d-flex gap-2 flex-wrap">
              ${App.isAdmin() ? `
                <button class="btn btn-sm btn-success" id="btn-db-backup"><i class="bi bi-download me-1"></i> Backup Database (.db)</button>
                <button class="btn btn-sm btn-outline-danger" id="btn-db-restore"><i class="bi bi-upload me-1"></i> Restore from Backup</button>
                <button class="btn btn-sm btn-outline-primary" id="btn-load-demo30"><i class="bi bi-database-add me-1"></i> Reload 30 Demo Employees</button>
              ` : '<span class="text-muted small">Only Admin can backup or restore the database.</span>'}
            </div>
            <div class="mt-3 p-2 rounded bg-light border small text-muted">
              <strong>App Info:</strong> SURYA CODE Attendance &amp; Payroll v1.0.0 &bull; suryacode.com &bull; suryacode26@gmail.com
            </div>
          </div>
        </div>

        ${App.isAdmin() ? `
          <div class="col-12">
            <div class="card-panel">
              <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
                <h6 class="mb-0 fw-bold"><i class="bi bi-shield-lock text-primary me-2"></i>User Accounts &amp; Roles (scrypt hashed passwords)</h6>
                <button class="btn btn-sm btn-primary" id="btn-add-user"><i class="bi bi-person-plus me-1"></i> Add User</button>
              </div>
              <div class="table-responsive">
                <table class="table table-modern">
                  <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th class="text-end">Action</th></tr></thead>
                  <tbody>${userRows}</tbody>
                </table>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    const brandForm = container.querySelector('#brand-form');
    if (brandForm && App.isAdmin()) {
      brandForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const updates = Object.fromEntries(new FormData(brandForm).entries());
        try {
          await API.call('saveSettings', updates);
          App.company.name = updates.company_name;
          App.company.website = updates.company_website;
          App.company.email = updates.company_email;
          App.company.currencySymbol = updates.currency_symbol;
          UI.toast('Company branding saved.');
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const statForm = container.querySelector('#stat-form');
    if (statForm && App.isAdmin()) {
      statForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const updates = {
          ...Object.fromEntries(new FormData(statForm).entries()),
          attendance_bonus_enabled: container.querySelector('#stat-attbonus').checked ? '1' : '0',
          pf_enabled: container.querySelector('#stat-pf').checked ? '1' : '0',
          esi_enabled: container.querySelector('#stat-esi').checked ? '1' : '0',
          pt_enabled: container.querySelector('#stat-pt').checked ? '1' : '0'
        };
        try {
          await API.call('saveSettings', updates);
          UI.toast('Statutory compliance & bonus rules saved.');
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const rulesForm = container.querySelector('#rules-form');
    if (rulesForm && App.isAdmin()) {
      rulesForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const updates = {
          ...Object.fromEntries(new FormData(rulesForm).entries()),
          deduct_fixed_break_if_not_punched: container.querySelector('#rule-break').checked ? '1' : '0',
          hold_missing_punch_days: container.querySelector('#rule-hold').checked ? '1' : '0',
          late_penalty_enabled: container.querySelector('#rule-latepen').checked ? '1' : '0'
        };
        try {
          await API.call('saveSettings', updates);
          UI.toast('Salary & attendance rules saved.');
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const backupBtn = container.querySelector('#btn-db-backup');
    if (backupBtn) {
      backupBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('backupDatabase');
          if (!res.canceled) UI.toast(`Backup saved: ${res.path} (${Math.round(res.size / 1024)} KB)`);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const restoreBtn = container.querySelector('#btn-db-restore');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', async () => {
        if (!confirm('Restoring a backup replaces the current database (a safety .bak copy will be saved first). Continue?')) return;
        try {
          const res = await API.call('restoreDatabase');
          if (!res.canceled) {
            UI.toast('Database restored successfully!', 'success');
            App.navigate('dashboard');
          }
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    }

    const demoBtn = container.querySelector('#btn-load-demo30');
    if (demoBtn) {
      demoBtn.addEventListener('click', async () => {
        demoBtn.disabled = true;
        try {
          const res = await API.call('seedDemoEmployees');
          UI.toast(`Demo dataset ready: ${res.employees} employees, ${res.punchesInserted} new punches (${res.dateRange}).`, 'success');
          App.navigate('dashboard');
        } catch (err) {
          UI.toast(err.message, 'danger');
        } finally {
          demoBtn.disabled = false;
        }
      });
    }

    const openUserModal = (user = null) => {
      const u = user || { username: '', full_name: '', role: 'staff', is_active: 1 };
      UI.showModal({
        title: user ? `Edit User — ${u.username}` : 'Add User',
        size: 'modal-md',
        bodyHtml: `
          <form id="user-form" class="row g-3">
            <div class="col-6"><label class="form-label small fw-semibold">Username *</label><input class="form-control form-control-sm" name="username" value="${UI.esc(u.username)}" required /></div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Role</label>
              <select class="form-select form-select-sm" name="role">
                <option value="staff" ${u.role === 'staff' ? 'selected' : ''}>Staff (View + Sync)</option>
                <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin (Full Access)</option>
              </select>
            </div>
            <div class="col-12"><label class="form-label small fw-semibold">Full Name *</label><input class="form-control form-control-sm" name="full_name" value="${UI.esc(u.full_name)}" required /></div>
            <div class="col-12"><label class="form-label small fw-semibold">Password ${user ? '(leave blank to keep current)' : '*'}</label><input type="password" class="form-control form-control-sm" name="password" ${user ? '' : 'required'} minlength="4" /></div>
            <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="usr-active" ${u.is_active ? 'checked' : ''} /><label class="form-check-label small" for="usr-active">Active</label></div></div>
          </form>
        `,
        footerHtml: `<button class="btn btn-sm btn-secondary" data-bs-dismiss="modal">Cancel</button><button class="btn btn-sm btn-primary" id="usr-save">Save User</button>`
      });
      document.getElementById('usr-save').addEventListener('click', async () => {
        const f = document.getElementById('user-form');
        if (!f.reportValidity()) return;
        const fd = new FormData(f);
        try {
          await API.call('saveUser', {
            id: user ? user.id : undefined,
            username: fd.get('username'),
            full_name: fd.get('full_name'),
            role: fd.get('role'),
            password: fd.get('password'),
            is_active: f.querySelector('#usr-active').checked
          });
          UI.hideModal();
          UI.toast(user ? 'User updated.' : 'User created.');
          this.render(container);
        } catch (err) { UI.toast(err.message, 'danger'); }
      });
    };

    const addUserBtn = container.querySelector('#btn-add-user');
    if (addUserBtn) addUserBtn.addEventListener('click', () => openUserModal(null));
    container.querySelectorAll('[data-edit-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.id === Number(btn.getAttribute('data-edit-user')));
        if (u) openUserModal(u);
      });
    });
  }
});
