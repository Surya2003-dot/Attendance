'use strict';

window.UI = (() => {
  let modalInstance = null;

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function currentMonth() {
    return today().slice(0, 7);
  }

  function fmtHours(minutes) {
    const total = Math.max(0, Math.round(Number(minutes || 0)));
    if (total === 0) return '0m';
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function fmtHoursDec(hours) {
    return fmtHours(Math.round(Number(hours || 0) * 60));
  }

  function fmtMoney(val, symbol = '₹') {
    const n = Number(val || 0);
    return `${symbol}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function fmtTime12(timeStr) {
    if (!timeStr) return '-';
    const s = String(timeStr).trim();
    const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return s;
    let h = Number(m[1]);
    const min = m[2];
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, '0')}:${min} ${ampm}`;
  }

  function fmtTimeShort(dtStr) {
    if (!dtStr) return '-';
    const s = String(dtStr).trim();
    const m = s.match(/(\d{1,2}):(\d{2})/);
    if (!m) return '-';
    return fmtTime12(`${m[1]}:${m[2]}`);
  }

  function fmtDateTime12(dtStr) {
    if (!dtStr) return '-';
    const s = String(dtStr).trim();
    const m = s.match(/^(\d{4}-\d{2}-\d{2})[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return s;
    let h = Number(m[2]);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    const sec = m[4] ? `:${m[4]}` : '';
    return `${m[1]} ${String(h).padStart(2, '0')}:${m[3]}${sec} ${ampm}`;
  }

  function fmtShiftRange(rangeStr) {
    if (!rangeStr) return '-';
    const m = String(rangeStr).match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!m) return String(rangeStr);
    return `${fmtTime12(m[1])} – ${fmtTime12(m[2])}`;
  }

  function statusBadge(status) {
    const s = String(status || 'absent');
    const label = s.replace(/_/g, ' ');
    return `<span class="status-badge st-${esc(s)}">${esc(label)}</span>`;
  }

  function toast(message, variant = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const bgMap = {
      success: 'text-bg-success',
      danger: 'text-bg-danger',
      warning: 'text-bg-warning',
      info: 'text-bg-primary'
    };
    const el = document.createElement('div');
    el.className = `toast align-items-center border-0 ${bgMap[variant] || 'text-bg-dark'}`;
    el.setAttribute('role', 'alert');
    el.innerHTML = `
      <div class="d-flex">
        <div class="toast-body small fw-medium">${esc(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    `;
    container.appendChild(el);
    const t = new bootstrap.Toast(el, { delay: 3800 });
    t.show();
    el.addEventListener('hidden.bs.toast', () => el.remove());
  }

  function showModal({ title, bodyHtml, footerHtml = '', size = 'modal-lg' }) {
    const modalEl = document.getElementById('appModal');
    const dialogEl = document.getElementById('appModalDialog');
    dialogEl.className = `modal-dialog modal-dialog-centered ${size}`;
    document.getElementById('appModalTitle').textContent = title;
    document.getElementById('appModalBody').innerHTML = bodyHtml;
    document.getElementById('appModalFooter').innerHTML = footerHtml;
    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(modalEl);
    }
    modalInstance.show();
    return modalEl;
  }

  function hideModal() {
    if (modalInstance) modalInstance.hide();
  }

  function dayNames() {
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  }

  function formatWeeklyOff(arr) {
    if (!Array.isArray(arr) || !arr.length) return 'None';
    const names = dayNames();
    return arr.map((d) => names[Number(d)] || d).join(', ');
  }

  return {
    esc,
    today,
    currentMonth,
    fmtHours,
    fmtHoursDec,
    fmtMoney,
    fmtTime12,
    fmtTimeShort,
    fmtDateTime12,
    fmtShiftRange,
    statusBadge,
    toast,
    showModal,
    hideModal,
    dayNames,
    formatWeeklyOff
  };
})();
