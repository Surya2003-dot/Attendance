'use strict';

App.registerView('device', {
  title: 'eSSL Fingerprint Device',

  async render(container) {
    const { config, library, logs } = await API.call('getDeviceInfo');

    const logRows = logs.map((l) => `
      <tr>
        <td class="small">${UI.esc(l.finished_at)}</td>
        <td><span class="badge bg-light text-dark border text-uppercase">${UI.esc(l.sync_type)}</span></td>
        <td><span class="status-badge ${l.status === 'success' ? 'st-present' : 'st-absent'}">${UI.esc(l.status)}</span></td>
        <td class="num">${l.total_read}</td>
        <td class="num fw-semibold text-success">${l.inserted_count}</td>
        <td class="num text-muted">${l.duplicate_count}</td>
        <td class="num ${l.unmapped_count > 0 ? 'text-warning fw-bold' : 'text-muted'}">${l.unmapped_count}</td>
        <td class="small">${UI.esc(l.message)}</td>
      </tr>
    `).join('');

    container.innerHTML = `
      <div class="alert alert-info py-2 small mb-3">
        <i class="bi bi-info-circle-fill me-2"></i>
        <strong>Library &amp; Comm Key Transparency (${UI.esc(library.package)} v${UI.esc(library.version)}):</strong>
        ${UI.esc(library.note)}
        <br /><strong>Safety Guarantee:</strong> This app <u>never</u> clears device attendance logs and <u>never</u> stores fingerprint templates.
      </div>

      <div class="row g-3 mb-3">
        <div class="col-lg-7">
          <div class="card-panel p-3 h-100">
            <h6 class="fw-bold mb-3"><i class="bi bi-hdd-network text-primary me-2"></i>LAN Connection Settings (TCP Port 4370)</h6>
            <form id="device-form" class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Device Model (Reference)</label>
                <input class="form-control form-control-sm" name="model" value="${UI.esc(config.model)}" placeholder="e.g. eSSL X990 / K30 / MB20" ${App.isAdmin() ? '' : 'disabled'} />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Device IP Address</label>
                <input class="form-control form-control-sm" name="ip" value="${UI.esc(config.ip)}" placeholder="192.168.1.201" ${App.isAdmin() ? '' : 'disabled'} />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">TCP Port</label>
                <input type="number" class="form-control form-control-sm" name="port" value="${UI.esc(config.port)}" ${App.isAdmin() ? '' : 'disabled'} />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Comm Key (0 = none)</label>
                <input type="number" min="0" max="999999" class="form-control form-control-sm" name="commKey" value="${UI.esc(config.commKey)}" ${App.isAdmin() ? '' : 'disabled'} />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Timeout (ms)</label>
                <input type="number" min="2000" step="1000" class="form-control form-control-sm" name="timeoutMs" value="${UI.esc(config.timeoutMs)}" ${App.isAdmin() ? '' : 'disabled'} />
              </div>
              <div class="col-md-6">
                <div class="form-check form-switch mt-1">
                  <input class="form-check-input" type="checkbox" id="dev-mock" ${config.mockMode ? 'checked' : ''} ${App.isAdmin() ? '' : 'disabled'} />
                  <label class="form-check-label small fw-semibold" for="dev-mock">Mock Device Mode (offline testing)</label>
                </div>
              </div>
              <div class="col-md-6 d-flex align-items-center gap-2">
                <div class="form-check form-switch">
                  <input class="form-check-input" type="checkbox" id="dev-autosync" ${config.autoSyncEnabled ? 'checked' : ''} ${App.isAdmin() ? '' : 'disabled'} />
                  <label class="form-check-label small" for="dev-autosync">Auto-sync every</label>
                </div>
                <input type="number" min="1" max="120" class="form-control form-control-sm" style="width:65px;" id="dev-interval" value="${UI.esc(config.autoSyncIntervalMin)}" ${App.isAdmin() ? '' : 'disabled'} />
                <span class="small text-muted">min</span>
              </div>
              <div class="col-12 d-flex gap-2 flex-wrap pt-2 border-top">
                ${App.isAdmin() ? '<button type="submit" class="btn btn-sm btn-primary"><i class="bi bi-save me-1"></i> Save Settings</button>' : ''}
                <button type="button" class="btn btn-sm btn-outline-primary" id="btn-dev-test"><i class="bi bi-plug me-1"></i> Test Connection</button>
                <button type="button" class="btn btn-sm btn-warning fw-semibold" id="btn-dev-finger-test"><i class="bi bi-fingerprint me-1"></i> Test Fingerprint</button>
                <button type="button" class="btn btn-sm btn-success" id="btn-dev-sync"><i class="bi bi-arrow-repeat me-1"></i> Sync Punches Now</button>
              </div>
            </form>
            <div id="device-result" class="mt-3 d-none"></div>
          </div>
        </div>

        <div class="col-lg-5">
          <div class="card-panel p-3 h-100 d-flex flex-column justify-content-between">
            <div>
              <h6 class="fw-bold mb-2"><i class="bi bi-usb-drive text-primary me-2"></i>USB Fallback Import (.dat / .csv)</h6>
              <p class="small text-muted mb-3">
                Export <code>attlog.dat</code> from your eSSL device using a USB flash drive (<em>Menu &rarr; USB Manager &rarr; Download &rarr; AttLog</em>) and import it here. Duplicates are automatically skipped.
              </p>
              <div class="p-2 rounded bg-light border small mb-3">
                <div class="fw-semibold mb-1">Supported formats:</div>
                <code>101&nbsp;&nbsp;2026-12-01 09:00:00&nbsp;&nbsp;1&nbsp;&nbsp;0</code> (eSSL TSV <code>.dat</code>)<br />
                <code>101,2026-12-01 09:00:00,IN</code> (CSV)<br />
                <code>101,01/12/2026 09:00:00,IN</code> (DD/MM/YYYY CSV)
              </div>
            </div>
            <div class="d-flex gap-2 flex-wrap">
              ${App.isAdmin() ? `
                <button class="btn btn-sm btn-primary" id="btn-import-usb"><i class="bi bi-upload me-1"></i> Import .dat / .csv File</button>
                <button class="btn btn-sm btn-outline-secondary" id="btn-import-sample"><i class="bi bi-file-earmark-code me-1"></i> Load Sample .dat</button>
              ` : '<span class="text-muted small">Only Admin can import USB files.</span>'}
            </div>
          </div>
        </div>
      </div>

      <div class="card-panel mb-3">
        <div class="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2" style="background:#f8fafc;">
          <div>
            <h5 class="mb-1 fw-bold" style="color:#0f285c;"><i class="bi bi-fingerprint text-primary me-2"></i>Standard Operating Procedure: Biometric Enrollment &amp; System Integration</h5>
            <div class="fw-semibold text-secondary" style="font-size:0.98rem;">Follow the five sequential steps below to enroll an employee fingerprint on the eSSL terminal and synchronize it with SURYA CODE Attendance &amp; Payroll.</div>
          </div>
          <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-2 fw-bold" style="font-size:0.86rem;"><i class="bi bi-shield-check me-1"></i>Biometric Templates Remain Exclusively on the Device</span>
        </div>
        <div class="p-3">
          <div class="p-3 rounded border mb-3 fw-semibold" style="background:#eff6ff;border-color:#bfdbfe !important;font-size:1rem;color:#0f285c;">
            <i class="bi bi-info-circle-fill text-primary me-2"></i><strong>ID Mapping Principle:</strong>
            Biometric verification is performed solely on the eSSL terminal. The application receives only the <strong>User ID and Timestamp</strong>. Ensure both identifiers match identically:
            <span class="ms-2 badge bg-white text-dark border fw-bold px-2 py-1" style="font-size:0.92rem;">eSSL Terminal User ID: 105</span>
            <i class="bi bi-arrow-left-right mx-2 text-primary"></i>
            <span class="badge bg-white text-dark border fw-bold px-2 py-1" style="font-size:0.92rem;">Application &ldquo;eSSL Device ID&rdquo;: 105</span>
          </div>

          <div class="row g-3">
            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                  <span class="badge bg-primary rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Step 1</span>
                  <h6 class="mb-0 fw-bold" style="color:#0f285c;font-size:1.06rem;">Enroll Fingerprint on Terminal</h6>
                </div>
                <ol class="fw-semibold text-dark ps-3 mb-0" style="font-size:0.96rem;line-height:1.75;">
                  <li>Press <strong>M/OK</strong> on the eSSL terminal keypad.</li>
                  <li>Navigate to <strong>User Management &rarr; New User</strong>.</li>
                  <li>Assign a unique <strong>User ID</strong> (for example, <strong>105</strong>) and record it for Step 4.</li>
                  <li>Enter the employee&rsquo;s <strong>Full Name</strong>.</li>
                  <li>Select <strong>Fingerprint</strong> and scan the designated finger <strong>three (3) consecutive times</strong> until confirmation appears.</li>
                  <li>Enroll a secondary finger as a backup credential.</li>
                  <li>Press <strong>ESC</strong> to save and return to the main screen.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                  <span class="badge bg-primary rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Step 2</span>
                  <h6 class="mb-0 fw-bold" style="color:#0f285c;font-size:1.06rem;">Configure Network (LAN)</h6>
                </div>
                <ol class="fw-semibold text-dark ps-3 mb-0" style="font-size:0.96rem;line-height:1.75;">
                  <li>Connect an <strong>Ethernet (LAN) cable</strong> from the eSSL terminal to the <strong>same router or switch</strong> used by this workstation.</li>
                  <li>On the terminal, open <strong>M/OK &rarr; Comm. &rarr; Ethernet</strong>.</li>
                  <li>Disable <strong>DHCP</strong> and assign a static <strong>IP Address</strong> (for example, <strong>192.168.1.201</strong>).</li>
                  <li>Set <strong>Subnet Mask</strong> to <strong>255.255.255.0</strong>.</li>
                  <li>Set <strong>Gateway</strong> to your router address (typically <strong>192.168.1.1</strong>).</li>
                  <li>Confirm <strong>Port: 4370</strong> and verify the <strong>Comm Key</strong> under <strong>Comm. &rarr; PC Connection</strong> (default: <strong>0</strong>).</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                  <span class="badge bg-primary rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Step 3</span>
                  <h6 class="mb-0 fw-bold" style="color:#0f285c;font-size:1.06rem;">Establish Application Connection</h6>
                </div>
                <ol class="fw-semibold text-dark ps-3 mb-0" style="font-size:0.96rem;line-height:1.75;">
                  <li>In <strong>LAN Connection Settings</strong> above, disable <strong>Mock Device Mode</strong>.</li>
                  <li>Enter the exact <strong>Device IP Address</strong> configured in Step 2 (e.g., <strong>192.168.1.201</strong>).</li>
                  <li>Set <strong>TCP Port</strong> to <strong>4370</strong> and enter the matching <strong>Comm Key</strong> (default: <strong>0</strong>).</li>
                  <li>Select <strong>Save Settings</strong>.</li>
                  <li>Select <strong>Test Connection</strong> and confirm that a green <strong>Connected</strong> confirmation is displayed.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white d-flex flex-column justify-content-between">
                <div>
                  <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                    <span class="badge bg-success rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Step 4</span>
                    <h6 class="mb-0 fw-bold" style="color:#0f285c;font-size:1.06rem;">Map Device ID to Employee</h6>
                  </div>
                  <ol class="fw-semibold text-dark ps-3 mb-3" style="font-size:0.96rem;line-height:1.75;">
                    <li>Navigate to the <strong>Employees</strong> module from the navigation menu.</li>
                    <li>Select <strong>Add Employee</strong> (or <strong>Edit</strong> for an existing employee record).</li>
                    <li>Enter the exact <strong>User ID</strong> from Step 1 (e.g., <strong>105</strong>) into the <strong>eSSL Device ID</strong> field.</li>
                    <li>Complete the shift, salary, and boarding details, then select <strong>Save Employee</strong>.</li>
                  </ol>
                </div>
                <div>
                  <button type="button" class="btn btn-outline-success fw-bold" id="btn-guide-go-employees"><i class="bi bi-people me-1"></i> Open Employees Module</button>
                </div>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom">
                  <span class="badge bg-success rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Step 5</span>
                  <h6 class="mb-0 fw-bold" style="color:#0f285c;font-size:1.06rem;">Verify &amp; Synchronize Attendance</h6>
                </div>
                <ol class="fw-semibold text-dark ps-3 mb-0" style="font-size:0.96rem;line-height:1.75;">
                  <li>Click <strong>Test Fingerprint</strong> above and request the employee to scan once to verify identification without marking attendance.</li>
                  <li>For live attendance capture, select <strong>Sync Punches Now</strong> (or enable <strong>Auto-sync</strong> at the preferred interval).</li>
                  <li>Open the <strong>Attendance</strong> module to confirm the recorded punch timestamp.</li>
                  <li>Unmapped punches recorded earlier will automatically link and recalculate once the matching <strong>eSSL Device ID</strong> is saved.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100" style="background:#fffbeb;border-color:#fde68a !important;">
                <div class="d-flex align-items-center gap-2 mb-2 pb-2 border-bottom border-warning-subtle">
                  <span class="badge bg-warning text-dark rounded-pill px-2 py-1 fw-bold" style="font-size:0.85rem;">Notes</span>
                  <h6 class="mb-0 fw-bold" style="color:#92400e;font-size:1.06rem;">Offline Mode &amp; Troubleshooting</h6>
                </div>
                <ul class="fw-semibold text-dark ps-3 mb-0" style="font-size:0.96rem;line-height:1.75;">
                  <li><strong>Connectivity Check:</strong> Execute <strong>ping 192.168.1.201</strong> in Command Prompt to verify network reachability.</li>
                  <li><strong>Authentication Error:</strong> Set Comm Key to <strong>0</strong> on a private local network, or use the USB import option.</li>
                  <li><strong>USB Data Transfer:</strong> Export logs via <strong>M/OK &rarr; USB Manager &rarr; Download &rarr; AttLog</strong>, then select <strong>Import .dat / .csv File</strong>.</li>
                  <li><strong>Data Integrity:</strong> Synchronization skips duplicate entries and <strong>never</strong> deletes attendance logs or biometric templates from the terminal.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card-panel">
        <div class="p-3 border-bottom d-flex justify-content-between align-items-center">
          <h6 class="mb-0 fw-bold"><i class="bi bi-clock-history me-2"></i>Device Sync History</h6>
          <span class="small text-muted">Last Sync: ${UI.esc(config.lastSyncAt || 'Never')}</span>
        </div>
        <div class="table-responsive">
          <table class="table table-modern">
            <thead>
              <tr><th>Time</th><th>Type</th><th>Status</th><th class="num">Read</th><th class="num">New</th><th class="num">Dup</th><th class="num">Unmapped</th><th>Message</th></tr>
            </thead>
            <tbody>${logRows || '<tr><td colspan="8" class="text-center text-muted py-4">No sync activity yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    const resultBox = container.querySelector('#device-result');
    const showRes = (ok, msg) => {
      resultBox.className = `mt-3 alert py-2 small mb-0 alert-${ok ? 'success' : 'danger'}`;
      resultBox.textContent = msg;
    };

    const readForm = () => {
      const f = container.querySelector('#device-form');
      return {
        model: f.elements.model.value.trim(),
        ip: f.elements.ip.value.trim(),
        port: Number(f.elements.port.value || 4370),
        commKey: Number(f.elements.commKey.value || 0),
        timeoutMs: Number(f.elements.timeoutMs.value || 10000),
        mockMode: container.querySelector('#dev-mock').checked,
        autoSyncEnabled: container.querySelector('#dev-autosync').checked,
        autoSyncIntervalMin: Number(container.querySelector('#dev-interval').value || 5)
      };
    };

    const form = container.querySelector('#device-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.call('saveDeviceConfig', readForm());
        UI.toast('Device settings saved.');
        this.render(container);
      } catch (err) {
        UI.toast(err.message, 'danger');
      }
    });

    container.querySelector('#btn-dev-test').addEventListener('click', async () => {
      const btn = container.querySelector('#btn-dev-test');
      btn.disabled = true;
      try {
        const res = await API.call('testDeviceConnection', readForm());
        showRes(res.ok, res.message);
        UI.toast(res.message, res.ok ? 'success' : 'danger');
      } catch (err) {
        showRes(false, err.message);
      } finally {
        btn.disabled = false;
      }
    });

    const fingerTestBtn = container.querySelector('#btn-dev-finger-test');
    if (fingerTestBtn) {
      fingerTestBtn.addEventListener('click', () => this.openFingerprintTestModal());
    }

    container.querySelector('#btn-dev-sync').addEventListener('click', async () => {
      const btn = container.querySelector('#btn-dev-sync');
      btn.disabled = true;
      try {
        const res = await API.call('syncDevice');
        showRes(res.ok, res.message);
        UI.toast(res.message, res.ok ? 'success' : 'danger');
        if (res.ok) this.render(container);
      } catch (err) {
        showRes(false, err.message);
      } finally {
        btn.disabled = false;
      }
    });

    const goEmpGuide = container.querySelector('#btn-guide-go-employees');
    if (goEmpGuide) {
      goEmpGuide.addEventListener('click', () => App.navigate('employees'));
    }

    const importBtn = container.querySelector('#btn-import-usb');
    if (importBtn) {
      importBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('importAttendanceFile');
          if (res.canceled) return;
          UI.toast(res.message, res.ok ? 'success' : 'danger');
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }

    const sampleBtn = container.querySelector('#btn-import-sample');
    if (sampleBtn) {
      sampleBtn.addEventListener('click', async () => {
        try {
          const res = await API.call('importSampleFile');
          UI.toast(res.message, res.ok ? 'success' : 'danger');
          this.render(container);
        } catch (err) {
          UI.toast(err.message, 'danger');
        }
      });
    }
  },

  async openFingerprintTestModal() {
    const employees = await API.call('listEmployees', { includeInactive: true });
    const mappedEmps = employees.filter((e) => e.device_user_id && String(e.device_user_id).trim() !== '');
    const testHistory = [];
    let unsubscribe = null;
    let elapsedTimer = null;
    let seconds = 0;

    const bodyHtml = `
      <div class="alert alert-info py-2 px-3 mb-3 d-flex align-items-center justify-content-between flex-wrap gap-2 fw-semibold" style="font-size:0.98rem;">
        <div>
          <i class="bi bi-shield-check me-2"></i>
          <strong>VERIFICATION MODE ONLY:</strong> Scanning a fingerprint displays the corresponding employee profile for confirmation.
          <strong>Attendance is NOT recorded</strong> and biometric templates are never stored.
        </div>
        <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 fw-bold" style="font-size:0.84rem;">Read-Only Verification</span>
      </div>

      <div id="ft-status-box" class="p-3 rounded border mb-3 d-flex align-items-center justify-content-between flex-wrap gap-2" style="background:#f8fafc;">
        <div class="d-flex align-items-center gap-3">
          <div class="spinner-border spinner-border-sm text-primary" id="ft-spinner" role="status"></div>
          <div>
            <div class="fw-bold" id="ft-status-title" style="color:#0f285c;font-size:1.05rem;">Establishing Device Connection&hellip;</div>
            <div class="fw-semibold text-secondary" id="ft-status-msg" style="font-size:0.95rem;">Please wait while the biometric verification listener is initialized.</div>
          </div>
        </div>
        <span class="badge bg-light text-dark border fw-bold px-2 py-1" id="ft-timer" style="font-size:0.9rem;">0s</span>
      </div>

      <div id="ft-sim-bar" class="p-3 rounded border mb-3 d-none" style="background:#fffbeb;border-color:#fde68a !important;">
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <span class="fw-bold text-warning-emphasis" style="font-size:0.96rem;"><i class="bi bi-cpu me-1"></i>Simulate Verification (Mock Mode):</span>
          <select class="form-select fw-semibold" id="ft-sim-select" style="width:320px;">
            ${mappedEmps.map((e) => `<option value="${UI.esc(e.device_user_id)}">ID ${UI.esc(e.device_user_id)} — ${UI.esc(e.emp_code)} ${UI.esc(e.full_name)}</option>`).join('')}
            <option value="999">ID 999 — Unmapped Biometric Identifier</option>
          </select>
          <button type="button" class="btn btn-warning fw-bold px-3" id="btn-ft-simulate"><i class="bi bi-fingerprint me-1"></i>Execute Test Scan</button>
        </div>
      </div>

      <div id="ft-result-area" class="mb-3">
        <div class="p-4 text-center text-secondary border rounded bg-white">
          <i class="bi bi-fingerprint d-block mb-2 text-primary opacity-50" style="font-size:2.8rem;"></i>
          <div class="fw-bold" style="font-size:1.05rem;color:#0f285c;">Awaiting Biometric Verification</div>
          <div class="fw-semibold mt-1" style="font-size:0.95rem;">Employee identification details will be displayed immediately upon scanning.</div>
        </div>
      </div>

      <div>
        <h6 class="fw-bold text-uppercase mb-2" style="color:#0f285c;font-size:0.92rem;"><i class="bi bi-list-check me-1"></i>Verification Session Log</h6>
        <div class="table-responsive border rounded" style="max-height:190px;overflow-y:auto;">
          <table class="table table-modern mb-0">
            <thead>
              <tr><th>Timestamp</th><th>Device ID</th><th>Employee</th><th>Department / Shift</th><th>Status</th></tr>
            </thead>
            <tbody id="ft-history-body">
              <tr><td colspan="5" class="text-center text-muted py-3 fw-semibold">No verification scans recorded in this session.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    const modalEl = UI.showModal({
      title: 'Test Fingerprint — Live Employee Verification',
      size: 'modal-lg',
      bodyHtml,
      footerHtml: `<button type="button" class="btn btn-danger px-4" data-bs-dismiss="modal"><i class="bi bi-stop-circle me-1"></i> Stop &amp; Close</button>`
    });

    const renderResult = (payload) => {
      const area = modalEl.querySelector('#ft-result-area');
      const histBody = modalEl.querySelector('#ft-history-body');
      if (!area) return;

      const timeFmt = UI.fmtDateTime12(payload.punch_time);

      if (payload.matched && payload.employee) {
        const emp = payload.employee;
        const shiftText = emp.shift_name
          ? `${emp.shift_name}${emp.shift_start ? ` (${UI.fmtTime12(emp.shift_start)} – ${UI.fmtTime12(emp.shift_end)})` : ''}`
          : '-';
        area.innerHTML = `
          <div class="p-3 rounded border" style="background:#f0fdf4;border-color:#86efac !important;">
            <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
              <div class="d-flex align-items-center gap-2">
                <i class="bi bi-check-circle-fill text-success fs-3"></i>
                <div>
                  <h5 class="mb-0 fw-bold text-success">${UI.esc(emp.full_name)}</h5>
                  <div class="small text-muted">${UI.esc(emp.designation || '-')} &bull; ${UI.esc(emp.department || '-')}</div>
                </div>
              </div>
              <div class="text-end">
                <span class="badge bg-success">VERIFIED &bull; TEST ONLY</span>
                <div class="small text-muted mt-1"><i class="bi bi-clock me-1"></i>${UI.esc(timeFmt)}</div>
              </div>
            </div>
            <div class="row g-2 mt-2 pt-2 border-top border-success-subtle fw-semibold" style="font-size:0.98rem;">
              <div class="col-md-4"><strong>Employee ID:</strong> ${UI.esc(emp.emp_code)}</div>
              <div class="col-md-4"><strong>eSSL Device ID:</strong> <span class="badge bg-primary fw-bold">${UI.esc(payload.device_user_id)}</span></div>
              <div class="col-md-4"><strong>Status:</strong> ${emp.is_active ? '<span class="text-success fw-bold">Active</span>' : '<span class="text-danger fw-bold">Inactive</span>'}</div>
              <div class="col-md-6"><strong>Shift:</strong> ${UI.esc(shiftText)}</div>
              <div class="col-md-6"><strong>Boarding / Bus:</strong> ${UI.esc(emp.boarding_place || '-')}${emp.bus_no ? ` (${UI.esc(emp.bus_no)})` : ''}</div>
              <div class="col-md-6"><strong>Category / Type:</strong> ${UI.esc(emp.employment_type || 'Permanent')} &bull; ${UI.esc(emp.salary_type || 'monthly')}</div>
              <div class="col-md-6"><strong>Phone:</strong> ${UI.esc(emp.phone || '-')}</div>
            </div>
            <div class="text-success-emphasis mt-2 fw-bold" style="font-size:0.96rem;">
              <i class="bi bi-info-circle me-1"></i>Biometric identity confirmed. Attendance was <u>NOT</u> recorded during this verification test.
            </div>
          </div>
        `;
      } else {
        area.innerHTML = `
          <div class="p-3 rounded border" style="background:#fff7ed;border-color:#fdba74 !important;">
            <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
              <div class="d-flex align-items-center gap-2">
                <i class="bi bi-exclamation-triangle-fill text-warning fs-3"></i>
                <div>
                  <h5 class="mb-0 fw-bold" style="color:#9a3412;">Unmapped Biometric Identifier — User ID ${UI.esc(payload.device_user_id)}</h5>
                  <div class="fw-semibold text-dark mt-1" style="font-size:0.96rem;">The eSSL terminal detected a valid scan, but no employee profile is linked to <strong>eSSL Device ID = ${UI.esc(payload.device_user_id)}</strong>.</div>
                </div>
              </div>
              <div class="text-end fw-semibold text-muted" style="font-size:0.92rem;">${UI.esc(timeFmt)}</div>
            </div>
            <div class="mt-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div class="fw-bold" style="color:#9a3412;font-size:0.95rem;">Open <strong>Employees &rarr; Add / Edit Employee</strong> and assign <strong>${UI.esc(payload.device_user_id)}</strong> to <strong>eSSL Device ID</strong>.</div>
              <button type="button" class="btn btn-outline-warning text-dark fw-bold" id="btn-ft-go-emp"><i class="bi bi-people me-1"></i>Open Employees</button>
            </div>
          </div>
        `;
        const goEmp = area.querySelector('#btn-ft-go-emp');
        if (goEmp) {
          goEmp.addEventListener('click', () => {
            UI.hideModal();
            App.navigate('employees');
          });
        }
      }

      testHistory.unshift(payload);
      if (histBody) {
        histBody.innerHTML = testHistory.slice(0, 15).map((h) => `
          <tr>
            <td class="small text-nowrap">${UI.esc(UI.fmtTime12(h.punch_time))}</td>
            <td><span class="badge bg-light text-dark border">${UI.esc(h.device_user_id)}</span></td>
            <td>${h.matched && h.employee ? `<strong>${UI.esc(h.employee.emp_code)}</strong> — ${UI.esc(h.employee.full_name)}` : '<span class="text-danger fw-semibold">Not Linked</span>'}</td>
            <td class="small">${h.matched && h.employee ? `${UI.esc(h.employee.department)} &bull; ${UI.esc(h.employee.shift_name || '-')}` : '-'}</td>
            <td>${h.matched ? '<span class="status-badge st-present">Matched</span>' : '<span class="status-badge st-missing_punch">Unmapped</span>'}</td>
          </tr>
        `).join('');
      }
    };

    const cleanup = () => {
      if (elapsedTimer) { clearInterval(elapsedTimer); elapsedTimer = null; }
      if (unsubscribe) { unsubscribe(); unsubscribe = null; }
      API.call('stopFingerprintTest').catch(() => {});
    };

    modalEl.addEventListener('hidden.bs.modal', cleanup, { once: true });

    if (window.api && typeof window.api.onFingerprintTestEvent === 'function') {
      unsubscribe = window.api.onFingerprintTestEvent(renderResult);
    }

    elapsedTimer = setInterval(() => {
      seconds += 1;
      const t = modalEl.querySelector('#ft-timer');
      if (t) t.textContent = `${seconds}s`;
    }, 1000);

    try {
      const res = await API.call('startFingerprintTest');
      const titleEl = modalEl.querySelector('#ft-status-title');
      const msgEl = modalEl.querySelector('#ft-status-msg');
      const spinnerEl = modalEl.querySelector('#ft-spinner');
      const simBar = modalEl.querySelector('#ft-sim-bar');

      if (res.mock) {
        if (spinnerEl) spinnerEl.classList.add('d-none');
        if (titleEl) titleEl.textContent = 'Ready — Biometric Verification Simulator Active';
        if (msgEl) msgEl.textContent = res.message;
        if (simBar) simBar.classList.remove('d-none');

        const simBtn = modalEl.querySelector('#btn-ft-simulate');
        const simSel = modalEl.querySelector('#ft-sim-select');
        if (simBtn && simSel) {
          simBtn.addEventListener('click', async () => {
            try {
              const p = await API.call('simulateFingerprintTest', simSel.value);
              if (!unsubscribe) renderResult(p);
            } catch (err) { UI.toast(err.message, 'danger'); }
          });
        }
      } else {
        if (titleEl) titleEl.textContent = 'Active Verification Listener — Proceed to Scan Fingerprint';
        if (msgEl) msgEl.textContent = res.message;
      }
    } catch (err) {
      const titleEl = modalEl.querySelector('#ft-status-title');
      const msgEl = modalEl.querySelector('#ft-status-msg');
      const spinnerEl = modalEl.querySelector('#ft-spinner');
      const boxEl = modalEl.querySelector('#ft-status-box');
      if (spinnerEl) spinnerEl.classList.add('d-none');
      if (boxEl) boxEl.style.background = '#fef2f2';
      if (titleEl) { titleEl.textContent = 'Could Not Start Live Test'; titleEl.style.color = '#991b1b'; }
      if (msgEl) msgEl.textContent = err.message;
    }
  }
});
