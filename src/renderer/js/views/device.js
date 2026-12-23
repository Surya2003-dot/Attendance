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
            <h6 class="mb-0 fw-bold" style="color:#0f285c;"><i class="bi bi-fingerprint text-primary me-2"></i>Complete Step-by-Step Guide: Add Employee Fingerprint &amp; Connect to Software</h6>
            <div class="small text-muted">Follow these 5 simple steps to enroll an employee's finger on the eSSL machine and link it to SURYA CODE Attendance &amp; Payroll.</div>
          </div>
          <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1"><i class="bi bi-shield-check me-1"></i>Fingerprints stay safely on the eSSL machine</span>
        </div>
        <div class="p-3">
          <div class="p-2 px-3 rounded border mb-3 small" style="background:#eff6ff;border-color:#bfdbfe !important;">
            <strong><i class="bi bi-lightbulb-fill text-warning me-1"></i>How Linking Works (Simple Rule):</strong>
            You do <u>not</u> scan fingerprints on your computer. The eSSL machine checks the finger and sends the <strong>User ID + Date/Time</strong> to this software. Just match the two IDs:
            <span class="ms-2 badge bg-white text-dark border">eSSL Machine User ID: <strong>105</strong></span>
            <i class="bi bi-arrow-left-right mx-1 text-primary"></i>
            <span class="badge bg-white text-dark border">Software &ldquo;eSSL Device ID&rdquo;: <strong>105</strong></span>
          </div>

          <div class="row g-3">
            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <span class="badge bg-primary rounded-pill">Step 1</span>
                  <strong style="color:#0f285c;">Add Finger on eSSL Machine</strong>
                </div>
                <ol class="small text-muted ps-3 mb-0" style="line-height:1.65;">
                  <li>Press <strong>M/OK</strong> on the eSSL machine keypad.</li>
                  <li>Go to <strong>User Mgt &rarr; New User</strong>.</li>
                  <li>Set a unique <strong>User ID</strong> (e.g. <code>105</code>) and write it down.</li>
                  <li>Enter the employee&rsquo;s <strong>Name</strong>.</li>
                  <li>Select <strong>Fingerprint</strong> &rarr; ask employee to press the same finger <strong>3 times</strong> until saved.</li>
                  <li><em>Tip:</em> Also register a second backup finger (right &amp; left index).</li>
                  <li>Press <strong>ESC</strong> to return to the home screen.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <span class="badge bg-primary rounded-pill">Step 2</span>
                  <strong style="color:#0f285c;">Connect Machine to LAN</strong>
                </div>
                <ol class="small text-muted ps-3 mb-0" style="line-height:1.65;">
                  <li>Plug a <strong>LAN (Ethernet) cable</strong> from the eSSL machine into the <strong>same Wi-Fi router / switch</strong> as this PC.</li>
                  <li>On the machine: <strong>M/OK &rarr; Comm. &rarr; Ethernet</strong>.</li>
                  <li>Set a fixed <strong>IP Address</strong> (e.g. <code>192.168.1.201</code>) with DHCP <strong>OFF</strong>.</li>
                  <li>Subnet Mask: <code>255.255.255.0</code>.</li>
                  <li>Gateway: your router IP (usually <code>192.168.1.1</code>).</li>
                  <li>Port: <code>4370</code> &bull; Go to <strong>Comm. &rarr; PC Connection</strong> &rarr; note <strong>Comm Key</strong> (default <code>0</code>).</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <span class="badge bg-primary rounded-pill">Step 3</span>
                  <strong style="color:#0f285c;">Connect Software to Machine</strong>
                </div>
                <ol class="small text-muted ps-3 mb-0" style="line-height:1.65;">
                  <li>In <strong>LAN Connection Settings</strong> above, turn <strong>OFF</strong> <em>Mock Device Mode</em>.</li>
                  <li>Enter the exact <strong>Device IP</strong> (e.g. <code>192.168.1.201</code>).</li>
                  <li>Set <strong>TCP Port</strong> to <code>4370</code> and match <strong>Comm Key</strong> (usually <code>0</code>).</li>
                  <li>Click <strong>Save Settings</strong>.</li>
                  <li>Click <strong>Test Connection</strong> and confirm you get a green <strong>Connected</strong> message.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white d-flex flex-column justify-content-between">
                <div>
                  <div class="d-flex align-items-center gap-2 mb-2">
                    <span class="badge bg-success rounded-pill">Step 4</span>
                    <strong style="color:#0f285c;">Link Finger ID to Employee</strong>
                  </div>
                  <ol class="small text-muted ps-3 mb-2" style="line-height:1.65;">
                    <li>Open the <strong>Employees</strong> page from the left menu.</li>
                    <li>Click <strong>+ Add Employee</strong> (or <strong>Edit</strong> an existing employee).</li>
                    <li>Type the <strong>exact same User ID</strong> from Step 1 (e.g. <code>105</code>) into the <strong>eSSL Device ID</strong> box.</li>
                    <li>Fill Name, Shift, Salary &amp; Boarding Point, then click <strong>Save Employee</strong>.</li>
                  </ol>
                </div>
                <div>
                  <button type="button" class="btn btn-sm btn-outline-success" id="btn-guide-go-employees"><i class="bi bi-people me-1"></i> Open Employees Page</button>
                </div>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100 bg-white">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <span class="badge bg-success rounded-pill">Step 5</span>
                  <strong style="color:#0f285c;">Verify Punch &amp; Sync Attendance</strong>
                </div>
                <ol class="small text-muted ps-3 mb-0" style="line-height:1.65;">
                  <li>Ask the employee to scan their finger once on the eSSL machine (listen for &ldquo;Thank You&rdquo;).</li>
                  <li>Come back here and click <strong>Sync Punches Now</strong> (or keep <strong>Auto-sync</strong> ON every 5 min).</li>
                  <li>Open <strong>Attendance</strong> &mdash; the punch time appears under the employee automatically!</li>
                  <li><em>Already punched before mapping?</em> A banner on <strong>Employees</strong> lists unmapped IDs; once you add that ID, old punches link automatically.</li>
                </ol>
              </div>
            </div>

            <div class="col-md-6 col-xl-4">
              <div class="p-3 rounded border h-100" style="background:#fffbeb;border-color:#fde68a !important;">
                <div class="d-flex align-items-center gap-2 mb-2">
                  <span class="badge bg-warning text-dark rounded-pill">Help</span>
                  <strong style="color:#92400e;">No LAN / Troubleshooting</strong>
                </div>
                <ul class="small text-muted ps-3 mb-0" style="line-height:1.65;">
                  <li><strong>Can&rsquo;t connect?</strong> Run <code>ping 192.168.1.201</code> in Windows Command Prompt to verify the cable &amp; IP.</li>
                  <li><strong>Comm Key error?</strong> Set Comm Key to <code>0</code> on the machine (if on a private office LAN) or use USB import.</li>
                  <li><strong>USB method (no cable):</strong> Insert pen drive into eSSL &rarr; <em>M/OK &rarr; USB Manager &rarr; Download &rarr; AttLog</em> &rarr; click <strong>Import .dat / .csv File</strong> above.</li>
                  <li><strong>Safe &amp; Non-Destructive:</strong> Syncing skips duplicates and <strong>never</strong> deletes logs or fingerprints from the machine.</li>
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
  }
});
