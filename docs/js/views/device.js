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
