'use strict';

App.registerView('dashboard', {
  title: 'Dashboard',
  boardingPlace: 'all',

  async render(container) {
    const today = UI.today();
    const [stats, boardingPlaces] = await Promise.all([
      API.call('getDashboardStats', today, this.boardingPlace),
      API.call('getBoardingPlaces')
    ]);
    const cur = App.company.currencySymbol;

    const lastSyncText = stats.lastSync
      ? `${stats.lastSync.sync_type.toUpperCase()} — ${stats.lastSync.status.toUpperCase()} (${stats.lastSync.finished_at})`
      : 'No sync recorded yet';

    const insideRows = stats.insideList.map((r) => `
      <tr>
        <td><strong>${UI.esc(r.emp_code)}</strong></td>
        <td>${UI.esc(r.full_name)}</td>
        <td>${UI.esc(r.department)}</td>
        <td><span class="badge bg-success-subtle text-success">${UI.esc(UI.fmtTimeShort(r.first_in))}</span></td>
        <td>${UI.esc(r.shift_name || '-')}</td>
      </tr>
    `).join('');

    const missingRows = stats.missingList.map((r) => `
      <tr>
        <td><strong>${UI.esc(r.emp_code)}</strong></td>
        <td>${UI.esc(r.full_name)}</td>
        <td>${UI.esc(UI.fmtTimeShort(r.first_in))}</td>
        <td><span class="status-badge st-missing_punch">Missing Punch</span></td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-primary py-0 px-2" data-fix-emp="${r.employee_id}">Review</button>
        </td>
      </tr>
    `).join('');

    const lateRows = stats.lateList.map((r) => `
      <tr>
        <td><strong>${UI.esc(r.emp_code)}</strong></td>
        <td>${UI.esc(r.full_name)}</td>
        <td>${UI.esc(UI.fmtTimeShort(r.first_in))}</td>
        <td class="text-end text-warning fw-bold">${r.late_minutes} min</td>
      </tr>
    `).join('');

    const deptBars = (stats.deptBreakdown || []).map((d) => {
      const pct = d.total > 0 ? Math.round((Number(d.present || 0) / Number(d.total)) * 100) : 0;
      return `
        <div class="mb-2">
          <div class="d-flex justify-content-between small mb-1">
            <span class="fw-semibold">${UI.esc(d.department)}</span>
            <span class="text-muted">${d.present || 0} / ${d.total} (${pct}%)</span>
          </div>
          <div class="progress" style="height:7px;">
            <div class="progress-bar bg-${pct >= 80 ? 'success' : (pct >= 50 ? 'primary' : 'warning')}" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    const catBadges = (stats.categoryStats || []).map((c) => (
      `<span class="badge bg-light text-dark border px-2 py-1">${UI.esc(c.category)}: <strong>${c.cnt}</strong></span>`
    )).join(' ');

    const holRows = (stats.upcomingHolidays || []).map((h) => (
      `<div class="d-flex justify-content-between align-items-center py-1 border-bottom small">
        <span class="fw-semibold">${UI.esc(h.name)}</span>
        <span class="text-muted">${UI.esc(h.holiday_date)}</span>
      </div>`
    )).join('');

    container.innerHTML = `
      <div class="section-header">
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <div class="text-muted small">Plant HR Command Center &mdash; <strong>${UI.esc(stats.date)}</strong></div>
          <select class="form-select form-select-sm" id="dash-bp" style="width:185px;">
            <option value="all">All Boarding Points</option>
            ${boardingPlaces.map((b) => `<option value="${UI.esc(b)}" ${this.boardingPlace === b ? 'selected' : ''}>${UI.esc(b)}</option>`).join('')}
            <option value="__none__" ${this.boardingPlace === '__none__' ? 'selected' : ''}>Not Assigned</option>
          </select>
        </div>
        <div class="d-flex gap-2 flex-wrap">
          <span class="badge bg-white text-dark border d-flex align-items-center px-3">
            <i class="bi bi-hdd-network me-2 text-primary"></i> ${UI.esc(lastSyncText)}
          </span>
        </div>
      </div>

      ${stats.unmappedDeviceUsers > 0 ? `
        <div class="alert alert-warning py-2 d-flex justify-content-between align-items-center mb-3">
          <div><i class="bi bi-exclamation-circle me-2"></i><strong>${stats.unmappedDeviceUsers}</strong> device user ID(s) have punches not mapped to any employee.</div>
          <button class="btn btn-sm btn-warning" id="dash-go-employees">Map Employees</button>
        </div>
      ` : ''}

      <div class="row g-3 mb-3">
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Present Today</div>
              <div class="stat-value text-success">${stats.present}</div>
              <div class="small text-muted">of ${stats.totalActive} active workforce</div>
            </div>
            <div class="stat-icon bg-success-subtle text-success"><i class="bi bi-person-check-fill"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Absent Today</div>
              <div class="stat-value text-danger">${stats.absent}</div>
              <div class="small text-muted">${stats.onLeaveOrHoliday} holiday / leave</div>
            </div>
            <div class="stat-icon bg-danger-subtle text-danger"><i class="bi bi-person-x-fill"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Late Arrivals</div>
              <div class="stat-value text-warning">${stats.late}</div>
              <div class="small text-muted">${stats.todayGatePasses || 0} gate pass(es) today</div>
            </div>
            <div class="stat-icon bg-warning-subtle text-warning"><i class="bi bi-clock-fill"></i></div>
          </div>
        </div>
        <div class="col-md-3">
          <div class="stat-card">
            <div>
              <div class="stat-label">Currently Inside</div>
              <div class="stat-value text-primary">${stats.currentlyInside}</div>
              <div class="small text-muted">${stats.missingPunch} open punch(es)</div>
            </div>
            <div class="stat-icon bg-primary-subtle text-primary"><i class="bi bi-building-check"></i></div>
          </div>
        </div>
      </div>

      <div class="row g-3 mb-3">
        <div class="col-lg-8">
          <div class="card-panel p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="mb-0 fw-bold"><i class="bi bi-diagram-3 text-primary me-2"></i>Department Attendance</h6>
              <div class="d-flex gap-1 flex-wrap">${catBadges || ''}</div>
            </div>
            <div class="mt-2">${deptBars || '<div class="text-muted small py-2">No active departments.</div>'}</div>
          </div>
        </div>
        <div class="col-lg-4">
          <div class="card-panel p-3 h-100 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-2">
                <h6 class="mb-0 fw-bold"><i class="bi bi-calendar-event text-primary me-2"></i>Upcoming Holidays</h6>
                <button class="btn btn-sm btn-link p-0 text-decoration-none" id="dash-go-hol">Manage</button>
              </div>
              ${holRows || '<div class="text-muted small py-2">No upcoming holidays added.</div>'}
            </div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-lg-6">
          <div class="card-panel h-100">
            <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
              <h6 class="mb-0 fw-bold"><i class="bi bi-building-check text-primary me-2"></i>Currently Inside (${stats.insideList.length})</h6>
              <button class="btn btn-sm btn-link text-decoration-none p-0" id="dash-go-att">View Attendance</button>
            </div>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>ID</th><th>Employee</th><th>Dept</th><th>First IN</th><th>Shift</th></tr></thead>
                <tbody>${insideRows || '<tr><td colspan="5" class="text-center text-muted py-4">No employees currently punched in. Click <strong>Sync Device</strong> (mock mode enabled by default) to load sample punches.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-lg-6">
          <div class="card-panel mb-3">
            <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
              <h6 class="mb-0 fw-bold"><i class="bi bi-exclamation-triangle text-warning me-2"></i>Missing Punches Today (${stats.missingList.length})</h6>
            </div>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>ID</th><th>Employee</th><th>IN</th><th>Status</th><th class="text-end">Action</th></tr></thead>
                <tbody>${missingRows || '<tr><td colspan="5" class="text-center text-muted py-3">No missing punches for today.</td></tr>'}</tbody>
              </table>
            </div>
          </div>

          <div class="card-panel">
            <div class="p-3 border-bottom">
              <h6 class="mb-0 fw-bold"><i class="bi bi-clock text-warning me-2"></i>Late Arrivals Today (${stats.lateList.length})</h6>
            </div>
            <div class="table-responsive">
              <table class="table table-modern">
                <thead><tr><th>ID</th><th>Employee</th><th>First IN</th><th class="text-end">Late By</th></tr></thead>
                <tbody>${lateRows || '<tr><td colspan="4" class="text-center text-muted py-3">Everyone arrived on time!</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const dashBp = container.querySelector('#dash-bp');
    if (dashBp) {
      dashBp.addEventListener('change', (e) => {
        this.boardingPlace = e.target.value;
        this.render(container);
      });
    }

    const bind = (sel, route) => {
      const el = container.querySelector(sel);
      if (el) el.addEventListener('click', () => App.navigate(route));
    };
    bind('#dash-go-employees', 'employees');
    bind('#dash-go-att', 'attendance');
    bind('#dash-go-hol', 'holidays');

    container.querySelectorAll('[data-fix-emp]').forEach((btn) => {
      btn.addEventListener('click', () => App.navigate('attendance'));
    });
  }
});
