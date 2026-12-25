'use strict';

/**
 * Browser-only adapter that mimics Electron's preload window.api bridge
 * so the exact SURYA CODE UI runs interactively on GitHub Pages for HR demos.
 * All edits happen safely in memory for the current browser session.
 */
(function () {
  const DATA = window.DEMO_DATA || {};
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const ok = (data) => Promise.resolve({ ok: true, data: clone(data) });
  const fail = (msg) => Promise.resolve({ ok: false, error: msg });

  let sessionUser = null;
  try {
    const saved = sessionStorage.getItem('sc_demo_user');
    if (saved) sessionUser = JSON.parse(saved);
  } catch (_e) { /* ignore */ }

  const state = {
    company: clone(DATA.company || { name: 'SURYA CODE', website: 'suryacode.com', email: 'suryacode26@gmail.com', currencySymbol: '₹' }),
    settings: clone(DATA.settings || {}),
    users: clone(DATA.users || []),
    departments: clone(DATA.departments || []),
    designations: clone(DATA.designations || []),
    boardingPlaces: clone(DATA.boardingPlaces || []),
    shifts: clone(DATA.shifts || []),
    employees: clone(DATA.employees || []),
    employeeProfiles: clone(DATA.employeeProfiles || {}),
    holidays: clone(DATA.holidays || []),
    leaves: clone(DATA.leaves || []),
    gatePasses: clone(DATA.gatePasses || []),
    auditLogs: clone(DATA.auditLogs || []),
    unmappedUsers: clone(DATA.unmappedUsers || []),
    deviceInfo: clone(DATA.deviceInfo || { config: {}, library: {}, logs: [] }),
    dashboardStats: clone(DATA.dashboardStats || { totalEmployees: 0, present: 0, absent: 0, late: 0, inside: 0, missing: 0, insideList: [], missingList: [], lateList: [], deptBreakdown: [], categoryStats: [], upcomingHolidays: [], lastSync: null }),
    dailyAttendanceByDate: clone(DATA.dailyAttendanceByDate || {}),
    payrollRuns: clone(DATA.payrollRuns || {}),
    reports: clone(DATA.reports || {}),
    inventoryProducts: clone(DATA.inventoryProducts || []),
    inventoryCategories: clone(DATA.inventoryCategories || ['Raw Material', 'Finished Goods', 'Spare Parts', 'Consumables', 'Packaging', 'Tools']),
    inventoryCategoryItems: clone(DATA.inventoryCategoryItems || []),
    inventoryMovements: clone(DATA.inventoryMovements || []),
    nextId: 9000
  };

  function newId() {
    state.nextId += 1;
    return state.nextId;
  }

  function downloadCsv(filename, report) {
    if (!report || !Array.isArray(report.columns)) return;
    const escCsv = (val) => {
      const s = val == null ? '' : String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = report.columns.map((c) => escCsv(c.label)).join(',');
    const rows = (report.rows || []).map((r) => report.columns.map((c) => escCsv(r[c.key])).join(','));
    const csv = [headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openPrintWindow(title, bodyHtml) {
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
      <style>
        body { font-family: Segoe UI, Arial, sans-serif; color: #0f172a; padding: 24px; font-size: 12px; }
        h2 { margin: 0 0 4px; color: #0f285c; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #162c5b; color: #fff; font-size: 11px; }
        .num { text-align: right; }
        @media print { button { display: none; } }
      </style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f285c;padding-bottom:8px;">
        <div><h2>${state.company.name} — ${title}</h2><div style="color:#64748b;font-size:11px;">${state.company.website} &bull; ${state.company.email} (Demo Preview)</div></div>
        <button onclick="window.print()" style="padding:6px 14px;cursor:pointer;">Print A4</button>
      </div>
      ${bodyHtml}
    </body></html>`);
    win.document.close();
  }

  function buildReportHtmlTable(report) {
    const ths = (report.columns || []).map((c) => `<th class="${c.align === 'right' ? 'num' : ''}">${c.label}</th>`).join('');
    const trs = (report.rows || []).map((r) => `<tr>${(report.columns || []).map((c) => `<td class="${c.align === 'right' ? 'num' : ''}">${r[c.key] == null ? '' : r[c.key]}</td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
  }

  function matchesBoarding(bp, filterVal) {
    if (!filterVal || filterVal === 'all') return true;
    const clean = String(bp || '').trim();
    if (filterVal === '__none__') return clean === '';
    return clean.toLowerCase() === String(filterVal).trim().toLowerCase();
  }

  function getBoardingPlacesList() {
    const fromMaster = state.boardingPlaces.map((b) => String(b.name || '').trim()).filter(Boolean);
    const fromEmps = state.employees.map((e) => String(e.boarding_place || '').trim()).filter(Boolean);
    return [...new Set([...fromMaster, ...fromEmps])].sort();
  }

  function getOrComputeDaily(date) {
    if (state.dailyAttendanceByDate[date]) return state.dailyAttendanceByDate[date];
    // Fallback to latest available date if outside Oct-Dec range
    const dates = Object.keys(state.dailyAttendanceByDate).sort();
    return dates.length ? state.dailyAttendanceByDate[dates[dates.length - 1]] : [];
  }

  function getReportData(type, params = {}) {
    const bucket = state.reports[type] || {};
    let base;
    if (type === 'daily') {
      const key = params.date || DATA.today;
      base = bucket[key] || Object.values(bucket)[0] || { title: 'Daily Attendance Report', subtitle: key, columns: [], rows: [] };
    } else {
      const key = params.month || DATA.defaultMonth || '2026-12';
      base = bucket[key] || Object.values(bucket)[0] || { title: type, subtitle: key, columns: [], rows: [] };
    }
    if (!params.boardingPlace || params.boardingPlace === 'all') return base;
    const filteredRows = (base.rows || []).filter((r) => {
      const bp = r.boarding_place === '-' ? '' : r.boarding_place;
      return matchesBoarding(bp, params.boardingPlace);
    });
    return { ...base, rows: filteredRows };
  }

  function getPayslipData(month, employeeId) {
    const runPack = state.payrollRuns[month] || state.payrollRuns['2026-12'];
    if (!runPack || !runPack.run) throw new Error(`No payroll generated for ${month}.`);
    const item = (runPack.items || []).find((i) => Number(i.employee_id) === Number(employeeId));
    if (!item) throw new Error('Employee not found in this payroll month.');
    const adjustments = (runPack.adjustments || []).filter((a) => Number(a.employee_id) === Number(employeeId));
    return { company: state.company, run: runPack.run, item, adjustments };
  }

  window.api = Object.freeze({
    // Auth
    login: (username, password) => {
      const u = String(username || '').trim().toLowerCase();
      if (u === 'admin' && password === 'admin123') {
        sessionUser = { id: 1, username: 'admin', full_name: 'SURYA CODE Administrator', role: 'admin' };
      } else if (u === 'staff' && password === 'staff123') {
        sessionUser = { id: 2, username: 'staff', full_name: 'HR Staff Member', role: 'staff' };
      } else {
        return fail('Invalid username or password. Try admin / admin123 or staff / staff123.');
      }
      try { sessionStorage.setItem('sc_demo_user', JSON.stringify(sessionUser)); } catch (_e) { /* ignore */ }
      return ok({ user: sessionUser, company: state.company });
    },
    logout: () => {
      sessionUser = null;
      try { sessionStorage.removeItem('sc_demo_user'); } catch (_e) { /* ignore */ }
      return ok(true);
    },
    me: () => ok({ user: sessionUser, company: state.company }),

    // Users
    listUsers: () => ok(state.users),
    saveUser: (data) => {
      if (data.id) {
        const idx = state.users.findIndex((u) => Number(u.id) === Number(data.id));
        if (idx >= 0) state.users[idx] = { ...state.users[idx], ...data };
      } else {
        state.users.push({ id: newId(), username: data.username, full_name: data.full_name, role: data.role || 'staff', is_active: 1, created_at: new Date().toISOString().slice(0, 19).replace('T', ' ') });
      }
      return ok({ demo: true });
    },

    // Dashboard
    getDashboardStats: (date, boardingPlace = 'all') => {
      const targetDate = date || DATA.today;
      const base = (!date || date === DATA.today || !state.dailyAttendanceByDate[date])
        ? state.dashboardStats
        : state.dashboardStats;
      if (!boardingPlace || boardingPlace === 'all') {
        if (!date || date === DATA.today || !state.dailyAttendanceByDate[date]) {
          return ok({ ...base, boardingPlaces: getBoardingPlacesList() });
        }
      }
      const rows = getOrComputeDaily(targetDate).filter((r) => matchesBoarding(r.boarding_place, boardingPlace));
      const insideList = rows.filter((r) => r.is_currently_inside || (r.first_in && !r.last_out));
      const missingList = rows.filter((r) => r.status === 'missing_punch');
      const lateList = rows.filter((r) => Number(r.late_minutes || 0) > 0);
      const totalActive = state.employees.filter((e) => e.is_active && matchesBoarding(e.boarding_place, boardingPlace)).length;
      return ok({
        ...base,
        date: targetDate,
        boardingPlaces: getBoardingPlacesList(),
        totalActive,
        present: rows.filter((r) => r.status === 'present' || r.status === 'late' || r.status === 'missing_punch').length,
        absent: rows.filter((r) => r.status === 'absent').length,
        late: lateList.length,
        currentlyInside: insideList.length,
        missingPunch: missingList.length,
        onLeaveOrHoliday: rows.filter((r) => r.status === 'holiday' || r.status === 'paid_leave' || r.status === 'unpaid_leave').length,
        insideList: insideList.slice(0, 12),
        missingList: missingList.slice(0, 12),
        lateList: lateList.slice(0, 12)
      });
    },

    // Employees
    listEmployees: (opts = {}) => {
      const q = String(opts.search || '').trim().toLowerCase();
      const rows = state.employees.filter((e) => {
        if (!opts.includeInactive && !e.is_active) return false;
        if (opts.department && opts.department !== 'all' && e.department !== opts.department) return false;
        if (!matchesBoarding(e.boarding_place, opts.boardingPlace)) return false;
        if (q) {
          const hay = `${e.emp_code} ${e.full_name} ${e.device_user_id || ''} ${e.department} ${e.designation} ${e.boarding_place || ''} ${e.bus_no || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return ok(rows);
    },
    getDepartments: () => ok([...new Set(state.employees.map((e) => e.department).filter(Boolean))].sort()),
    getBoardingPlaces: () => ok(getBoardingPlacesList()),
    listDepartments: () => ok(state.departments),
    addDepartment: (name) => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return fail('Department name is required.');
      if (!state.departments.some((d) => d.name.toLowerCase() === trimmed.toLowerCase())) {
        state.departments.push({ id: newId(), name: trimmed });
      }
      return ok({ added: true });
    },
    deleteDepartment: (id) => {
      state.departments = state.departments.filter((d) => Number(d.id) !== Number(id));
      return ok({ deleted: true });
    },
    listDesignations: () => ok(state.designations),
    addDesignation: (name) => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return fail('Designation name is required.');
      if (!state.designations.some((d) => d.name.toLowerCase() === trimmed.toLowerCase())) {
        state.designations.push({ id: newId(), name: trimmed });
      }
      return ok({ added: true });
    },
    deleteDesignation: (id) => {
      state.designations = state.designations.filter((d) => Number(d.id) !== Number(id));
      return ok({ deleted: true });
    },
    listBoardingPlaces: () => ok(state.boardingPlaces.map((b) => ({
      ...b,
      emp_count: state.employees.filter((e) => String(e.boarding_place || '').trim().toLowerCase() === String(b.name).toLowerCase()).length
    }))),
    addBoardingPlace: (name) => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return fail('Boarding place name is required.');
      if (state.boardingPlaces.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())) {
        return fail(`Boarding place "${trimmed}" already exists.`);
      }
      const item = { id: newId(), name: trimmed, emp_count: 0 };
      state.boardingPlaces.push(item);
      state.boardingPlaces.sort((a, b) => a.name.localeCompare(b.name));
      return ok(item);
    },
    deleteBoardingPlace: (id) => {
      const row = state.boardingPlaces.find((b) => Number(b.id) === Number(id));
      if (!row) return fail('Boarding place not found.');
      const used = state.employees.filter((e) => String(e.boarding_place || '').trim().toLowerCase() === String(row.name).toLowerCase()).length;
      if (used > 0) return fail(`Cannot delete "${row.name}": ${used} employee(s) are assigned to it.`);
      state.boardingPlaces = state.boardingPlaces.filter((b) => Number(b.id) !== Number(id));
      return ok({ deleted: true });
    },
    saveEmployee: (data) => {
      const shift = state.shifts.find((s) => Number(s.id) === Number(data.shift_id));
      if (data.id) {
        const idx = state.employees.findIndex((e) => Number(e.id) === Number(data.id));
        if (idx >= 0) {
          state.employees[idx] = { ...state.employees[idx], ...data, shift_name: shift ? shift.name : state.employees[idx].shift_name, shift_is_overnight: shift ? shift.is_overnight : 0 };
        }
        return ok({ updated: true });
      }
      const emp = { ...data, id: newId(), is_active: data.is_active === false || data.is_active === 0 ? 0 : 1, shift_name: shift ? shift.name : 'General Shift', shift_is_overnight: shift ? shift.is_overnight : 0 };
      state.employees.push(emp);
      state.employeeProfiles[emp.id] = { employee: emp, summary: { present: 0, absent: 0, late: 0, missing: 0, workedHours: 0, otHours: 0 }, recentAttendance: [], shiftHistory: [], leaves: [], gatePasses: [], payrollHistory: [] };
      return ok({ created: true, id: emp.id });
    },
    getEmployeeProfile: (id) => {
      const prof = state.employeeProfiles[id];
      if (!prof) return fail('Employee profile not found.');
      return ok(prof);
    },
    toggleEmployeeActive: (id, isActive) => {
      const emp = state.employees.find((e) => Number(e.id) === Number(id));
      if (emp) emp.is_active = isActive ? 1 : 0;
      return ok({ updated: true });
    },
    seedDemoEmployees: () => ok({ skipped: true, message: '30 demo employees are already loaded in this browser demo.' }),
    bulkAssignShift: (employeeIds, shiftId) => {
      const shift = state.shifts.find((s) => Number(s.id) === Number(shiftId));
      let updated = 0;
      for (const id of employeeIds || []) {
        const emp = state.employees.find((e) => Number(e.id) === Number(id));
        if (emp && shift) {
          emp.shift_id = shift.id;
          emp.shift_name = shift.name;
          emp.shift_is_overnight = shift.is_overnight;
          updated += 1;
        }
      }
      return ok({ updated });
    },
    importEmployeesCsv: () => ok({ canceled: true }),

    // Gate Passes
    listGatePasses: (opts = {}) => {
      const list = state.gatePasses.filter((g) => {
        if (opts.month && !String(g.pass_date || '').startsWith(opts.month)) return false;
        if (!matchesBoarding(g.boarding_place, opts.boardingPlace)) return false;
        return true;
      });
      return ok(list);
    },
    saveGatePass: (data) => {
      const emp = state.employees.find((e) => Number(e.id) === Number(data.employee_id)) || {};
      state.gatePasses.unshift({ id: newId(), ...data, emp_code: emp.emp_code || '', full_name: emp.full_name || '' });
      return ok({ saved: true });
    },
    deleteGatePass: (id) => {
      state.gatePasses = state.gatePasses.filter((g) => Number(g.id) !== Number(id));
      return ok({ deleted: true });
    },

    // Shifts
    listShifts: (opts = {}) => ok(state.shifts.filter((s) => opts.includeInactive || s.is_active)),
    saveShift: (data) => {
      const weeklyArr = Array.isArray(data.weekly_off_days) ? data.weekly_off_days : [0];
      const payload = { ...data, weekly_off_array: weeklyArr, weekly_off_days: JSON.stringify(weeklyArr), is_active: 1 };
      if (data.id) {
        const idx = state.shifts.findIndex((s) => Number(s.id) === Number(data.id));
        if (idx >= 0) state.shifts[idx] = { ...state.shifts[idx], ...payload };
      } else {
        state.shifts.push({ id: newId(), ...payload });
      }
      return ok({ saved: true });
    },
    deleteShift: (id) => {
      state.shifts = state.shifts.filter((s) => Number(s.id) !== Number(id));
      return ok({ deleted: true });
    },

    // Holidays & Leaves
    listHolidays: (year) => ok(state.holidays.filter((h) => !year || String(h.holiday_date).startsWith(String(year)))),
    saveHoliday: (data) => {
      state.holidays.push({ id: newId(), ...data });
      return ok({ saved: true });
    },
    deleteHoliday: (id) => {
      state.holidays = state.holidays.filter((h) => Number(h.id) !== Number(id));
      return ok({ deleted: true });
    },
    listLeaves: (opts = {}) => ok(state.leaves.filter((l) => {
      if (opts.month && !String(l.start_date || l.leave_date || '').startsWith(opts.month)) return false;
      if (!matchesBoarding(l.boarding_place, opts.boardingPlace)) return false;
      return true;
    })),
    saveLeave: (data) => {
      const emp = state.employees.find((e) => Number(e.id) === Number(data.employee_id)) || {};
      state.leaves.unshift({ id: newId(), ...data, emp_code: emp.emp_code || '', full_name: emp.full_name || '' });
      return ok({ saved: true });
    },
    deleteLeave: (id) => {
      state.leaves = state.leaves.filter((l) => Number(l.id) !== Number(id));
      return ok({ deleted: true });
    },

    // Attendance
    getDailyAttendance: (opts = {}) => {
      const date = opts.date || DATA.today;
      let rows = getOrComputeDaily(date);
      if (opts.department && opts.department !== 'all') rows = rows.filter((r) => r.department === opts.department);
      if (opts.boardingPlace && opts.boardingPlace !== 'all') rows = rows.filter((r) => matchesBoarding(r.boarding_place, opts.boardingPlace));
      if (opts.onlyMissing || opts.missingOnly) rows = rows.filter((r) => r.status === 'missing_punch');
      return ok(rows);
    },
    getAttendanceDetail: (employeeId, workDate) => {
      const rows = getOrComputeDaily(workDate);
      const day = rows.find((r) => Number(r.employee_id) === Number(employeeId)) || null;
      return ok({ day, punches: day && day.pairs ? day.pairs.flatMap((p, i) => [
        p.in ? { id: i * 2 + 1, punch_time: p.in, direction: 'IN', source: p.manual ? 'manual' : 'device' } : null,
        p.out ? { id: i * 2 + 2, punch_time: p.out, direction: 'OUT', source: p.manual ? 'manual' : 'device' } : null
      ].filter(Boolean)) : [] });
    },
    addManualPunch: () => fail('Browser demo is read-only for punch recalculation. Use the Windows desktop app to edit punches and recalculate SQLite logs.'),
    deletePunch: () => fail('Browser demo is read-only for punch recalculation. Use the Windows desktop app to edit punches.'),
    getAuditLogs: () => ok(state.auditLogs),
    getUnmappedDeviceUsers: () => ok(state.unmappedUsers),

    // Device
    getDeviceInfo: () => ok(state.deviceInfo),
    saveDeviceConfig: (cfg) => {
      state.deviceInfo.config = { ...state.deviceInfo.config, ...cfg };
      return ok(state.deviceInfo.config);
    },
    testDeviceConnection: () => ok({ connected: true, mockMode: true, message: 'Demo Preview: Mock eSSL device reachable (LAN TCP 4370 runs in the desktop app).' }),
    syncDevice: () => {
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      state.deviceInfo.logs.unshift({
        id: newId(), sync_type: 'manual', status: 'success',
        total_read: 42, inserted_count: 0, duplicate_count: 42, unmapped_count: 0,
        message: 'Demo sync complete (42 duplicates skipped, device logs untouched).',
        finished_at: nowStr
      });
      return ok({ ok: true, totalRead: 42, inserted: 0, duplicates: 42, unmapped: 0, message: 'Demo sync complete (mock device).' });
    },
    importAttendanceFile: () => ok({ canceled: true }),
    importSampleFile: () => ok({ totalRead: 12, inserted: 0, duplicates: 12, unmapped: 0, message: 'Sample file previewed (no duplicate punches inserted).' }),
    startFingerprintTest: () => ok({
      ok: true,
      mock: true,
      message: 'Browser Demo Simulator active. Pick any employee (or ID 999) below to simulate a fingerprint scan — attendance is NOT marked.'
    }),
    stopFingerprintTest: () => ok({ stopped: true }),
    simulateFingerprintTest: (deviceUserId) => {
      const uid = String(deviceUserId || '').trim();
      const emp = state.employees.find((e) => String(e.device_user_id || '') === uid) || null;
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const payload = { ok: true, device_user_id: uid, punch_time: ts, mock: true, matched: Boolean(emp), employee: emp };
      (window.__scFingerListeners || []).forEach((fn) => { try { fn(payload); } catch (_e) { /* ignore */ } });
      return ok(payload);
    },

    // Payroll
    listPayrollRuns: () => ok(Object.values(state.payrollRuns).map((p) => p.run).filter(Boolean)),
    getPayrollRun: (month) => ok(state.payrollRuns[month] || { run: null, items: [], adjustments: [] }),
    generatePayroll: (month) => {
      if (state.payrollRuns[month] && state.payrollRuns[month].run && state.payrollRuns[month].run.status === 'locked') {
        return fail(`Payroll for ${month} is locked and cannot be modified.`);
      }
      if (state.payrollRuns[month] && state.payrollRuns[month].run) {
        return ok(state.payrollRuns[month]);
      }
      return fail(`Demo snapshot includes Oct 2026 (Locked), Nov 2026 (Locked), and Dec 2026 (Draft). Switch the month picker to view them.`);
    },
    lockPayroll: (month) => fail(`Demo protection: locking ${month} is disabled in the public web preview. Download the desktop app for live payroll locking.`),
    addAdjustment: (data) => {
      const pack = state.payrollRuns[data.payroll_month];
      if (!pack || !pack.run) return fail('Select Oct, Nov, or Dec 2026.');
      if (pack.run.status === 'locked') return fail('Cannot edit a locked payroll month.');
      const emp = state.employees.find((e) => Number(e.id) === Number(data.employee_id)) || {};
      const adj = {
        id: newId(),
        payroll_month: data.payroll_month,
        employee_id: Number(data.employee_id),
        adj_type: data.adj_type,
        title: data.title,
        amount: Number(data.amount),
        notes: data.notes || '',
        emp_code: emp.emp_code || '',
        full_name: emp.full_name || ''
      };
      pack.adjustments.unshift(adj);
      return ok(adj);
    },
    deleteAdjustment: (id) => {
      for (const pack of Object.values(state.payrollRuns)) {
        if (pack.run && pack.run.status !== 'locked') {
          pack.adjustments = (pack.adjustments || []).filter((a) => Number(a.id) !== Number(id));
        }
      }
      return ok({ deleted: true });
    },

    // Reports & Exports
    getReport: (type, params) => ok(getReportData(type, params)),
    getPayslip: (month, employeeId) => {
      try {
        return ok(getPayslipData(month, employeeId));
      } catch (err) {
        return fail(err.message);
      }
    },
    exportReportExcel: (type, params) => {
      const report = getReportData(type, params);
      const name = `SURYA-CODE-${type}-${(params && (params.month || params.date)) || 'demo'}.csv`;
      downloadCsv(name, report);
      return ok({ canceled: false, path: `${name} (CSV downloaded for browser demo)` });
    },
    exportReportPdf: (type, params) => {
      const report = getReportData(type, params);
      openPrintWindow(`${report.title} (${report.subtitle || ''})`, buildReportHtmlTable(report));
      return ok({ canceled: false, path: 'Opened Print / Save as PDF window' });
    },
    printReport: (type, params) => {
      const report = getReportData(type, params);
      openPrintWindow(`${report.title} (${report.subtitle || ''})`, buildReportHtmlTable(report));
      return ok({ printed: true });
    },
    exportPayslipPdf: (month, employeeId) => {
      const p = getPayslipData(month, employeeId);
      const emp = p.item.emp_snapshot || {};
      const cur = state.company.currencySymbol;
      openPrintWindow(`Payslip - ${emp.emp_code} (${month})`, `
        <p><strong>Employee:</strong> ${emp.emp_code} — ${emp.full_name} &nbsp;|&nbsp; <strong>Dept:</strong> ${emp.department} &nbsp;|&nbsp; <strong>Payable Hours:</strong> ${p.item.payable_hours}h</p>
        <table>
          <tr><th>Gross Earnings</th><th class="num">${cur}${Number(p.item.gross_pay).toFixed(2)}</th></tr>
          <tr><td>Regular + Holiday/Leave Pay</td><td class="num">${cur}${Number(p.item.regular_pay + p.item.paid_leave_holiday_pay).toFixed(2)}</td></tr>
          <tr><td>Overtime Pay</td><td class="num">${cur}${Number(p.item.overtime_pay).toFixed(2)}</td></tr>
          <tr><td>PF / ESI / PT / Advances / Deductions</td><td class="num">-${cur}${Number(p.item.pf_employee + p.item.esi_employee + p.item.pt_amount + p.item.advances_total + p.item.deductions_total).toFixed(2)}</td></tr>
          <tr><th>Net Salary Payable</th><th class="num">${cur}${Number(p.item.net_pay).toFixed(2)}</th></tr>
        </table>
      `);
      return ok({ canceled: false, path: 'Opened Print / Save as PDF window' });
    },
    printPayslip: (month, employeeId) => window.api.exportPayslipPdf(month, employeeId),

    // Settings & Backup
    getSettings: () => ok(state.settings),
    saveSettings: (updates) => {
      state.settings = { ...state.settings, ...updates };
      return ok(state.settings);
    },
    backupDatabase: () => fail('SQLite backup (.db) is only available in the Windows desktop app.'),
    restoreDatabase: () => fail('SQLite restore (.db) is only available in the Windows desktop app.'),

    // Inventory & Stock Maintenance
    getInventoryCategories: () => ok([...new Set([
      ...state.inventoryCategoryItems.map((c) => c.name),
      ...state.inventoryCategories,
      ...state.inventoryProducts.map((p) => p.category).filter(Boolean)
    ])].sort()),
    listInventoryCategories: () => ok(state.inventoryCategoryItems.map((c) => ({
      ...c,
      product_count: state.inventoryProducts.filter((p) => String(p.category || '').trim().toLowerCase() === String(c.name).toLowerCase()).length
    }))),
    addInventoryCategory: (name) => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return fail('Category name is required.');
      if (state.inventoryCategoryItems.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
        return fail(`Category "${trimmed}" already exists.`);
      }
      const item = { id: newId(), name: trimmed, product_count: 0 };
      state.inventoryCategoryItems.push(item);
      state.inventoryCategoryItems.sort((a, b) => a.name.localeCompare(b.name));
      return ok(item);
    },
    deleteInventoryCategory: (id) => {
      const row = state.inventoryCategoryItems.find((c) => Number(c.id) === Number(id));
      if (!row) return fail('Category not found.');
      const used = state.inventoryProducts.filter((p) => String(p.category || '').trim().toLowerCase() === String(row.name).toLowerCase()).length;
      if (used > 0) return fail(`Cannot delete "${row.name}": ${used} product(s) are assigned to it.`);
      state.inventoryCategoryItems = state.inventoryCategoryItems.filter((c) => Number(c.id) !== Number(id));
      return ok({ deleted: true });
    },
    getInventorySummary: () => {
      const active = state.inventoryProducts.filter((p) => p.is_active);
      return ok({
        totalProducts: state.inventoryProducts.length,
        activeProducts: active.length,
        totalUnits: Math.round(active.reduce((s, p) => s + Number(p.current_stock || 0), 0) * 1000) / 1000,
        totalValue: Math.round(active.reduce((s, p) => s + Number(p.current_stock || 0) * Number(p.unit_price || 0), 0) * 100) / 100,
        lowStockCount: active.filter((p) => Number(p.current_stock || 0) > 0 && Number(p.current_stock || 0) <= Number(p.min_stock || 0)).length,
        outOfStockCount: active.filter((p) => Number(p.current_stock || 0) <= 0).length,
        movementCount: state.inventoryMovements.length
      });
    },
    listInventoryProducts: (opts = {}) => {
      const q = String(opts.search || '').trim().toLowerCase();
      return ok(state.inventoryProducts
        .filter((p) => {
          if (!opts.includeInactive && !p.is_active) return false;
          if (opts.category && opts.category !== 'all' && String(p.category).toLowerCase() !== String(opts.category).toLowerCase()) return false;
          if (opts.lowStockOnly && !(p.is_active && Number(p.current_stock || 0) <= Number(p.min_stock || 0))) return false;
          if (q && !`${p.sku} ${p.name} ${p.category} ${p.location || ''} ${p.supplier || ''}`.toLowerCase().includes(q)) return false;
          return true;
        })
        .map((p) => ({
          ...p,
          stock_value: Math.round(Number(p.current_stock || 0) * Number(p.unit_price || 0) * 100) / 100
        })));
    },
    saveInventoryProduct: (data) => {
      const sku = String(data.sku || '').trim().toUpperCase();
      const name = String(data.name || '').trim();
      if (!sku || !name) return fail('Product SKU and name are required.');
      if (data.id) {
        const idx = state.inventoryProducts.findIndex((p) => Number(p.id) === Number(data.id));
        if (idx >= 0) {
          state.inventoryProducts[idx] = { ...state.inventoryProducts[idx], ...data, sku, name, min_stock: Number(data.min_stock || 0), unit_price: Number(data.unit_price || 0), is_active: data.is_active === false || data.is_active === 0 ? 0 : 1 };
          return ok(state.inventoryProducts[idx]);
        }
      }
      if (state.inventoryProducts.some((p) => p.sku.toUpperCase() === sku)) return fail(`Product SKU "${sku}" already exists.`);
      const opening = Math.max(0, Number(data.opening_stock || 0));
      const prod = {
        id: newId(), sku, name, category: data.category || 'Raw Material', unit: data.unit || 'Pcs',
        current_stock: opening, min_stock: Math.max(0, Number(data.min_stock || 0)),
        unit_price: Math.max(0, Number(data.unit_price || 0)), location: data.location || '',
        supplier: data.supplier || '', notes: data.notes || '', is_active: data.is_active === false || data.is_active === 0 ? 0 : 1
      };
      state.inventoryProducts.push(prod);
      if (opening > 0) {
        state.inventoryMovements.unshift({
          id: newId(), product_id: prod.id, sku: prod.sku, product_name: prod.name, unit: prod.unit, category: prod.category,
          movement_type: 'IN', quantity: opening, before_stock: 0, after_stock: opening, unit_price: prod.unit_price,
          reference_no: 'OPENING', reason: 'Opening stock balance', movement_date: new Date().toISOString().slice(0, 10),
          performed_by_name: sessionUser ? sessionUser.full_name : 'Admin', created_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
        });
      }
      return ok(prod);
    },
    toggleInventoryProductActive: (id, isActive) => {
      const p = state.inventoryProducts.find((x) => Number(x.id) === Number(id));
      if (p) p.is_active = isActive ? 1 : 0;
      return ok(p);
    },
    adjustInventoryStock: (data) => {
      const prod = state.inventoryProducts.find((x) => Number(x.id) === Number(data.product_id));
      if (!prod) return fail('Product not found.');
      const type = String(data.movement_type || 'IN').toUpperCase();
      const qty = Number(data.quantity);
      const before = Number(prod.current_stock || 0);
      if (!Number.isFinite(qty) || ((type === 'IN' || type === 'OUT') && qty <= 0)) return fail('Enter a valid positive quantity.');
      let after = before;
      let logged = qty;
      if (type === 'IN') after = before + qty;
      else if (type === 'OUT') {
        if (qty > before) return fail(`Insufficient stock for "${prod.name}". Available: ${before} ${prod.unit}.`);
        after = before - qty;
      } else {
        after = Math.max(0, qty);
        logged = after - before;
      }
      prod.current_stock = Math.round(after * 1000) / 1000;
      const mov = {
        id: newId(), product_id: prod.id, sku: prod.sku, product_name: prod.name, unit: prod.unit, category: prod.category,
        movement_type: type, quantity: Math.round(logged * 1000) / 1000, before_stock: before, after_stock: prod.current_stock,
        unit_price: data.unit_price ? Number(data.unit_price) : prod.unit_price, reference_no: data.reference_no || '',
        reason: data.reason || '', movement_date: data.movement_date || new Date().toISOString().slice(0, 10),
        performed_by_name: sessionUser ? sessionUser.full_name : 'Admin', created_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
      };
      state.inventoryMovements.unshift(mov);
      return ok({ movement: mov, product: prod });
    },
    listInventoryMovements: (opts = {}) => ok(state.inventoryMovements.filter((m) => {
      if (opts.productId && opts.productId !== 'all' && Number(m.product_id) !== Number(opts.productId)) return false;
      if (opts.type && opts.type !== 'all' && m.movement_type !== String(opts.type).toUpperCase()) return false;
      if (opts.month && !String(m.movement_date || '').startsWith(opts.month)) return false;
      return true;
    })),

    onAutoSyncCompleted: () => () => {},
    onFingerprintTestEvent: (cb) => {
      window.__scFingerListeners = window.__scFingerListeners || [];
      window.__scFingerListeners.push(cb);
      return () => {
        window.__scFingerListeners = (window.__scFingerListeners || []).filter((fn) => fn !== cb);
      };
    }
  });
})();
